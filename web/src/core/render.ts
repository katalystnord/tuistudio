// The cell renderer (render.rs in the Rust core): lays out a design and draws
// it into a grid of terminal cells (a `Buffer`).
//
// This is the one renderer every view can use: the editor's canvas, text and
// ANSI output, and what an agent reads. Each component draws what the web
// canvas shows, made cell-exact: borders are box-drawing characters, and
// content is placed with the canvas's alignment (centred unless the component
// says otherwise). Where the canvas showed only a placeholder (Toggle, Modal
// title), this draws the component properly.
//
// Layout boxes are fractional; a box covers the cells from `floor(x)` to
// `floor(x + width)`. Only the corrected layout rules (Rust's `Mode::Fixed`)
// are ported: they are the ones this editor's layout engine has.

import type { ComponentNode } from '../types';
import { LayoutEngine } from '../utils/layout/engine';
import { buttonParts } from '../utils/layout/autosize';
import {
  borderSides,
  hasBorder,
  horizontal,
  layoutNum,
  layoutStr,
  layoutType,
  paddingSides,
  propArray,
  propNum,
  propStr,
  propTruthy,
  type Sides,
} from '../utils/layout/node';
import { Buffer, Modifier, Style, contains, symbolWidth, type Color } from './cells';
import * as kit from './kit';
import { type Align, type Area, type Line, number, offset, width } from './kit';
import { Theme, parseHex, toRgb, xterm256, type Rgb } from './theme';

export type { Align, Area, Line } from './kit';
export { lineWidth, offset } from './kit';

/** A design file (`.tui` v1): what `render` needs of it. */
export interface Design {
  meta?: { theme?: unknown; [key: string]: unknown };
  tree: ComponentNode;
  [key: string]: unknown;
}

export interface RenderOptions {
  /** Canvas size in cells; the editor and the command line take the Screen's (`screenSize`). */
  width: number;
  height: number;
  /** The root fills the canvas, ignoring its own width and height. */
  responsive: boolean;
}

/** The largest Screen size `screenSize` accepts, as the command line's. */
const MAX_SCREEN = 1000;

/**
 * The size the design's Screen gives itself, in cells: its root's numeric
 * `width` and `height` (whole numbers, 1 to 1000), or undefined when either
 * is missing. The editor's canvas and the command line draw at this size
 * unless told otherwise.
 */
export function screenSize(design: Design): [number, number] | undefined {
  const p = (design.tree?.props ?? {}) as Record<string, unknown>;
  const ok = (v: unknown): v is number =>
    typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_SCREEN;
  return ok(p.width) && ok(p.height) ? [p.width, p.height] : undefined;
}

export const defaultRenderOptions = (): RenderOptions => ({
  width: 80,
  height: 25,
  responsive: false,
});

/**
 * Where a component landed, in whole cells. This is the map from what is on
 * screen back to the design: names, types and event handlers by position.
 */
export interface Region {
  id: string;
  name: string;
  type: string;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Hidden components are listed but not drawn, and neither are their children. */
  hidden: boolean;
  /** Overflows its parent or has a negative size. */
  overflow: boolean;
  /** The event handlers that are set. */
  events: Record<string, unknown>;
}

export interface Rendered {
  buffer: Buffer;
  layout: LayoutEngine;
  /** Every component in tree order (depth first). */
  regions: Region[];
}

// ------------------------------------------------------------- model helpers

type Bag = Record<string, unknown>;
const bag = (v: unknown): Bag => (v && typeof v === 'object' ? (v as Bag) : {});
const styleOf = (n: ComponentNode) => bag(n.style);
const propsOf = (n: ComponentNode) => bag(n.props);

/** JavaScript truthiness for a JSON value. */
const truthy = (v: unknown) => Boolean(v);
const styleStr = (n: ComponentNode, key: string) => {
  const v = styleOf(n)[key];
  return typeof v === 'string' ? v : undefined;
};
const styleTruthy = (n: ComponentNode, key: string) => truthy(styleOf(n)[key]);
/** `style.X !== false`: true unless explicitly false. */
const styleNotFalse = (n: ComponentNode, key: string) => styleOf(n)[key] !== false;
const nameOf = (n: ComponentNode) => (typeof n.name === 'string' ? n.name : '');
const kindOf = (n: ComponentNode) => String(n.type);
const childrenOf = (n: ComponentNode) => (Array.isArray(n.children) ? n.children : []);

/** The theme the editor resolves named colours with (`meta.theme`, default dracula). */
export function themeName(design: Design): string {
  const t = design.meta?.theme;
  return typeof t === 'string' ? t : 'dracula';
}

/** A JSON value's field, as serde_json's `Value::get(key)`: only objects have fields. */
function field(v: unknown, key: string): unknown {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Bag)[key] : undefined;
}

function objStr(v: unknown, key: string): string {
  const s = field(v, key);
  return typeof s === 'string' ? s : '';
}

/** `as usize` in Rust: negative and NaN are 0, the rest truncated. */
const usize = (n: number) => (n > 0 ? Math.floor(n) : 0);

// -------------------------------------------------------------------- render

