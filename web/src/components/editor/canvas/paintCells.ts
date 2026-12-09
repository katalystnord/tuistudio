// Paints the core's cells (`render(...).buffer`) onto a 2D canvas, one cell per
// grid square: what the canvas shows is what a terminal shows for the design.
//
// Works in device pixels. Cell edges are rounded to whole pixels once, from
// the cell's index, so neighbouring cells share an edge exactly at any zoom
// and device pixel ratio. Backgrounds first (so a wide glyph is not covered by
// the next cell's background), then each symbol: box drawing and block
// characters as shapes (boxdraw.ts), the rest as text centred in its cells,
// squeezed to fit them. No React and no stores here; the canvas component
// and the tests both call `paintCells`.

import { Modifier, kit, type Buffer, type Theme } from '../../../core';
import { drawShape, mix, type CellBox, type ShapeTarget } from './boxdraw';

/** What painting needs of a canvas 2D context (a test can record these calls). */
export interface PaintTarget extends ShapeTarget {
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
}

export interface PaintMetrics {
  /** One cell in device pixels; may be fractional (zoom, device pixel ratio). */
  cellWidth: number;
  cellHeight: number;
  /** The CSS font family for text. */
  fontFamily: string;
}

export const CELL_FONT_FAMILY =
  '"DejaVu Sans Mono", "Cascadia Mono", Menlo, Consolas, "Liberation Mono", monospace';

/** The share of the foreground a dim cell's text keeps, the rest is its background. */
export const DIM_SHARE = 0.6;

/** The font size for a cell, in device pixels. */
export function fontSize(m: PaintMetrics): number {
  return Math.min(m.cellWidth * 1.6, m.cellHeight * 0.85);
}

/** A cell's colours as a terminal shows them: theme defaults, reversed, dim. */
export function cellColors(
  fg: string | undefined,
  bg: string | undefined,
  modifier: number,
  defaultFg: string,
  defaultBg: string
): { fg: string; bg: string } {
  let f = fg ?? defaultFg;
  let b = bg ?? defaultBg;
  if (modifier & Modifier.REVERSED) [f, b] = [b, f];
  if (modifier & Modifier.DIM) f = mix(f, b, DIM_SHARE);
  return { fg: f, bg: b };
}

/** Cells a symbol covers, at least one: `kit.width` (as `toText`), remembered. */
const widths = new Map<string, number>();
function span(sym: string): number {
  if (sym.length === 1) {
    const c = sym.charCodeAt(0);
    if (c >= 0x20 && c < 0x7f) return 1;
  }
  let w = widths.get(sym);
  if (w === undefined) {
    w = Math.max(kit.width(sym), 1);
    if (widths.size > 4096) widths.clear();
    widths.set(sym, w);
  }
  return w;
}

/** Paint every cell of `buf`; the target must be `buf`'s size in cells times the metrics. */
export function paintCells(t: PaintTarget, buf: Buffer, theme: Theme, m: PaintMetrics): void {
  const { width, height } = buf.area;
  const xs = Array.from({ length: width + 1 }, (_, i) => Math.round(i * m.cellWidth));
  const ys = Array.from({ length: height + 1 }, (_, i) => Math.round(i * m.cellHeight));
  const base = theme.background();
  const ink = theme.foreground();
  const colors = buf.content.map((c) => cellColors(c.fg, c.bg, c.modifier, ink, base));
  // A terminal draws a wide character over its cells in its own colours: the
  // cells it covers are never written (Ratatui's diff skips them, as `toAnsi`
  // does), so their own backgrounds do not show.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; ) {
      const n = Math.min(span(buf.content[y * width + x].symbol), width - x);
      for (let k = 1; k < n; k++) colors[y * width + x + k] = colors[y * width + x];
      x += n;
    }
  }

  t.fillStyle = base;
  t.fillRect(0, 0, xs[width], ys[height]);

  // Backgrounds, a run of equal colours at a time.
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      const bg = colors[y * width + x].bg;
      let end = x + 1;
      while (end < width && colors[y * width + end].bg === bg) end++;
      if (bg !== base) {
        t.fillStyle = bg;
        t.fillRect(xs[x], ys[y], xs[end] - xs[x], ys[y + 1] - ys[y]);
      }
      x = end;
    }
  }

  // Symbols and their lines. A wide character covers the next cell too; that
  // cell holds no symbol of its own (as in `toText`).
  const size = fontSize(m);
  // The four fonts, and the context's current font and fill: setting either
  // parses a string, so it is done only when they change.
  const fonts = [0, 1, 2, 3].map(
    (i) => `${i & 2 ? 'italic ' : ''}${i & 1 ? 'bold ' : ''}${size}px ${m.fontFamily}`
  );
  let font = '';
  let fill = '';
  const setFill = (c: string) => {
    if (c !== fill) t.fillStyle = fill = c;
  };
  t.textAlign = 'center';
  t.textBaseline = 'middle';
  const line = Math.max(1, Math.round(m.cellHeight / 16));
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      const c = buf.content[y * width + x];
      const sym = c.symbol;
      const mod = c.modifier;
      const n = Math.min(span(sym), width - x);
      const i = y * width + x;
      x += n;
      if (mod & Modifier.HIDDEN) continue;
      const decorated = mod & (Modifier.UNDERLINED | Modifier.CROSSED_OUT);
      if (sym === ' ' && !decorated) continue;
      const box: CellBox = { left: xs[x - n], top: ys[y], right: xs[x], bottom: ys[y + 1] };
      const { fg, bg } = colors[i];
      if (sym.trim() !== '') {
        if (drawShape(t, box, sym, fg, bg)) {
          // The shapes set the fill themselves.
          fill = '';
        } else {
          const f = fonts[(mod & Modifier.BOLD ? 1 : 0) | (mod & Modifier.ITALIC ? 2 : 0)];
          if (f !== font) t.font = font = f;
          setFill(fg);
          t.fillText(
            sym,
            (box.left + box.right) / 2,
            (box.top + box.bottom) / 2,
            box.right - box.left
          );
        }
      }
      if (decorated) {
        setFill(fg);
        const w = box.right - box.left;
        if (mod & Modifier.UNDERLINED) t.fillRect(box.left, box.bottom - 2 * line, w, line);
        if (mod & Modifier.CROSSED_OUT)
          t.fillRect(box.left, Math.round((box.top + box.bottom) / 2), w, line);
      }
    }
  }
}
