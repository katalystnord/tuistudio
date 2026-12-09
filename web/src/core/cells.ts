// Terminal cells: the parts of ratatui-core's `Buffer`, `Cell`, `Style` and
// `Modifier` the renderer relies on (ratatui-core 0.1.2), and the width of one
// character as Rust's unicode-width 0.2.3 gives it.
//
// Colours are "#rrggbb" strings; `undefined` is Ratatui's `Color::Reset`, the
// terminal's own colour.

import { textWidth } from '../utils/layout/measure';

/** A colour: "#rrggbb", or undefined for the terminal's default. */
export type Color = string | undefined;

/** Text attributes as bit flags, with Ratatui's values. */
export const Modifier = {
  BOLD: 1 << 0,
  DIM: 1 << 1,
  ITALIC: 1 << 2,
  UNDERLINED: 1 << 3,
  SLOW_BLINK: 1 << 4,
  RAPID_BLINK: 1 << 5,
  REVERSED: 1 << 6,
  HIDDEN: 1 << 7,
  CROSSED_OUT: 1 << 8,
} as const;

export type Modifier = number;

/** Whether `flags` has every bit of `m`. */
export const contains = (flags: Modifier, m: Modifier) => (flags & m) === m;

/**
 * A style is a patch, not a full description: `fg` and `bg` set a colour only
 * when given, `addModifier` turns attributes on and `subModifier` turns them
 * off. Immutable; the builder methods return a new style (Rust's `fg`, `bg`,
 * `add_modifier` and `remove_modifier`).
 */
export class Style {
  readonly fg: Color;
  readonly bg: Color;
  readonly addModifier: Modifier;
  readonly subModifier: Modifier;

  constructor(fg?: Color, bg?: Color, addModifier: Modifier = 0, subModifier: Modifier = 0) {
    this.fg = fg;
    this.bg = bg;
    this.addModifier = addModifier;
    this.subModifier = subModifier;
  }

  static new(): Style {
    return new Style();
  }

  /** Rust's `Style::fg`. */
  withFg(c: string): Style {
    return new Style(c, this.bg, this.addModifier, this.subModifier);
  }

  /** Rust's `Style::bg`. */
  withBg(c: string): Style {
    return new Style(this.fg, c, this.addModifier, this.subModifier);
  }

  /** Rust's `Style::add_modifier`: on, and no longer removed. */
  withModifier(m: Modifier): Style {
    return new Style(this.fg, this.bg, this.addModifier | m, this.subModifier & ~m);
  }

  /** Rust's `Style::remove_modifier`: off, and no longer added. */
  withoutModifier(m: Modifier): Style {
    return new Style(this.fg, this.bg, this.addModifier & ~m, this.subModifier | m);
  }

  /** This style with `addModifier` set as given and nothing else changed. */
  withAddModifier(m: Modifier): Style {
    return new Style(this.fg, this.bg, m, this.subModifier);
  }
}

/** One terminal cell. A new or reset cell is a space in the default colours. */
export class Cell {
  symbol = ' ';
  fg: Color = undefined;
  bg: Color = undefined;
  modifier: Modifier = 0;

  reset(): void {
    this.symbol = ' ';
    this.fg = undefined;
    this.bg = undefined;
    this.modifier = 0;
  }

  setSymbol(symbol: string): this {
    this.symbol = symbol;
    return this;
  }

  /** Patch the style onto the cell: given colours replace, modifiers are added then removed. */
  setStyle(style: Style): this {
    if (style.fg !== undefined) this.fg = style.fg;
    if (style.bg !== undefined) this.bg = style.bg;
    this.modifier = (this.modifier | style.addModifier) & ~style.subModifier;
    return this;
  }
}

/** A rectangle of cells (Ratatui's `layout::Rect`). */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A grid of cells covering `area`; cells are addressed by absolute (x, y). */
export class Buffer {
  readonly area: Rect;
  readonly content: Cell[];

  constructor(area: Rect) {
    this.area = { ...area };
    this.content = Array.from({ length: area.width * area.height }, () => new Cell());
  }

  static empty(area: Rect): Buffer {
    return new Buffer(area);
  }

  /** The cell at (x, y); like Rust's indexing, out of the area is an error. */
  get(x: number, y: number): Cell {
    const { area } = this;
    if (x < area.x || y < area.y || x >= area.x + area.width || y >= area.y + area.height) {
      throw new RangeError(`cell (${x}, ${y}) is outside the buffer ${JSON.stringify(area)}`);
    }
    return this.content[(y - area.y) * area.width + (x - area.x)];
  }
}