/** Lay out and draw a design. */
export function render(design: Design, opts: RenderOptions): Rendered {
  const [layout, drawn] = drawList(design, opts);
  const buffer = Buffer.empty({ x: 0, y: 0, width: opts.width, height: opts.height });

  const regions: Region[] = [];
  collectRegions(design.tree, layout, 0, false, regions);

  const exec = new Exec(buffer);
  for (const d of drawn) for (const op of d.ops) exec.run(op);

  return { buffer, layout, regions };
}

function cells(r: { x: number; y: number; width: number; height: number }) {
  const x0 = Math.floor(r.x);
  const y0 = Math.floor(r.y);
  const x1 = Math.floor(r.x + r.width);
  const y1 = Math.floor(r.y + r.height);
  return [x0, y0, x1 - x0, y1 - y0] as const;
}

function collectRegions(
  n: ComponentNode,
  layout: LayoutEngine,
  depth: number,
  hiddenAbove: boolean,
  out: Region[]
) {
  const hidden = hiddenAbove || Boolean(n.hidden);
  const r = layout.getLayout(n.id);
  if (r) {
    const [x, y, w, h] = cells(r);
    const events: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(bag(n.events))) if (truthy(v)) events[k] = v;
    out.push({
      id: n.id,
      name: nameOf(n),
      type: kindOf(n),
      depth,
      x,
      y,
      width: w,
      height: h,
      hidden,
      overflow: layout.hasWarnings(n.id),
      events,
    });
  }
  for (const c of childrenOf(n)) collectRegions(c, layout, depth + 1, hidden, out);
}

// ---------------------------------------------------------------- text output

/** The cells a symbol takes on screen, at least one. */
/**
 * The cells as plain text, one line per row, trailing spaces kept so every row
 * is exactly the canvas width.
 */
export function toText(buf: Buffer): string {
  let out = '';
  for (let y = 0; y < buf.area.height; y++) {
    let x = 0;
    while (x < buf.area.width) {
      const sym = buf.get(x, y).symbol;
      out += sym;
      x += symbolWidth(sym);
    }
    out += '\n';
  }
  return out;
}

/**
 * How many colours ANSI output may use.
 * - `trueColor`: 24-bit colour (`38;2;r;g;b`), exactly the design's colours.
 * - `palette256`: the design's theme colours as the 16 ANSI colours (so the
 *   terminal's theme applies, as in the web editor), any other colour as the
 *   nearest xterm colour.
 * - `palette16`: the 16 ANSI colours only: theme colours as themselves, any
 *   other colour as the theme's nearest (the web editor leaves those out).
 */
export type AnsiColorMode = 'trueColor' | 'palette256' | 'palette16';

/** The cells with 24-bit colour ANSI escapes, for a terminal. */
export function toAnsi(buf: Buffer): string {
  return toAnsiWith(buf, Theme.named('dracula'), 'trueColor');
}

/**
 * The screen with ANSI escapes, in `colors`. `theme` must be the one the
 * buffer was rendered with, so its colours can be named again.
 */
export function toAnsiWith(buf: Buffer, theme: Theme, colors: AnsiColorMode): string {
  let out = '';
  for (let y = 0; y < buf.area.height; y++) {
    let current: string | undefined;
    let x = 0;
    while (x < buf.area.width) {
      const cell = buf.get(x, y);
      const key = `${cell.fg}|${cell.bg}|${cell.modifier}`;
      if (current !== key) {
        out += '\x1b[0m';
        out += sgr(cell.fg, cell.bg, cell.modifier, theme, colors);
        current = key;
      }
      out += cell.symbol;
      x += symbolWidth(cell.symbol);
    }
    out += '\x1b[0m\n';
  }
  return out;
}

/** The SGR parameter for one colour, foreground or background. */
function colorCode(c: Color, background: boolean, theme: Theme, colors: AnsiColorMode) {
  if (c === undefined) return undefined;
  const rgb = toRgb(c);
  if (!rgb) return undefined;
  const [r, g, b] = rgb;
  const named = (i: number) => {
    const base = i < 8 ? (background ? 40 : 30) : background ? 100 - 8 : 90 - 8;
    return String(base + i);
  };
  const lead = background ? 48 : 38;
  switch (colors) {
    case 'trueColor':
      return `${lead};2;${r};${g};${b}`;
    case 'palette256': {
      const i = theme.ansiIndex(c);
      return i !== undefined ? named(i) : `${lead};5;${xterm256(r, g, b)}`;
    }
    case 'palette16':
      return named(theme.ansiIndex(c) ?? theme.nearestAnsi(c));
  }
}

function sgr(fg: Color, bg: Color, m: Modifier, theme: Theme, colors: AnsiColorMode): string {
  const codes: string[] = [];
  for (const [flag, code] of [
    [Modifier.BOLD, '1'],
    [Modifier.DIM, '2'],
    [Modifier.ITALIC, '3'],
    [Modifier.UNDERLINED, '4'],
    [Modifier.REVERSED, '7'],
    [Modifier.CROSSED_OUT, '9'],
  ] as const) {
    if (contains(m, flag)) codes.push(code);
  }
  const f = colorCode(fg, false, theme, colors);
  if (f !== undefined) codes.push(f);
  const b = colorCode(bg, true, theme, colors);
  if (b !== undefined) codes.push(b);
  return codes.length === 0 ? '' : `\x1b[${codes.join(';')}m`;
}

