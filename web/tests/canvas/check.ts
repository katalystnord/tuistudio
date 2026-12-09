// Checks that what the canvas painted is the renderer's cells, without
// depending on fonts: the 2D context's calls are recorded (fillRect, fillText,
// stroked paths), the rectangles and paths are rasterised here, and every
// cell is compared with the Buffer `render()` gave:
//
// - backgrounds: every pixel of a cell that is not part of its symbol is the
//   cell's background (theme default, reversed);
// - text: exactly one fillText per non-blank cell, with the cell's symbol, at
//   the centre of its cells (two for a wide character), squeezed to their
//   width, in its colour (reversed, dim), bold and italic as the cell says;
// - underline and crossed-out: whole-width lines in the right part of the cell,
//   and none where the cell has neither;
// - box drawing: the arms the Unicode name of the character gives (light,
//   heavy, double), each reaching its edge, and the lines of neighbouring
//   cells meeting on exactly the same pixels; block elements and shades.
//
// Used by tests/canvas/paint.test.ts (with a recording context) and by
// scripts/check-canvas.mjs (in the browser, recording the editor's real canvas).
// Independent of paintCells.ts: it imports nothing from the painter.

import { Modifier, kit, type Buffer, type Theme } from '../../src/core';
import NAMES from './box-names.json';

/** One recorded drawing call, with the context state it used. */
export type Call =
  | { op: 'fillRect'; x: number; y: number; w: number; h: number; fill: string }
  | {
      op: 'fillText';
      text: string;
      x: number;
      y: number;
      maxWidth?: number;
      fill: string;
      font: string;
      align: string;
      baseline: string;
    }
  | {
      op: 'stroke';
      paths: [number, number][][];
      width: number;
      stroke: string;
      /** The clipping rectangle, if one is set: x0, y0, x1, y1. */
      clip?: [number, number, number, number];
    };

/** A stand-in for a 2D context that records what is drawn on it. */
export class Recorder {
  calls: Call[] = [];
  fillStyle: string = '#000000';
  strokeStyle: string = '#000000';
  lineWidth = 1;
  lineCap: CanvasLineCap = 'butt';
  lineJoin: CanvasLineJoin = 'miter';
  font = '10px sans-serif';
  textAlign: CanvasTextAlign = 'start';
  textBaseline: CanvasTextBaseline = 'alphabetic';
  private paths: [number, number][][] = [];
  private rects: [number, number, number, number][] = [];
  private clipRect: [number, number, number, number] | undefined;
  private saved: ([number, number, number, number] | undefined)[] = [];

  save(): void {
    this.saved.push(this.clipRect);
  }
  restore(): void {
    this.clipRect = this.saved.pop();
  }
  rect(x: number, y: number, w: number, h: number): void {
    this.rects.push([x, y, x + w, y + h]);
  }
  /** Only a single rectangle is supported as a clip, the only kind the painter uses. */
  clip(): void {
    const r = this.rects[this.rects.length - 1];
    if (this.rects.length !== 1 || this.paths.length) throw new Error('clip: one rectangle only');
    this.clipRect = this.clipRect
      ? [
          Math.max(r[0], this.clipRect[0]),
          Math.max(r[1], this.clipRect[1]),
          Math.min(r[2], this.clipRect[2]),
          Math.min(r[3], this.clipRect[3]),
        ]
      : r;
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    this.calls.push({ op: 'fillRect', x, y, w, h, fill: this.fillStyle });
  }
  fillText(text: string, x: number, y: number, maxWidth?: number): void {
    this.calls.push({
      op: 'fillText',
      text,
      x,
      y,
      maxWidth,
      fill: this.fillStyle,
      font: this.font,
      align: this.textAlign,
      baseline: this.textBaseline,
    });
  }
  beginPath(): void {
    this.paths = [];
    this.rects = [];
  }
  moveTo(x: number, y: number): void {
    this.paths.push([[x, y]]);
  }
  lineTo(x: number, y: number): void {
    if (this.paths.length === 0) this.paths.push([]);
    this.paths[this.paths.length - 1].push([x, y]);
  }
  stroke(): void {
    this.calls.push({
      op: 'stroke',
      paths: this.paths.map((p) => p.slice()),
      width: this.lineWidth,
      stroke: this.strokeStyle,
      clip: this.clipRect,
    });
  }
}

