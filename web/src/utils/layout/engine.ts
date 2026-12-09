// The layout engine: where every component of a design goes, in cells.
//
// The rules (2026-12-09), each with a test in tests/layout/layout.test.ts:
// - A child whose size is `auto` or unset takes its natural size (a Text its
//   text, a Button its label), clamped to the space there is; it used to get
//   1 cell across the cross axis.
// - Children sit inside the parent's border: only the sides drawn take room.
// - `align: stretch` stretches across the cross axis.
// - Per-side padding (`{top, right, bottom, left}`) counts everywhere.
// - A size the parent's layout resolved is final; the child does not recompute
//   it from its own props (which moved siblings out of step and made grid
//   `auto` sizes spill out of their cells).
// - A Text's height follows its wrapped lines; text is measured in terminal
//   columns, not UTF-16 units.
// - Overflow is measured inside the parent's border.
// - `align: center` and `end` place children across the whole Box when it
//   does not wrap (they used to be placed across the widest child only).
//
// The rules before the last were proven in the Rust rewrite, which first wrote
// tests/layout/fixed-golden.json, the boxes of the sample designs; the tests
// require these to match.

import type { ComponentNode } from '../../types';
import type { ComputedLayout, LayoutBox, LayoutDebugInfo } from './types';
import { calculateFlexboxLayout } from './flexbox';
import { calculateGridLayout } from './grid';
import { calculateAbsoluteLayout } from './absolute';
import { autoHeight, autoWidth, naturalHeight } from './autosize';
import {
  borderSides,
  cellsProp,
  horizontal,
  inset,
  layoutNum,
  layoutStr,
  layoutType,
  sizeProp,
  vertical,
} from './node';

function computed(box: LayoutBox): ComputedLayout {
  return { ...box, contentBox: { ...box }, paddingBox: { ...box }, marginBox: { ...box } };
}

export class LayoutEngine {
  private layouts: Map<string, ComputedLayout> = new Map();
  private debugInfo: Map<string, LayoutDebugInfo> = new Map();
  private responsive = false;

  /**
   * Calculate layout for the entire component tree.
   * When responsive=true the root node fills the canvas, ignoring its props.width/height.
   */
  calculateLayout(
    root: ComponentNode | null,
    canvasWidth: number,
    canvasHeight: number,
    responsive = false
  ): void {
    this.layouts.clear();
    this.debugInfo.clear();
    this.responsive = responsive;
    if (!root) return;
    this.calculateNodeLayout(root, 0, 0, canvasWidth, canvasHeight, null);
  }

  getLayout(nodeId: string): ComputedLayout | undefined {
    return this.layouts.get(nodeId);
  }

  getAllLayouts(): Map<string, ComputedLayout> {
    return new Map(this.layouts);
  }

  getDebugInfo(nodeId: string): LayoutDebugInfo | undefined {
    return this.debugInfo.get(nodeId);
  }

  /** Whether the layout warned about `id` (it overflows its parent). */
  hasWarnings(id: string): boolean {
    return (this.debugInfo.get(id)?.warnings.length ?? 0) > 0;
  }

  /** Nodes that overflow their parent (inside its border) or got a negative size. */
  getNodesWithWarnings(): string[] {
    return Array.from(this.debugInfo.entries())
      .filter(([, info]) => info.warnings.length > 0)
      .map(([id]) => id);
  }

  /**
   * Lay out `node` at (x, y) with the size it was given. Only the root sizes
   * itself; every other node's size was resolved by its parent's layout.
   */
  private calculateNodeLayout(
    node: ComponentNode,
    x: number,
    y: number,
    width: number,
    height: number,
    bounds: LayoutBox | null
  ): void {
    if (bounds === null && !this.responsive) {
      const w = sizeProp(node, 'width');
      if (typeof w === 'object') width = w.cells;
      else if (w === 'auto') width = autoWidth(node);
      const h = sizeProp(node, 'height');
      if (typeof h === 'object') height = h.cells;
      else if (h === 'auto') height = autoHeight(node);
    }
    if (bounds === null && node.type === 'Tabs') {
      if (cellsProp(node, 'width') === undefined) width = autoWidth(node);
      if (cellsProp(node, 'height') === undefined) height = autoHeight(node);
    }
    if (bounds === null && LEAF_TYPES.has(node.type) && cellsProp(node, 'height') === undefined) {
      height = autoHeight(node);
    }

    const margin = layoutNum(node, 'margin') ?? 0;
    const box = { x: x + margin, y: y + margin, width, height };
    this.layouts.set(node.id, computed(box));
    this.checkLayoutIssues(node, box, bounds);

    if (node.children.length > 0) this.calculateChildLayouts(node, box);
  }