// -------------------------------------------------------------------- painter

function alignOf(s: string | undefined, fallback: Align): Align {
  switch (s) {
    case 'start':
    case 'left':
    case 'flex-start':
      return 'start';
    case 'center':
      return 'center';
    case 'end':
    case 'right':
    case 'flex-end':
      return 'end';
    default:
      return fallback;
  }
}

function shrink(a: Area, left: number, top: number, right: number, bottom: number): Area {
  return { x: a.x + left, y: a.y + top, w: a.w - left - right, h: a.h - top - bottom };
}

/**
 * Per-side padding: an axis shrinks only while at least one row/column of
 * content remains, so a padded one-line Button still shows its label.
 */
function padSides(self: Area, p: Sides): Area {
  const [l, t, r, b] = [p.left, p.top, p.right, p.bottom].map(Math.trunc);
  let a = self;
  if (l + r > 0 && a.w - l - r >= 1) a = shrink(a, l, 0, r, 0);
  if (t + b > 0 && a.h - t - b >= 1) a = shrink(a, 0, t, 0, b);
  return a;
}

/** The characters of one border style. */
export interface BorderChars {
  h: string;
  v: string;
  tl: string;
  tr: string;
  bl: string;
  br: string;
}

export function borderChars(style: string): BorderChars {
  const [h, v, tl, tr, bl, br] = (() => {
    switch (style) {
      case 'double':
        return ['═', '║', '╔', '╗', '╚', '╝'];
      case 'rounded':
        return ['─', '│', '╭', '╮', '╰', '╯'];
      case 'bold':
        return ['━', '┃', '┏', '┓', '┗', '┛'];
      case 'ascii':
        return ['-', '|', '+', '+', '+', '+'];
      case 'hidden':
        return [' ', ' ', ' ', ' ', ' ', ' '];
      default:
        return ['─', '│', '┌', '┐', '└', '┘'];
    }
  })();
  return { h, v, tl, tr, bl, br };
}

/** Whether two sets of border characters are the same. */
export const sameChars = (a: BorderChars, b: BorderChars) =>
  a.h === b.h && a.v === b.v && a.tl === b.tl && a.tr === b.tr && a.bl === b.bl && a.br === b.br;

/** A border as the editor draws it. */
export interface Border {
  area: Area;
  style: Style;
  /** The main style, whose corners are used. */
  main: BorderChars;
  /** Each side's style: top, right, bottom, left. */
  sides: [BorderChars, BorderChars, BorderChars, BorderChars];
  /** Which sides are drawn: top, right, bottom, left. */
  show: [boolean, boolean, boolean, boolean];
  corners: boolean;
  /** A Modal's title, centred in the top border. */
  title?: string;
}

/**
 * All four sides in one style with corners: what a framework's ordinary
 * bordered block draws.
 */
export function isPlain(b: Border): boolean {
  return b.show.every(Boolean) && b.corners && b.sides.every((s) => sameChars(s, b.main));
}

/**
 * One drawing step, in canvas cells. A design is drawn by running its
 * components' steps in tree order; the renderer runs them into a `Buffer`
 * and the code generators write them as the target framework's calls, so
 * both draw the same thing.
 * - `fill`: blank the area and give it a background.
 * - `gradient`: a background gradient.
 * - `dashed`: a Slot's dashed outline.
 * - `text`: lines as a block: the block is aligned in `area` (`h`, `v`) and
 *   each line inside the block by `line`; clipped to `area`.
 * - `put`: text at a cell, clipped to `clip`.
 */
export type Op =
  | { op: 'fill'; area: Area; style: Style }
  | { op: 'gradient'; area: Area; gradient: Gradient }
  | { op: 'border'; border: Border }
  | { op: 'dashed'; area: Area; style: Style }
  | { op: 'text'; lines: Line[]; area: Area; h: Align; v: Align; line: Align }
  | { op: 'put'; x: number; y: number; text: string; style: Style; clip: Area };

/** What one component draws. */
export interface Drawn {
  id: string;
  name: string;
  type: string;
  /** Its box in cells. */
  area: Area;
  ops: Op[];
  /** `ops.slice(0, frame)` draw the box (background, border); the rest, the content. */
  frame: number;
  /** The content as data for the kit, for components that have content. */
  content?: Content;
}

/**
 * The drawing steps of a design, component by component in tree order.
 * Hidden components and their children, and empty boxes, draw nothing.
 */
export function drawList(design: Design, opts: RenderOptions): [LayoutEngine, Drawn[]] {
  const layout = new LayoutEngine();
  layout.calculateLayout(design.tree, opts.width, opts.height, opts.responsive);
  const painter = new Painter(Theme.named(themeName(design)));
  const out: Drawn[] = [];
  painter.node(design.tree, layout, out);
  return [layout, out];
}