export interface CheckMetrics {
  /** One cell in device pixels. */
  cellWidth: number;
  cellHeight: number;
}

// ------------------------------------------------------------------ colours

const hexRgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const rgbHex = (v: number[]) => '#' + v.map((n) => n.toString(16).padStart(2, '0')).join('');
/** `a` over `b`, `a` at `share`. */
const blend = (a: string, b: string, share: number) => {
  const [x, y] = [hexRgb(a), hexRgb(b)];
  return rgbHex(x.map((v, i) => Math.round(v * share + y[i] * (1 - share))));
};
const norm = (c: string) => c.toLowerCase();

/** What a terminal shows for a cell's colours. */
function expectedColors(
  fg: string | undefined,
  bg: string | undefined,
  modifier: number,
  theme: Theme
): { fg: string; bg: string } {
  let f = fg ?? theme.foreground();
  let b = bg ?? theme.background();
  if (modifier & Modifier.REVERSED) [f, b] = [b, f];
  // Dim: the text at 60% over its background, as the Rust editor draws it.
  if (modifier & Modifier.DIM) f = blend(f, b, 0.6);
  return { fg: norm(f), bg: norm(b) };
}

// ------------------------------------------------------------- box drawing

type Weight = 'light' | 'heavy' | 'double';
type Side = 'up' | 'right' | 'down' | 'left';
type Arms = Partial<Record<Side, Weight>>;

const SIDES: Side[] = ['up', 'right', 'down', 'left'];

/**
 * The arms of a box drawing character from its Unicode name, e.g. "BOX
 * DRAWINGS UP HEAVY AND RIGHT DOWN LIGHT"; undefined for dashes and diagonals.
 */
export function armsFromName(name: string): Arms | undefined {
  if (!name.startsWith('BOX DRAWINGS ')) return undefined;
  if (/DASH|DIAGONAL/.test(name)) return undefined;
  const words = name
    .slice('BOX DRAWINGS '.length)
    .replace('ARC ', '')
    .split(' AND ')
    .map((g) => g.split(' '));
  const weightOf = (w: string): Weight | undefined =>
    w === 'LIGHT' || w === 'SINGLE'
      ? 'light'
      : w === 'HEAVY'
        ? 'heavy'
        : w === 'DOUBLE'
          ? 'double'
          : undefined;
  const sidesOf = (w: string): Side[] =>
    w === 'HORIZONTAL'
      ? ['left', 'right']
      : w === 'VERTICAL'
        ? ['up', 'down']
        : (SIDES as string[]).includes(w.toLowerCase())
          ? [w.toLowerCase() as Side]
          : [];
  const arms: Arms = {};
  let carried: Weight | undefined;
  for (const group of words) {
    const first = weightOf(group[0]);
    const last = weightOf(group[group.length - 1]);
    // A weight before the directions carries on to groups without their own.
    if (first) carried = first;
    const weight = first ?? last ?? carried;
    if (!weight) throw new Error(`no weight in ${name}`);
    for (const w of group) for (const s of sidesOf(w)) arms[s] = weight;
  }
  return arms;
}

const NAME = NAMES as Record<string, string>;
const nameOf = (sym: string) =>
  sym.length === 1 ? NAME[sym.charCodeAt(0).toString(16).toUpperCase()] : undefined;
const isBoxOrBlock = (sym: string) => nameOf(sym) !== undefined;

// ------------------------------------------------------------ rasterising

/** The recorded rectangles and paths as pixels: a palette index per pixel, 0 for untouched. */
class Raster {
  readonly px: Uint16Array;
  readonly palette: string[] = ['<none>'];
  private index = new Map<string, number>();

  constructor(
    readonly width: number,
    readonly height: number
  ) {
    this.px = new Uint16Array(width * height);
  }

  private colour(c: string): number {
    const k = norm(c);
    let i = this.index.get(k);
    if (i === undefined) {
      i = this.palette.length;
      this.palette.push(k);
      this.index.set(k, i);
    }
    return i;
  }