  private calculateChildLayouts(container: ComponentNode, box: LayoutBox): void {
    // A List always lays its children out as a column.
    const forceColumn =
      container.type === 'List' &&
      layoutType(container) === 'flexbox' &&
      layoutStr(container, 'direction') !== 'column';

    let placed: Map<string, LayoutBox>;
    switch (layoutType(container)) {
      case 'flexbox':
        placed = calculateFlexboxLayout(container, box.width, box.height, forceColumn);
        break;
      case 'grid':
        placed = calculateGridLayout(container, box.width, box.height);
        break;
      case 'absolute':
        placed = calculateAbsoluteLayout(container, box.width, box.height);
        break;
      default:
        placed = this.calculateStackLayout(container, box.width);
        break;
    }

    // Children must stay inside the border, since drawing over it is the problem.
    const b = borderSides(container);
    const inner = {
      x: box.x + b.left,
      y: box.y + b.top,
      width: box.width - horizontal(b),
      height: box.height - vertical(b),
    };
    for (const child of container.children) {
      const l = placed.get(child.id);
      if (!l) continue;
      const ax = box.x + l.x;
      const ay = box.y + l.y;
      this.layouts.set(child.id, computed({ ...l, x: ax, y: ay }));
      this.calculateNodeLayout(child, ax, ay, l.width, l.height, inner);
    }
  }

  /** Layout `none`: children one below the other, a blank row between them. */
  private calculateStackLayout(
    container: ComponentNode,
    containerWidth: number
  ): Map<string, LayoutBox> {
    const ins = inset(container);
    const out = new Map<string, LayoutBox>();
    let y = ins.top;
    for (const child of container.children) {
      let width = containerWidth - horizontal(ins);
      const cells = cellsProp(child, 'width');
      if (cells !== undefined) width = Math.min(cells, width);
      else if (sizeProp(child, 'width') === 'auto') width = Math.min(autoWidth(child), width);
      const height = cellsProp(child, 'height') ?? naturalHeight(child, width);
      out.set(child.id, { x: ins.left, y, width, height });
      y += height + 1;
    }
    return out;
  }

  private checkLayoutIssues(node: ComponentNode, box: LayoutBox, bounds: LayoutBox | null): void {
    const warnings: LayoutDebugInfo['warnings'] = [];
    if (bounds) {
      const overflowX = box.x + box.width - (bounds.x + bounds.width);
      const overflowY = box.y + box.height - (bounds.y + bounds.height);
      if (overflowX > 0) warnings.push({ type: 'overflow', axis: 'x', amount: overflowX });
      if (overflowY > 0) warnings.push({ type: 'overflow', axis: 'y', amount: overflowY });
    }
    if (box.width < 0) warnings.push({ type: 'negative-space', dimension: 'width' });
    if (box.height < 0) warnings.push({ type: 'negative-space', dimension: 'height' });
    if (warnings.length > 0) {
      this.debugInfo.set(node.id, {
        nodeId: node.id,
        warnings,
        overflow: warnings.some((w) => w.type === 'overflow'),
      });
    }
  }
}

/** Components whose height is their content's unless given a number. */
const LEAF_TYPES = new Set([
  'Button',
  'TextInput',
  'Checkbox',
  'Radio',
  'Toggle',
  'Select',
  'Spinner',
  'ProgressBar',
  'Text',
  'Breadcrumb',
]);