/** Runs drawing steps into a buffer. */
export class Exec {
  buf: Buffer;

  constructor(buf: Buffer) {
    this.buf = buf;
  }

  run(op: Op): void {
    switch (op.op) {
      case 'fill':
        return this.fill(op.area, op.style);
      case 'gradient':
        return this.gradient(op.area, op.gradient);
      case 'border':
        return this.border(op.border);
      case 'dashed':
        return this.dashed(op.area, op.style);
      case 'text':
        return this.block(op.lines, op.area, op.h, op.v, op.line);
      case 'put':
        this.put(op.x, op.y, op.text, op.style, op.clip);
        return;
    }
  }

  /** Write `text` at (x, y), clipped to `clip` and the canvas: see `kit.put`. */
  private put(x: number, y: number, text: string, style: Style, clip: Area): number {
    return kit.put(this.buf, this.buf.area, x, y, text, style, clip);
  }

  /**
   * Blank an area and give it a style: an opaque box, so nothing drawn
   * before shows through, not even its colours.
   */
  private fill(a: Area, style: Style): void {
    for (let y = a.y; y < a.y + a.h; y++) {
      for (let x = a.x; x < a.x + a.w; x++) {
        if (x >= 0 && y >= 0 && x < this.buf.area.width && y < this.buf.area.height) {
          const cell = this.buf.get(x, y);
          cell.reset();
          cell.setStyle(style);
        }
      }
    }
  }

  private block(lines: Line[], area: Area, h: Align, v: Align, lineAlign: Align): void {
    new kit.Lines(lines.slice(), h, v, lineAlign).draw(this.buf, this.buf.area, area);
  }

  private border(b: Border): void {
    const a = b.area;
    const g = b.main;
    const [top, right, bottom, left] = b.sides;
    const [showT, showR, showB, showL] = b.show;
    const { corners, style } = b;
    const clip = a;
    const [x0, y0, x1, y1] = [a.x, a.y, a.x + a.w - 1, a.y + a.h - 1];

    const edge = (h: string, cl: string, cr: string) => {
      let row = '';
      for (let x = x0; x <= x1; x++) {
        if (x === x0 && showL) row += corners ? cl : h;
        else if (x === x1 && showR) row += corners ? cr : h;
        else row += h;
      }
      return row;
    };
    if (showT) this.put(x0, y0, edge(top.h, g.tl, g.tr), style, clip);
    if (showB && y1 > y0) this.put(x0, y1, edge(bottom.h, g.bl, g.br), style, clip);
    const first = showT ? y0 + 1 : y0;
    const last = showB ? y1 - 1 : y1;
    for (let y = first; y <= last; y++) {
      if (showL) this.put(x0, y, left.v, style, clip);
      if (showR && x1 > x0) this.put(x1, y, right.v, style, clip);
    }

    if (b.title !== undefined && a.w - 4 >= 3) {
      const t = ` ${b.title} `;
      const tx = x0 + 2 + offset('center', a.w - 4 - width(t));
      const innerClip = { x: x0 + 1, y: y0, w: a.w - 2, h: 1 };
      this.put(tx, y0, t, style.withModifier(Modifier.BOLD), innerClip);
    }
  }

  private dashed(a: Area, style: Style): void {
    const [x0, y0, x1, y1] = [a.x, a.y, a.x + a.w - 1, a.y + a.h - 1];
    const h = '╌'.repeat(Math.max(a.w - 2, 0));
    this.put(x0, y0, `┌${h}┐`, style, a);
    this.put(x0, y1, `└${h}┘`, style, a);
    for (let y = y0 + 1; y < y1; y++) {
      this.put(x0, y, '╎', style, a);
      this.put(x1, y, '╎', style, a);
    }
  }

  private gradient(a: Area, g: Gradient): void {
    for (let y = a.y; y < a.y + a.h; y++) {
      for (let x = a.x; x < a.x + a.w; x++) {
        const [r, gr, b] = g.colorAt(a, x, y);
        this.fill({ x, y, w: 1, h: 1 }, Style.new().withBg(hex(r, gr, b)));
      }
    }
  }
}

const hex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

class Painter {
  theme: Theme;
  ops: Op[] = [];
  /**
   * The content of the component being drawn, if it has any, and how many
   * of its steps came before it.
   */
  content: Content | undefined = undefined;
  frame = 0;

  constructor(theme: Theme) {
    this.theme = theme;
  }

  color(v: string | undefined): Color {
    return v === undefined ? undefined : this.theme.color(v);
  }

  block(lines: Line[], area: Area, h: Align, v: Align, line: Align): void {
    if (area.w > 0 && area.h > 0)
      this.ops.push({ op: 'text', lines: lines.slice(), area, h, v, line });
  }

  node(n: ComponentNode, layout: LayoutEngine, out: Drawn[]): void {
    if (n.hidden) return;
    const r = layout.getLayout(n.id);
    if (!r) return;
    const [x, y, w, h] = cells(r);
    const outer: Area = { x, y, w, h };

    if (w > 0 && h > 0) {
      this.draw(n, outer);
      const content = this.content;
      this.content = undefined;
      const ops = this.ops;
      this.ops = [];
      const frame = content !== undefined ? this.frame : ops.length;
      out.push({ id: n.id, name: nameOf(n), type: kindOf(n), area: outer, ops, frame, content });
    }
    for (const c of childrenOf(n)) this.node(c, layout, out);
  }

