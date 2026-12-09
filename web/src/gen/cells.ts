// A design as runs of finished cells, component by component (cells.rs in
// tuistudio-rs crates/gen): for targets that place styled strings and so
// replace whole cells instead of drawing a style over what is there.
//
// Each run carries the cells' full style as it is once the component is
// drawn, so drawing the runs in order gives exactly the core's screen.

import { Buffer, Exec, Modifier, contains, kit, type Color, type Drawn } from '../core';

/** A cell's look: colours ("#rrggbb", undefined for the terminal's own) and attributes. */
export interface Look {
  fg?: string;
  bg?: string;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  reverse: boolean;
  strikethrough: boolean;
}

export const plainLook = (): Look => ({
  fg: undefined,
  bg: undefined,
  bold: false,
  dim: false,
  italic: false,
  underline: false,
  reverse: false,
  strikethrough: false,
});

const FLAGS = ['bold', 'dim', 'italic', 'underline', 'reverse', 'strikethrough'] as const;

export function sameLook(a: Look, b: Look): boolean {
  return a.fg === b.fg && a.bg === b.bg && FLAGS.every((f) => a[f] === b[f]);
}

/** Rust's derived `Ord` on `Look`: fg, bg (none first), then each flag (off first). */
export function compareLook(a: Look, b: Look): number {
  const color = (x: string | undefined, y: string | undefined) =>
    x === y ? 0 : x === undefined ? -1 : y === undefined ? 1 : x < y ? -1 : 1;
  const c = color(a.fg, b.fg) || color(a.bg, b.bg);
  if (c !== 0) return c;
  for (const f of FLAGS) if (a[f] !== b[f]) return a[f] ? 1 : -1;
  return 0;
}

/** A key for maps keyed by look. */
export const lookKey = (l: Look) =>
  `${l.fg ?? '-'}/${l.bg ?? '-'}/${FLAGS.map((f) => (l[f] ? 1 : 0)).join('')}`;

/** Text in one look. */
export type Seg = [string, Look];

/** A run of cells on one row, starting at (x, y). */
export interface Run {
  x: number;
  y: number;
  segs: Seg[];
}

export function runWidth(r: Run): number {
  return r.segs.reduce((n, [t]) => n + kit.width(t), 0);
}

function look(fg: Color, bg: Color, m: number): Look {
  return {
    fg,
    bg,
    bold: contains(m, Modifier.BOLD),
    dim: contains(m, Modifier.DIM),
    italic: contains(m, Modifier.ITALIC),
    underline: contains(m, Modifier.UNDERLINED),
    reverse: contains(m, Modifier.REVERSED),
    strikethrough: contains(m, Modifier.CROSSED_OUT),
  };
}

const UNSET = '\u{E000}';

/**
 * Each drawn component's runs, in drawing order, on a `width` x `height`
 * canvas. A component that sets no cell on the canvas has no runs.
 */
export function runs(drawn: Drawn[], width: number, height: number): Run[][] {
  const area = { x: 0, y: 0, width, height };
  const screen = Buffer.empty(area);
  const out: Run[][] = [];
  for (const d of drawn) {
    // Which cells this component sets: its steps run on a marked canvas.
    const marks = Buffer.empty(area);
    for (const c of marks.content) c.setSymbol(UNSET);
    for (const op of d.ops) {
      new Exec(marks).run(op);
      new Exec(screen).run(op);
    }
    const rs: Run[] = [];
    for (let y = 0; y < height; y++) {
      let x = 0;
      while (x < width) {
        if (marks.get(x, y).symbol === UNSET) {
          x += 1;
          continue;
        }
        const run: Run = { x, y, segs: [] };
        while (x < width && marks.get(x, y).symbol !== UNSET) {
          const cell = screen.get(x, y);
          const sym = cell.symbol;
          const w = Math.max(kit.width(sym), 1);
          const l = look(cell.fg, cell.bg, cell.modifier);
          const last = run.segs[run.segs.length - 1];
          if (last && sameLook(last[1], l)) last[0] += sym;
          else run.segs.push([sym, l]);
          x += w;
        }
        rs.push(run);
      }
    }
    out.push(rs);
  }
  return out;
}