  rect(x: number, y: number, w: number, h: number, c: string, problems: string[]): void {
    if (![x, y, w, h].every(Number.isInteger)) {
      problems.push(`fillRect off whole pixels: ${x}, ${y}, ${w} x ${h}`);
    }
    const ci = this.colour(c);
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.width, Math.round(x + w));
    const y1 = Math.min(this.height, Math.round(y + h));
    for (let j = y0; j < y1; j++) this.px.fill(ci, j * this.width + x0, j * this.width + x1);
  }

  /** A pixel is covered when its centre is nearer the polyline than half the width. */
  stroke(
    paths: [number, number][][],
    lw: number,
    c: string,
    clip: [number, number, number, number] = [0, 0, this.width, this.height]
  ): void {
    const ci = this.colour(c);
    const inClip = (x: number, y: number) =>
      x + 0.5 > clip[0] && x + 0.5 < clip[2] && y + 0.5 > clip[1] && y + 0.5 < clip[3];
    const r = lw / 2;
    for (const path of paths) {
      for (let i = 0; i + 1 < path.length; i++) {
        const [ax, ay] = path[i];
        const [bx, by] = path[i + 1];
        const minX = Math.max(0, Math.floor(Math.min(ax, bx) - r));
        const maxX = Math.min(this.width - 1, Math.ceil(Math.max(ax, bx) + r));
        const minY = Math.max(0, Math.floor(Math.min(ay, by) - r));
        const maxY = Math.min(this.height - 1, Math.ceil(Math.max(ay, by) + r));
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        if (len2 === 0) continue; // An empty segment with flat ends draws nothing.
        for (let py = minY; py <= maxY; py++) {
          for (let qx = minX; qx <= maxX; qx++) {
            const cx = qx + 0.5;
            const cy = py + 0.5;
            const t = ((cx - ax) * dx + (cy - ay) * dy) / len2;
            // Flat ends: only the part beside the segment counts.
            if (t < 0 || t > 1) continue;
            const ex = ax + t * dx - cx;
            const ey = ay + t * dy - cy;
            if (ex * ex + ey * ey < r * r - 1e-9 && inClip(qx, py))
              this.px[py * this.width + qx] = ci;
          }
        }
      }
    }
  }

  at(x: number, y: number): string {
    return this.palette[this.px[y * this.width + x]];
  }
}

// ------------------------------------------------------------------ check

/**
 * What is wrong with `calls` as a painting of `buf` in `theme`; empty when
 * nothing is. At most `limit` problems are listed.
 */