  baseStyle(n: ComponentNode): Style {
    let s = Style.new();
    const c = this.color(styleStr(n, 'color'));
    if (c !== undefined) s = s.withFg(c);
    for (const [key, m] of [
      ['bold', Modifier.BOLD],
      ['italic', Modifier.ITALIC],
      ['underline', Modifier.UNDERLINED],
      ['strikethrough', Modifier.CROSSED_OUT],
    ] as const) {
      if (styleTruthy(n, key)) s = s.withModifier(m);
    }
    return s;
  }

  draw(n: ComponentNode, outer: Area): void {
    const text = this.baseStyle(n);

    // Background: a gradient, a flat colour, or none (transparent).
    const g = gradient(n);
    const bg = this.color(styleStr(n, 'backgroundColor'));
    if (g) this.ops.push({ op: 'gradient', area: outer, gradient: g });
    else if (bg !== undefined)
      this.ops.push({ op: 'fill', area: outer, style: Style.new().withBg(bg) });

    let inner = outer;
    if (hasBorder(n)) inner = this.border(n, outer);
    else if (kindOf(n) === 'Slot' && this.dashedOutline(outer)) inner = shrink(outer, 1, 1, 1, 1);
    const content = padSides(inner, paddingSides(n));
    this.contentOf(n, content, inner, text);
  }

  /** Draw the border and return the area inside it. */
  border(n: ComponentNode, a: Area): Area {
    const main = styleStr(n, 'borderStyle') ?? (kindOf(n) === 'Button' ? 'rounded' : 'single');
    const sideStyle = (key: string) => styleStr(n, key) ?? main;
    const sides: Border['sides'] = [
      borderChars(sideStyle('borderTopStyle')),
      borderChars(sideStyle('borderRightStyle')),
      borderChars(sideStyle('borderBottomStyle')),
      borderChars(sideStyle('borderLeftStyle')),
    ];
    const show: Border['show'] = [
      styleNotFalse(n, 'borderTop'),
      styleNotFalse(n, 'borderRight'),
      styleNotFalse(n, 'borderBottom'),
      styleNotFalse(n, 'borderLeft'),
    ];
    // Borders are never underlined or struck through.
    let style = this.baseStyle(n);
    style = style.withAddModifier(
      style.addModifier & ~(Modifier.UNDERLINED | Modifier.CROSSED_OUT)
    );
    const c = this.color(styleStr(n, 'borderColor'));
    if (c !== undefined) style = style.withFg(c);
    // A Modal shows its title in the top border.
    const t = propStr(n, 'title');
    const title = t !== undefined && t !== '' && kindOf(n) === 'Modal' && show[0] ? t : undefined;
    this.ops.push({
      op: 'border',
      border: {
        area: a,
        style,
        main: borderChars(main),
        sides,
        show,
        corners: styleNotFalse(n, 'borderCorners'),
        title,
      },
    });
    return shrink(a, +show[3], +show[0], +show[1], +show[2]);
  }

  /**
   * A Slot without a border of its own is outlined with dashes, as the web
   * editor does, so the region shows. It takes no room: the layout gives a
   * Slot no inset, and the program draws over the whole area.
   * Returns whether it drew one; too small an area is left plain.
   */
  dashedOutline(a: Area): boolean {
    if (a.w < 3 || a.h < 3) return false;
    this.ops.push({ op: 'dashed', area: a, style: Style.new().withFg(this.theme.muted()) });
    return true;
  }

  // ------------------------------------------------------------ components

