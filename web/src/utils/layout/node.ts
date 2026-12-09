// Reading a component's props, layout and style the way the layout engine
// needs them. Values come from .tui files, so nothing is trusted to have the
// type its TypeScript declaration says.

import type { ComponentNode } from '../../types';

/** A width or height: a number of cells, `fill` or `auto`. */
export type Size = { cells: number } | 'fill' | 'auto' | undefined;

/** Cells on each side of a box. */
export interface Sides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const noSides: Sides = { top: 0, right: 0, bottom: 0, left: 0 };

export function addSides(a: Sides, b: Sides): Sides {
  return {
    top: a.top + b.top,
    right: a.right + b.right,
    bottom: a.bottom + b.bottom,
    left: a.left + b.left,
  };
}

export const horizontal = (s: Sides) => s.left + s.right;
export const vertical = (s: Sides) => s.top + s.bottom;

const num = (v: unknown): number | undefined =>
  typeof v === 'number' && !Number.isNaN(v) ? v : undefined;

type Bag = Record<string, unknown>;
const props = (n: ComponentNode) => (n.props ?? {}) as Bag;
const layout = (n: ComponentNode) => (n.layout ?? {}) as unknown as Bag;
const style = (n: ComponentNode) => (n.style ?? {}) as unknown as Bag;

/** `props.width` or `props.height`. */
export function sizeProp(n: ComponentNode, key: 'width' | 'height'): Size {
  const v = props(n)[key];
  if (num(v) !== undefined) return { cells: v as number };
  if (v === 'fill' || v === 'auto') return v;
  return undefined;
}

/** `props.width` or `props.height` when it is a number of cells. */
export function cellsProp(n: ComponentNode, key: 'width' | 'height'): number | undefined {
  const s = sizeProp(n, key);
  return typeof s === 'object' ? s.cells : undefined;
}

export function propStr(n: ComponentNode, key: string): string | undefined {
  const v = props(n)[key];
  return typeof v === 'string' ? v : undefined;
}

export function propArray(n: ComponentNode, key: string): unknown[] {
  const v = props(n)[key];
  return Array.isArray(v) ? v : [];
}

export const propTruthy = (n: ComponentNode, key: string) => Boolean(props(n)[key]);
export const propNum = (n: ComponentNode, key: string) => num(props(n)[key]);

/** `layout.type`: flexbox, grid, absolute or none. */
export function layoutType(n: ComponentNode): string {
  const t = layout(n).type;
  return typeof t === 'string' ? t : 'none';
}

export function layoutStr(n: ComponentNode, key: string): string | undefined {
  const v = layout(n)[key];
  return typeof v === 'string' ? v : undefined;
}

/** A numeric layout field, undefined when absent or not a number. */
export const layoutNum = (n: ComponentNode, key: string) => num(layout(n)[key]);

/** A numeric layout field where absent, 0 or not a number gives `fallback`. */
export function layoutNumOr(n: ComponentNode, key: string, fallback: number): number {
  return layoutNum(n, key) || fallback;
}

export const layoutTruthy = (n: ComponentNode, key: string) => Boolean(layout(n)[key]);

/** `layout.padding` per side: one number for all four, or `{top, right, bottom, left}`. */
export function paddingSides(n: ComponentNode): Sides {
  const p = layout(n).padding;
  if (num(p) !== undefined) {
    const v = p as number;
    return { top: v, right: v, bottom: v, left: v };
  }
  if (p && typeof p === 'object') {
    const o = p as Bag;
    return {
      top: num(o.top) ?? 0,
      right: num(o.right) ?? 0,
      bottom: num(o.bottom) ?? 0,
      left: num(o.left) ?? 0,
    };
  }
  return noSides;
}

export const hasBorder = (n: ComponentNode) => Boolean(style(n).border);

/** The cells the drawn border takes on each side (0 or 1). */
export function borderSides(n: ComponentNode): Sides {
  if (!hasBorder(n)) return noSides;
  const side = (k: string) => (style(n)[k] === false ? 0 : 1);
  return {
    top: side('borderTop'),
    right: side('borderRight'),
    bottom: side('borderBottom'),
    left: side('borderLeft'),
  };
}

/** The room a container keeps around its children: its border and padding. */
export const inset = (n: ComponentNode) => addSides(borderSides(n), paddingSides(n));
