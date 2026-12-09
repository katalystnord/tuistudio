// Flexbox placement. Children sit inside the container's border and padding
// (per side). A child's size across the main axis is its number, `fill`
// (shares the free space) or its natural size; across the other axis it is
// its number, the whole line for `fill` or `align: stretch`, or its natural
// size clamped to the space there is.

import type { ComponentNode } from '../../types';
import { autoWidth, naturalHeight } from './autosize';
import {
  cellsProp,
  horizontal,
  inset,
  layoutNumOr,
  layoutStr,
  layoutTruthy,
  sizeProp,
  vertical,
} from './node';
import type { LayoutBox } from './types';

export function calculateFlexboxLayout(
  container: ComponentNode,
  availableWidth: number,
  availableHeight: number,
  forceColumn = false
): Map<string, LayoutBox> {
  const direction = forceColumn ? 'column' : (layoutStr(container, 'direction') ?? 'row');
  const justify = layoutStr(container, 'justify') ?? 'start';
  const align = layoutStr(container, 'align') ?? 'start';
  const gap = layoutNumOr(container, 'gap', 0);
  const wrap = layoutTruthy(container, 'wrap');
  const ins = inset(container);

  const contentW = availableWidth - horizontal(ins);
  const contentH = availableHeight - vertical(ins);
  const isRow = direction === 'row';
  const mainSize = isRow ? contentW : contentH;
  const crossAvail = isRow ? contentH : contentW;
  const mainStart = isRow ? ins.left : ins.top;
  const crossStart = isRow ? ins.top : ins.left;
  const mainKey = isRow ? 'width' : 'height';
  const crossKey = isRow ? 'height' : 'width';

  // [cross size, main size or undefined to share the free space]
  const items = container.children.map((n): [number, number | undefined] => {
    const naturalW = () => autoWidth(n);
    const c = sizeProp(n, crossKey);
    let cross: number;
    if (typeof c === 'object') cross = c.cells;
    else if (c === 'fill' || align === 'stretch') cross = crossAvail;
    else {
      const natural = isRow ? naturalHeight(n, cellsProp(n, 'width') ?? naturalW()) : naturalW();
      cross = Math.max(Math.min(natural, crossAvail), 0);
    }
    const m = sizeProp(n, mainKey);
    let main: number | undefined;
    if (typeof m === 'object') main = m.cells;
    else if (m === 'fill') main = undefined;
    else main = isRow ? naturalW() : naturalHeight(n, cross);
    return [cross, main];
  });

  const indices = container.children.map((_, i) => i);
  let lines: number[][] = [indices];
  if (wrap) {
    lines = [];
    let current: number[] = [];
    let size = 0;
    for (const i of indices) {
      const s = items[i][1] ?? 1;
      const withGap = current.length === 0 ? 0 : gap;
      if (size + s + withGap > mainSize && current.length > 0) {
        lines.push(current);
        current = [i];
        size = s;
      } else {
        current.push(i);
        size += s + withGap;
      }
    }
    if (current.length > 0) lines.push(current);
  }

  const out = new Map<string, LayoutBox>();
  let crossOffset = crossStart;
  for (const line of lines) {
    let mainOffset = mainStart;
    const totalGap = (line.length - 1) * gap;
    const fixed = line.map((i) => items[i][1]);
    const remaining = mainSize - totalGap - fixed.reduce<number>((s, v) => s + (v ?? 0), 0);
    // Items without a size share what is left, or get one cell.
    const fillCount = fixed.filter((s) => s === undefined).length;
    const share =
      fillCount > 0 && remaining > 0 ? Math.max(Math.floor(remaining / fillCount), 1) : 1;
    const sizes = fixed.map((s) => s ?? share);
    // A Box that does not wrap has one line, as deep as the Box (CSS's
    // single-line flex container), so `align` places children across the
    // whole Box; wrapped lines are as deep as their deepest child.
    const deepest = line.reduce((m, i) => Math.max(m, items[i][0]), 0);
    const lineCross = wrap ? deepest : Math.max(crossAvail, deepest);

    const free = mainSize - sizes.reduce((s, v) => s + v, 0) - totalGap;
    const { spacing, offset } = justifySpacing(justify, free, line.length);
    mainOffset += offset;

    line.forEach((i, k) => {
      const itemSize = sizes[k];
      const cross = items[i][0];
      const alignOffset =
        align === 'center' ? (lineCross - cross) / 2 : align === 'end' ? lineCross - cross : 0;
      const box = isRow
        ? { x: mainOffset, y: crossOffset + alignOffset, width: itemSize, height: cross }
        : { x: crossOffset + alignOffset, y: mainOffset, width: cross, height: itemSize };
      out.set(container.children[i].id, box);
      if (k + 1 < line.length) {
        const between = justify === 'space-between' || justify === 'space-around' ? spacing : gap;
        mainOffset += itemSize + between;
      }
    });
    crossOffset += lineCross + gap;
  }
  return out;
}

function justifySpacing(justify: string, free: number, count: number) {
  if (free <= 0) return { spacing: 0, offset: 0 };
  switch (justify) {
    case 'center':
      return { spacing: 0, offset: free / 2 };
    case 'end':
      return { spacing: 0, offset: free };
    case 'space-between':
      return count > 1 ? { spacing: free / (count - 1), offset: 0 } : { spacing: 0, offset: 0 };
    case 'space-around': {
      const spacing = free / count;
      return { spacing, offset: spacing / 2 };
    }
    default:
      return { spacing: 0, offset: 0 };
  }
}