  contentOf(n: ComponentNode, a: Area, inner: Area, text: Style): void {
    const muted = Style.new().withFg(this.theme.muted());
    const [c, s]: [Align, Align] = ['center', 'start'];
    const fixed = (line: Line, h: Align, v: Align, l: Align): Data => ({
      kind: 'fixed',
      lines: new kit.Lines([line], h, v, l),
    });
    const props = propsOf(n);
    const kind = kindOf(n);
    let data: Data;
    let area = a;
    switch (kind) {
      case 'Box':
      case 'Grid':
      case 'Spacer':
      case 'Screen':
      case 'Modal':
        return;

      // The name, so the person and the agent see which region is which.
      case 'Slot':
        data = fixed([[nameOf(n), muted]], c, c, c);
        break;

      case 'Text':
        data = {
          kind: 'text',
          content: propStr(n, 'content') ?? '',
          width: a.w,
          align: alignOf(propStr(n, 'align'), s),
        };
        break;

      // The label is centred in the whole inside of the border, so padding
      // never pushes it out of a tight button.
      case 'Button': {
        const b = buttonParts(n);
        const num = propNum(n, 'number');
        data = {
          kind: 'button',
          button: {
            label: b.label,
            iconLeft: b.iconLeft,
            iconRight: b.iconRight,
            number: num === undefined ? undefined : number(num),
            separated: b.separated,
            disabled: propTruthy(n, 'disabled'),
          },
        };
        area = inner;
        break;
      }

      case 'TextInput':
        data = {
          kind: 'input',
          input: { value: propStr(n, 'value') ?? '', placeholder: propStr(n, 'placeholder') ?? '' },
        };
        break;

      case 'Select':
        data = {
          kind: 'select',
          select: {
            options: propArray(n, 'options').filter((v): v is string => typeof v === 'string'),
            value: propStr(n, 'value') ?? '',
          },
        };
        break;

      case 'ProgressBar':
        data = {
          kind: 'progress',
          progress: { value: propNum(n, 'value') ?? 0, max: propNum(n, 'max') ?? 100 },
          width: a.w,
        };
        break;

      case 'Checkbox':
      case 'Radio': {
        const isBox = kind === 'Checkbox';
        const [onKey, offKey, onDefault, offDefault, onColor, offColor, brackets] = isBox
          ? ([
              'checkedIcon',
              'uncheckedIcon',
              '✓',
              ' ',
              'checkedColor',
              'uncheckedColor',
              ['[', ']'],
            ] as const)
          : ([
              'selectedIcon',
              'unselectedIcon',
              '●',
              '○',
              'selectedColor',
              'unselectedColor',
              ['(', ')'],
            ] as const);
        const icon = (key: string, dflt: string) => {
          const v = props[key];
          return typeof v === 'string' && v !== '' ? v : dflt;
        };
        const look: kit.CheckLook = {
          on: icon(onKey, onDefault),
          off: icon(offKey, offDefault),
          brackets: props.showBrackets !== false ? [brackets[0], brackets[1]] : undefined,
          onColor: this.color(styleStr(n, onColor) ?? 'green'),
          offColor: this.color(styleStr(n, offColor) ?? 'white'),
          labelColor: this.color(styleStr(n, 'labelColor') ?? 'white'),
        };
        const label = propStr(n, 'label');
        data = {
          kind: 'check',
          check: {
            checked: propTruthy(n, 'checked'),
            label: label !== undefined && label !== '' ? label : isBox ? 'Checkbox' : 'Option',
          },
          look,
        };
        break;
      }

      case 'Toggle':
        data = {
          kind: 'toggle',
          toggle: { on: propTruthy(n, 'checked'), label: propStr(n, 'label') ?? '' },
          onColor: this.color('green'),
        };
        break;

      case 'Spinner':
        data = fixed([['⣾ Loading...', text]], c, c, s);
        break;

      case 'Table': {
        const cols = props.columns;
        const columns = Array.isArray(cols) ? cols.map(cellText) : ['Col 1', 'Col 2'];
        const rows = propArray(n, 'rows').map((row) =>
          Array.isArray(row) ? row.map(cellText) : []
        );
        // The columns share the table's whole width, border and padding
        // included, as the editor draws them.
        const padW = horizontal(paddingSides(n));
        const borderW = horizontal(borderSides(n));
        data = { kind: 'table', table: { columns, rows }, width: a.w + borderW + padW };
        break;
      }

      case 'Tabs': {
        const tabs = propArray(n, 'tabs').map((t): kit.Tab => {
          if (typeof t === 'string') return { label: t, icon: '', status: false, hotkey: '' };
          if (t && typeof t === 'object' && !Array.isArray(t)) {
            return {
              label: objStr(t, 'label'),
              icon: objStr(t, 'icon'),
              status: truthy(field(t, 'status')),
              hotkey: objStr(t, 'hotkey'),
            };
          }
          return { label: '', icon: '', status: false, hotkey: '' };
        });
        const justifyS = layoutStr(n, 'justify');
        const justify: Align =
          justifyS === 'center' ? 'center' : justifyS === 'end' ? 'end' : 'start';
        data = {
          kind: 'tabs',
          tabs: { tabs, active: usize(propNum(n, 'activeTab') ?? 0) },
          width: inner.w,
          justify,
        };
        area = inner;
        break;
      }

      case 'Menu': {
        const color = (v: unknown, key: string): Color => {
          const s = field(v, key);
          return typeof s === 'string' ? this.theme.color(s) : undefined;
        };
        const items = propArray(n, 'items').map((v): kit.MenuItem => {
          const [label, icon, hotkey] = itemParts(v);
          return {
            label,
            icon,
            hotkey,
            separator: truthy(field(v, 'separator')),
            textColor: color(v, 'textColor'),
            selectedTextColor: color(v, 'selectedTextColor'),
            fillColor: color(v, 'fillColor'),
            selectedFillColor: color(v, 'selectedFillColor'),
            fillTextColor: color(v, 'fillTextColor'),
            selectedFillTextColor: color(v, 'selectedFillTextColor'),
          };
        });
        const menuStyle = propStr(n, 'menuStyle');
        const look: kit.MenuLook = {
          row: layoutType(n) === 'flexbox' && layoutStr(n, 'direction') === 'row',
          style: menuStyle === 'filled' ? 'filled' : menuStyle === 'line' ? 'line' : 'plain',
          gap: usize(Math.max(layoutNum(n, 'gap') ?? 0, 0)),
          justify: alignOf(layoutStr(n, 'justify'), s),
          align: alignOf(layoutStr(n, 'align'), c),
        };
        data = {
          kind: 'menu',
          menu: { items, selected: usize(propNum(n, 'selectedIndex') ?? 0) },
          look,
          width: a.w,
        };
        break;
      }

      case 'List': {
        const items = propArray(n, 'items').map(
          (v): kit.ListItem =>
            typeof v === 'string'
              ? { label: v, icon: '•', hotkey: '' }
              : { label: objStr(v, 'label'), icon: objStr(v, 'icon'), hotkey: objStr(v, 'hotkey') }
        );
        data = {
          kind: 'list',
          list: { items, selected: usize(propNum(n, 'selectedIndex') ?? 0) },
          h: alignOf(layoutStr(n, 'align'), s),
          v: alignOf(layoutStr(n, 'justify'), s),
        };
        break;
      }

      case 'Breadcrumb': {
        const items = propArray(n, 'items').map(
          (v): kit.Crumb =>
            typeof v === 'string'
              ? { label: v, icon: '' }
              : { label: objStr(v, 'label'), icon: objStr(v, 'icon') }
        );
        data = {
          kind: 'breadcrumb',
          breadcrumb: { items, separator: propStr(n, 'separator') ?? '' },
          width: a.w,
        };
        break;
      }

      case 'Tree': {
        const item = (v: unknown): kit.TreeItem => {
          const label = typeof v === 'string' ? v : objStr(v, 'label');
          const children = field(v, 'children');
          return { label, children: Array.isArray(children) ? children.map(item) : [] };
        };
        data = { kind: 'tree', tree: { items: propArray(n, 'items').map(item) } };
        break;
      }

      default:
        data = fixed([[kind, text]], c, c, s);
    }
    const lines = dataLines(data, text, muted);
    this.frame = this.ops.length;
    this.block(lines.lines, area, lines.h, lines.v, lines.line);
    this.content = { data, area, style: text, muted };
  }
}