export function checkPaint(
  calls: Call[],
  buf: Buffer,
  theme: Theme,
  m: CheckMetrics,
  limit = 20
): string[] {
  const problems: string[] = [];
  const { width, height } = buf.area;
  const xs = Array.from({ length: width + 1 }, (_, i) => Math.round(i * m.cellWidth));
  const ys = Array.from({ length: height + 1 }, (_, i) => Math.round(i * m.cellHeight));
  const raster = new Raster(xs[width], ys[height]);
  const texts: Extract<Call, { op: 'fillText' }>[] = [];
  for (const c of calls) {
    if (c.op === 'fillRect') raster.rect(c.x, c.y, c.w, c.h, c.fill, problems);
    else if (c.op === 'stroke') raster.stroke(c.paths, c.width, c.stroke, c.clip);
    else texts.push(c);
  }
  const report = (msg: string) => {
    if (problems.length < limit) problems.push(msg);
  };

  // The cells as a terminal shows them, a wide character over its cells.
  interface Want {
    x: number;
    y: number;
    span: number;
    sym: string;
    fg: string;
    bg: string;
    mod: number;
  }
  const wants: Want[] = [];
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      const c = buf.get(x, y);
      const span = Math.min(Math.max(kit.width(c.symbol), 1), width - x);
      wants.push({
        x,
        y,
        span,
        sym: c.symbol,
        mod: c.modifier,
        ...expectedColors(c.fg, c.bg, c.modifier, theme),
      });
      x += span;
    }
  }

  // Text: one call per non-blank, non-shape, visible cell.
  const textAt = new Map<string, Extract<Call, { op: 'fillText' }>[]>();
  const key = (x: number, y: number) => `${x.toFixed(2)},${y.toFixed(2)}`;
  for (const t of texts) {
    const k = key(t.x, t.y);
    textAt.set(k, [...(textAt.get(k) ?? []), t]);
  }
  const used = new Set<Extract<Call, { op: 'fillText' }>>();
  for (const w of wants) {
    const blank = w.sym.trim() === '' || (w.mod & Modifier.HIDDEN) !== 0;
    if (blank || isBoxOrBlock(w.sym)) continue;
    const left = xs[w.x];
    const right = xs[w.x + w.span];
    const cx = (left + right) / 2;
    const cy = (ys[w.y] + ys[w.y + 1]) / 2;
    const found = textAt.get(key(cx, cy)) ?? [];
    const where = `cell (${w.x}, ${w.y}) ${JSON.stringify(w.sym)}`;
    if (found.length !== 1) {
      report(`${where}: ${found.length} texts drawn at its centre, want 1`);
      continue;
    }
    const t = found[0];
    used.add(t);
    if (t.text !== w.sym) report(`${where}: drew ${JSON.stringify(t.text)}`);
    if (t.align !== 'center' || t.baseline !== 'middle')
      report(`${where}: aligned ${t.align}/${t.baseline}, want center/middle`);
    if (t.maxWidth === undefined || Math.abs(t.maxWidth - (right - left)) > 1e-6)
      report(`${where}: squeezed to ${t.maxWidth}, want its ${w.span} cell(s), ${right - left}px`);
    if (norm(t.fill) !== w.fg) report(`${where}: text colour ${t.fill}, want ${w.fg}`);
    const bold = /\bbold\b|\b700\b/.test(t.font);
    const italic = /\bitalic\b/.test(t.font);
    if (bold !== ((w.mod & Modifier.BOLD) !== 0)) report(`${where}: bold is ${bold} (${t.font})`);
    if (italic !== ((w.mod & Modifier.ITALIC) !== 0))
      report(`${where}: italic is ${italic} (${t.font})`);
  }
  for (const t of texts)
    if (!used.has(t))
      report(`text ${JSON.stringify(t.text)} drawn at (${t.x}, ${t.y}), no cell has it there`);

  // Pixels, cell by cell.
  const light: number[] = [];
  const heavy: { where: string; width: number }[] = [];
  const doubles: { where: string; spacing: number }[] = [];
  const armRuns = new Map<string, { side: Side; weight?: Weight; runs: [number, number][] }[]>();
  for (const w of wants) {
    const L = xs[w.x];
    const R = xs[w.x + w.span];
    const T = ys[w.y];
    const B = ys[w.y + 1];
    const where = `cell (${w.x}, ${w.y}) ${JSON.stringify(w.sym)}`;
    const hidden = (w.mod & Modifier.HIDDEN) !== 0;
    const name = hidden ? undefined : nameOf(w.sym);
    const blockName = name && !name.startsWith('BOX DRAWINGS') ? name : undefined;
    const arms = name ? armsFromName(name) : undefined;

    // Which pixels may be the foreground, which must be.
    const lit = (x: number, y: number) => raster.at(x, y) === w.fg;
    let bad = 0;
    let firstBad = '';
    const allowed = (colour: string, bg: string) =>
      colour === bg ||
      (!hidden &&
        (colour === w.fg || (blockName !== undefined && colour === shadeColour(blockName, w))));
    // A wide character's background covers all its cells: a terminal never
    // writes the cells it covers (Ratatui's diff skips them, as toAnsi does).
    for (let y = T; y < B; y++) {
      for (let x = L; x < R; x++) {
        const c = raster.at(x, y);
        if (!allowed(c, w.bg) && bad++ === 0) firstBad = `${c} at pixel (${x - L}, ${y - T})`;
      }
    }
    if (bad)
      report(
        `${where}: ${bad} pixels neither the background nor its symbol ${w.fg}: first ${firstBad}`
      );
    if (w.fg === w.bg) continue; // Nothing to tell apart.

    // Underline and crossed-out: whole rows of the foreground in the cell.
    if (!name) {
      const rows: number[] = [];
      for (let y = T; y < B; y++) {
        let n = 0;
        for (let x = L; x < R; x++) if (lit(x, y)) n++;
        if (n === R - L) rows.push(y - T);
        else if (n > 0) report(`${where}: a partial line in pixel row ${y - T}`);
      }
      const h = B - T;
      const under = rows.some((r) => r >= h * 0.75);
      const cross = rows.some((r) => r >= h * 0.375 && r < h * 0.625);
      const stray = rows.filter((r) => !(r >= h * 0.75) && !(r >= h * 0.375 && r < h * 0.625));
      const wantU = !hidden && (w.mod & Modifier.UNDERLINED) !== 0;
      const wantX = !hidden && (w.mod & Modifier.CROSSED_OUT) !== 0;
      if (under !== wantU) report(`${where}: underline ${under ? 'drawn' : 'missing'}`);
      if (cross !== wantX) report(`${where}: crossed-out line ${cross ? 'drawn' : 'missing'}`);
      if (stray.length) report(`${where}: lines in pixel rows ${stray.join(',')}`);
      continue;
    }

    if (blockName) {
      checkBlock(blockName, w, L, R, T, B, where);
      continue;
    }

    if (!arms) continue; // Dashes and diagonals: colours checked above.
    // In cells under 6 pixels wide a double line cannot keep off the edges.
    if (m.cellWidth < 6) continue;
    // A line through the cell's whole width, in rows of the given part.
    const fullRow = (from: number, to: number) =>
      range(T, B).filter(
        (y) =>
          y - T >= (B - T) * from && y - T < (B - T) * to && range(L, R).every((x) => lit(x, y))
      );
    const underRows = new Set(fullRow(0.75, 1));
    if ((w.mod & Modifier.UNDERLINED) !== 0 && underRows.size === 0)
      report(`${where}: underline missing`);
    if ((w.mod & Modifier.CROSSED_OUT) !== 0) {
      // The crossed-out line runs over the horizontal arms; check only it.
      if (fullRow(0.375, 0.625).length === 0) report(`${where}: crossed-out line missing`);
      continue;
    }
    const onLine = (x: number, y: number) =>
      lit(x, y) && !((w.mod & Modifier.UNDERLINED) !== 0 && underRows.has(y));
    // Lit runs along each edge, which must match the arms from the name.
    const runs = (pts: boolean[]) => {
      const out: [number, number][] = [];
      pts.forEach((on, i) => {
        if (on && (i === 0 || !pts[i - 1])) out.push([i, i]);
        if (on) out[out.length - 1][1] = i;
      });
      return out;
    };
    const edges: Record<Side, boolean[]> = {
      up: range(L, R).map((x) => onLine(x, T)),
      down: range(L, R).map((x) => onLine(x, B - 1)),
      left: range(T, B).map((y) => onLine(L, y)),
      right: range(T, B).map((y) => onLine(R - 1, y)),
    };
    const mid: Record<Side, number> = {
      up: (R - L) / 2,
      down: (R - L) / 2,
      left: (B - T) / 2,
      right: (B - T) / 2,
    };
    const list: { side: Side; weight?: Weight; runs: [number, number][] }[] = [];
    for (const side of SIDES) {
      const rs = runs(edges[side]);
      const want = arms[side];
      list.push({ side, weight: want, runs: rs });
      const n = want === 'double' ? 2 : want ? 1 : 0;
      if (rs.length !== n) {
        report(
          `${where}: ${rs.length} line(s) reach the ${side} edge, want ${n} (${want ?? 'none'})`
        );
        continue;
      }
      if (n === 0) continue;
      // Near the middle of the edge, a double line on both sides of it.
      const centre = (rs[0][0] + rs[rs.length - 1][1] + 1) / 2;
      if (Math.abs(centre - mid[side]) > 1.5)
        report(`${where}: the ${side} arm is off the middle (${centre} of ${mid[side] * 2})`);
      const thickness = rs[0][1] - rs[0][0] + 1;
      if (want === 'double') {
        // The two lines' spacing, centre to centre.
        const spacing = (rs[1][0] + rs[1][1] - rs[0][0] - rs[0][1]) / 2;
        doubles.push({ where: `${where} ${side}`, spacing });
      }
      if (want === 'light') light.push(thickness);
      if (want === 'heavy') heavy.push({ where: `${where} ${side}`, width: thickness });
    }
    armRuns.set(`${w.x},${w.y}`, list);
  }
  // Heavy lines are thicker than every light line.
  const maxLight = Math.max(0, ...light);
  for (const h of heavy)
    if (h.width <= maxLight)
      report(`${h.where}: heavy line ${h.width}px, no thicker than light (${maxLight}px)`);

  // Double lines are the same distance apart everywhere, across and down, so
  // they meet at corners and crossings.
  for (const d of doubles)
    if (d.spacing !== doubles[0].spacing)
      report(
        `${d.where}: double lines ${d.spacing}px apart, ${doubles[0].where} ${doubles[0].spacing}px`
      );

  // Joints: where two neighbours both have arms toward each other, their lines
  // cross the shared edge on exactly the same pixels.
  // Only lines of the same weight can meet exactly.
  const armOf = (x: number, y: number, side: Side) =>
    armRuns.get(`${x},${y}`)?.find((r) => r.side === side && r.runs.length > 0);
  const differ = (
    a: ReturnType<typeof armOf>,
    b: ReturnType<typeof armOf>
  ): a is NonNullable<typeof a> =>
    !!a && !!b && a.weight === b.weight && JSON.stringify(a.runs) !== JSON.stringify(b.runs);
  const byCell = new Map(wants.map((o) => [`${o.x},${o.y}`, o]));
  for (const w of wants) {
    const right = armOf(w.x, w.y, 'right');
    const next = byCell.get(`${w.x + w.span},${w.y}`);
    const left = next && armOf(next.x, next.y, 'left');
    if (differ(right, left))
      report(
        `cells (${w.x}, ${w.y}) and (${next!.x}, ${next!.y}): lines meet at rows ${JSON.stringify(right.runs)} and ${JSON.stringify(left!.runs)}`
      );
    const down = armOf(w.x, w.y, 'down');
    const below = byCell.get(`${w.x},${w.y + 1}`);
    const up = below && below.span === w.span ? armOf(below.x, below.y, 'up') : undefined;
    if (differ(down, up))
      report(
        `cells (${w.x}, ${w.y}) and (${below!.x}, ${below!.y}): lines meet at columns ${JSON.stringify(down.runs)} and ${JSON.stringify(up!.runs)}`
      );
  }

  function shadeColour(name: string, w: Want): string | undefined {
    const share = { 'LIGHT SHADE': 0.25, 'MEDIUM SHADE': 0.5, 'DARK SHADE': 0.75 }[name];
    return share === undefined ? undefined : blend(w.fg, w.bg, share);
  }

  // Full block, shades and halves: the covered part is the foreground (or the
  // shade), the rest the background.
  function checkBlock(
    name: string,
    w: Want,
    L: number,
    R: number,
    T: number,
    B: number,
    where: string
  ) {
    const shade = shadeColour(name, w);
    let cover: ((fx: number, fy: number) => boolean) | undefined;
    if (name === 'FULL BLOCK' || shade) cover = () => true;
    else if (name === 'UPPER HALF BLOCK') cover = (_, fy) => fy < 0.5;
    else if (name === 'LOWER HALF BLOCK') cover = (_, fy) => fy >= 0.5;
    else if (name === 'LEFT HALF BLOCK') cover = (fx) => fx < 0.5;
    else if (name === 'RIGHT HALF BLOCK') cover = (fx) => fx >= 0.5;
    if (!cover) return;
    const want = shade ?? w.fg;
    let bad = 0;
    for (let y = T; y < B; y++)
      for (let x = L; x < R; x++) {
        const fx = (x + 0.5 - L) / (R - L);
        const fy = (y + 0.5 - T) / (B - T);
        const inside = cover(fx, fy);
        // A pixel on the half-way line may go either way when the cell is odd.
        const edge = Math.abs(fx - 0.5) * (R - L) < 1 || Math.abs(fy - 0.5) * (B - T) < 1;
        if ((raster.at(x, y) === want) !== inside && !(edge && !shade && name !== 'FULL BLOCK'))
          bad++;
      }
    if (bad) report(`${where}: ${bad} pixels of the block wrong (want ${want})`);
  }

  return problems;
}

function range(a: number, b: number): number[] {
  return Array.from({ length: b - a }, (_, i) => a + i);
}