// Single characters whose width string-width 9.0.0 gives differently from
// Rust's unicode-width 0.2.3 (`UnicodeWidthChar::width`): [first, last,
// Rust's width]. Found by comparing every code point (2026-12-09). Strings are
// still measured with string-width, as the layout engine does.
// prettier-ignore
const CHAR_WIDTH_EXCEPTIONS: [number, number, number][] = [
  [0x5c8, 0x5c9, 0], [0x605, 0x605, 0], [0x890, 0x891, 0], [0x8e2, 0x8e2, 0],
  [0x9be, 0x9be, 0], [0x9d7, 0x9d7, 0], [0xb3e, 0xb3e, 0], [0xb53, 0xb54, 0],
  [0xb57, 0xb57, 0], [0xbbe, 0xbbe, 0], [0xbd7, 0xbd7, 0], [0xcc0, 0xcc0, 0],
  [0xcc2, 0xcc2, 0], [0xcc7, 0xcc8, 0], [0xcca, 0xccb, 0], [0xcd5, 0xcd6, 0],
  [0xd3e, 0xd3e, 0], [0xd4e, 0xd4e, 0], [0xd57, 0xd57, 0], [0xdcf, 0xdcf, 0],
  [0xddf, 0xddf, 0], [0x115f, 0x115f, 2], [0x1161, 0x11ff, 0], [0x1715, 0x1715, 0],
  [0x1734, 0x1734, 0], [0x17a4, 0x17a4, 2], [0x17d8, 0x17d8, 3], [0x1ade, 0x1adf, 0],
  [0x1aec, 0x1af0, 0], [0x1b35, 0x1b35, 0], [0x1b3b, 0x1b3b, 0], [0x1b3d, 0x1b3d, 0],
  [0x1b43, 0x1b44, 0], [0x1baa, 0x1baa, 0], [0x1bf2, 0x1bf3, 0], [0x2d7f, 0x2d7f, 1],
  [0x302e, 0x302f, 0], [0xa8fa, 0xa8fa, 0], [0xa953, 0xa953, 0], [0xa9c0, 0xa9c0, 0],
  [0xd7b0, 0xd7c6, 0], [0xd7cb, 0xd7fb, 0], [0xfff9, 0xfffb, 1], [0x10ecb, 0x10ecf, 0],
  [0x10ef0, 0x10ef9, 0], [0x111c0, 0x111c0, 0], [0x111c2, 0x111c3, 0], [0x11235, 0x11235, 0],
  [0x1133e, 0x1133e, 0], [0x1134d, 0x1134d, 0], [0x11357, 0x11357, 0], [0x113b8, 0x113b8, 0],
  [0x113c2, 0x113c2, 0], [0x113c5, 0x113c5, 0], [0x113c7, 0x113c9, 0], [0x113cf, 0x113cf, 0],
  [0x113d1, 0x113d1, 0], [0x114b0, 0x114b0, 0], [0x114bd, 0x114bd, 0], [0x115af, 0x115af, 0],
  [0x116b6, 0x116b6, 0], [0x11930, 0x11930, 0], [0x1193d, 0x1193d, 0], [0x1193f, 0x1193f, 0],
  [0x11941, 0x11941, 0], [0x11a84, 0x11a89, 0], [0x11d46, 0x11d46, 0], [0x11df0, 0x11df0, 0],
  [0x11f02, 0x11f02, 0], [0x11f41, 0x11f41, 0], [0x13430, 0x1343f, 1], [0x16ff0, 0x16ff1, 0],
  [0x1d127, 0x1d128, 0], [0x1d165, 0x1d166, 0], [0x1d16d, 0x1d172, 0], [0x1d250, 0x1d252, 0],
  [0x1d25b, 0x1d25c, 0], [0x1d25f, 0x1d25f, 0], [0x1d280, 0x1d281, 0], [0x1f1e6, 0x1f1ff, 1],
];

/**
 * The cells one character takes, or undefined for a control character
 * (U+0000 to U+001F and U+007F to U+009F), as unicode-width's
 * `UnicodeWidthChar::width`.
 */
export function charWidth(ch: string): number | undefined {
  const cp = ch.codePointAt(0) ?? 0;
  if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) return undefined;
  if (cp < 0x7f) return 1;
  for (const [first, last, w] of CHAR_WIDTH_EXCEPTIONS) {
    if (cp < first) break;
    if (cp <= last) return w;
  }
  return textWidth(ch);
}

/**
 * The cells a buffer cell's symbol takes: its characters' widths added up,
 * at least 1. The same rule `put` writes by, so whatever walks the cells
 * (text and ANSI output, the generators' runs) steps as it did.
 */
export function symbolWidth(sym: string): number {
  let w = 0;
  for (const ch of sym) w += charWidth(ch) ?? 0;
  return Math.max(w, 1);
}