/**
 * A component's content as the kit's data, with the design's fixed choices
 * (widths, alignment, looks) beside it: what `dataLines` hands the kit.
 */
export type Data =
  | { kind: 'text'; content: string; width: number; align: Align }
  | { kind: 'button'; button: kit.Button }
  | { kind: 'input'; input: kit.Input }
  | { kind: 'select'; select: kit.Select }
  /** `width`: the box's width. */
  | { kind: 'progress'; progress: kit.Progress; width: number }
  | { kind: 'check'; check: kit.Check; look: kit.CheckLook }
  /** `onColor`: the knob's colour while on. */
  | { kind: 'toggle'; toggle: kit.Toggle; onColor: Color }
  /** `width`: the table's whole width. */
  | { kind: 'table'; table: kit.Table; width: number }
  /** The box's width and where the row of tabs goes. */
  | { kind: 'tabs'; tabs: kit.Tabs; width: number; justify: Align }
  /** `width`: the box's width. */
  | { kind: 'menu'; menu: kit.Menu; look: kit.MenuLook; width: number }
  /** `h` across, `v` down. */
  | { kind: 'list'; list: kit.List; h: Align; v: Align }
  /** `width`: the box's width. */
  | { kind: 'breadcrumb'; breadcrumb: kit.Breadcrumb; width: number }
  | { kind: 'tree'; tree: kit.Tree }
  /** Content with no data of its own: a Slot's name, a Spinner. */
  | { kind: 'fixed'; lines: kit.Lines };

/** The lines the kit draws for this content (Rust's `Data::lines`). */
export function dataLines(d: Data, style: Style, muted: Style): kit.Lines {
  switch (d.kind) {
    case 'text':
      return kit.text(d.content, d.width, d.align, style);
    case 'button':
      return kit.button(d.button, style);
    case 'input':
      return kit.input(d.input, style);
    case 'select':
      return kit.select(d.select, style, muted);
    case 'progress':
      return kit.progress(d.progress, d.width, style);
    case 'check':
      return kit.check(d.check, d.look, style);
    case 'toggle':
      return kit.toggle(d.toggle, style, d.onColor);
    case 'table':
      return kit.table(d.table, d.width, style, muted);
    case 'tabs':
      return kit.tabs(d.tabs, d.width, d.justify, style);
    case 'menu':
      return kit.menu(d.menu, d.look, d.width, style, muted);
    case 'list':
      return kit.list(d.list, d.h, d.v, style, muted);
    case 'breadcrumb':
      return kit.breadcrumb(d.breadcrumb, d.width, style, muted);
    case 'tree':
      return kit.tree(d.tree, style);
    case 'fixed': {
      const l = new kit.Lines(d.lines.lines.slice(), d.lines.h, d.lines.v, d.lines.line);
      l.entries = d.lines.entries.slice();
      return l;
    }
  }
}

/**
 * What a component's content is and where it goes: drawn by the kit into
 * `area` from `data`, in the component's text style and the theme's muted
 * one.
 */
export interface Content {
  data: Data;
  area: Area;
  style: Style;
  muted: Style;
}

/**
 * One line per component: indented name, type, position and size in cells,
 * flags and event handlers.
 */
export function legend(regions: Region[]): string {
  const rows = regions.map((r) => {
    const notes: string[] = [];
    if (r.hidden) notes.push('hidden');
    if (r.overflow) notes.push('overflows parent');
    for (const [k, v] of Object.entries(r.events)) {
      notes.push(`${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`);
    }
    notes.push(`id=${r.id}`);
    return [
      `${'  '.repeat(r.depth)}${r.name === '' ? r.id : r.name}`,
      r.type,
      `${r.x},${r.y} ${r.width}x${r.height}`,
      notes.join(' '),
    ];
  });
  // Rust pads by characters (`chars().count()`) and bytes (`len()`).
  const chars = (s: string) => Array.from(s).length;
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  const w0 = Math.max(4, ...rows.map((r) => chars(r[0])));
  const w1 = Math.max(4, ...rows.map((r) => bytes(r[1])));
  const w2 = Math.max(10, ...rows.map((r) => bytes(r[2])));
  const pad = (s: string, w: number) => s + ' '.repeat(Math.max(w - chars(s), 0));
  let out = `${pad('name', w0)}  ${pad('type', w1)}  ${pad('x,y wxh', w2)}  notes\n`;
  for (const r of rows) out += `${pad(r[0], w0)}  ${pad(r[1], w1)}  ${pad(r[2], w2)}  ${r[3]}\n`;
  return out;
}

function itemParts(v: unknown): [string, string, string] {
  return typeof v === 'string'
    ? [v, '', '']
    : [objStr(v, 'label'), objStr(v, 'icon'), objStr(v, 'hotkey')];
}

function cellText(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return number(v);
  return JSON.stringify(v);
}

/** A background gradient: an angle in degrees and colour stops at 0 to 100. */
export class Gradient {
  angle: number;
  stops: [number, Rgb][];

  constructor(angle: number, stops: [number, Rgb][]) {
    this.angle = angle;
    this.stops = stops;
  }

  private turned(): number {
    return ((this.angle % 360) + 360) % 360;
  }

  /** Whether it runs across (left to right or back) rather than down. */
  horizontal(): boolean {
    const angle = this.turned();
    return (angle >= 45 && angle < 135) || (angle >= 225 && angle < 315);
  }

  /** Whether it runs right to left or bottom to top. */
  reversed(): boolean {
    const angle = this.turned();
    return this.horizontal() ? angle >= 225 && angle < 315 : angle >= 180;
  }

  /** The colour of cell (x, y) of area `a`. */
  colorAt(a: Area, x: number, y: number): Rgb {
    let t: number;
    if (this.horizontal()) t = a.w > 1 ? (x - a.x) / (a.w - 1) : 0;
    else t = a.h > 1 ? (y - a.y) / (a.h - 1) : 0;
    if (this.reversed()) t = 1 - t;
    return this.at(t);
  }

  at(t: number): Rgb {
    const pct = t * 100;
    const first = this.stops[0];
    const last = this.stops[this.stops.length - 1];
    if (pct <= first[0]) return first[1];
    if (pct >= last[0]) return last[1];
    for (let i = 0; i + 1 < this.stops.length; i++) {
      const [p0, c0] = this.stops[i];
      const [p1, c1] = this.stops[i + 1];
      if (pct >= p0 && pct <= p1) {
        const k = p1 > p0 ? (pct - p0) / (p1 - p0) : 0;
        // Rust's `round` (half away from zero) and `as u8` (saturating).
        const lerp = (a: number, b: number) => {
          const v = a + (b - a) * k;
          return Math.min(Math.max(Math.sign(v) * Math.round(Math.abs(v)), 0), 255);
        };
        return [lerp(c0[0], c1[0]), lerp(c0[1], c1[1]), lerp(c0[2], c1[2])];
      }
    }
    return last[1];
  }
}

/** f64's `total_cmp`, for the numbers JSON can hold: -0 before 0. */
function totalCmp(a: number, b: number): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return (Object.is(a, 0) ? 1 : 0) - (Object.is(b, 0) ? 1 : 0);
}

/** `style.backgroundGradient` when it has at least two stops (as the editor requires). */
function gradient(n: ComponentNode): Gradient | undefined {
  const g = styleOf(n).backgroundGradient;
  const stopsV = field(g, 'stops');
  if (!Array.isArray(stopsV)) return undefined;
  const stops: [number, Rgb][] = [];
  for (const s of stopsV) {
    const pos = field(s, 'position');
    const color = field(s, 'color');
    if (typeof pos !== 'number' || typeof color !== 'string') continue;
    const rgb = toRgb(parseHex(color) ?? '');
    if (rgb) stops.push([pos, rgb]);
  }
  if (stops.length < 2) return undefined;
  stops.sort((a, b) => totalCmp(a[0], b[0]));
  const angle = field(g, 'angle');
  return new Gradient(typeof angle === 'number' ? angle : 0, stops);
}
