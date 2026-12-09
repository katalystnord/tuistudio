// A design as runs of finished cells, component by component (cells.rs in
// tuistudio-rs crates/gen): for targets that place styled strings and so
// replace whole cells instead of drawing a style over what is there.
//
// Each run carries the cells' full style as it is once the component is
// drawn, so drawing the runs in order gives exactly the core's screen.

import {
  Buffer,
  Exec,
  Modifier,
  contains,
  symbolWidth,
  type Color,
  type Drawn,
  type Op,
} from '../core';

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
/** Text, its look, and how many cells it takes. */
export type Seg = [string, Look, number];

/** A run of cells on one row, starting at (x, y). */
export interface Run {
  x: number;
  y: number;
  segs: Seg[];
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

/** A row's stretch of cells that steps set: the column of each character in it. */
export interface Stretch {
  y: number;
  xs: number[];
}

/**
 * `ops` run on a `width` x `height` canvas of unset cells: the canvas, and the
 * stretches of cells they set, row by row. A cell the steps set keeps only
 * what they set (colours they leave alone stay undefined).
 */
export function marked(ops: Op[], width: number, height: number): [Buffer, Stretch[]] {
  const marks = Buffer.empty({ x: 0, y: 0, width, height });
  for (const c of marks.content) c.setSymbol(UNSET);
  for (const op of ops) new Exec(marks).run(op);
  const out: Stretch[] = [];
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      if (marks.get(x, y).symbol === UNSET) {
        x += 1;
        continue;
      }
      const xs: number[] = [];
      while (x < width && marks.get(x, y).symbol !== UNSET) {
        xs.push(x);
        x += symbolWidth(marks.get(x, y).symbol);
      }
      out.push({ y, xs });
    }
  }
  return [marks, out];
}

/**
 * Each drawn component's runs, in drawing order, on a `width` x `height`
 * canvas. A component that sets no cell on the canvas has no runs.
 */
export function runs(drawn: Drawn[], width: number, height: number): Run[][] {
  const screen = Buffer.empty({ x: 0, y: 0, width, height });
  return drawn.map((d) => {
    // Which cells this component sets: its steps run on a marked canvas.
    const [, stretches] = marked(d.ops, width, height);
    for (const op of d.ops) new Exec(screen).run(op);
    return stretches.map(({ y, xs }) => {
      const run: Run = { x: xs[0], y, segs: [] };
      for (const x of xs) {
        const cell = screen.get(x, y);
        const sym = cell.symbol;
        const w = symbolWidth(sym);
        const l = look(cell.fg, cell.bg, cell.modifier);
        const last = run.segs[run.segs.length - 1];
        if (last && sameLook(last[1], l)) {
          last[0] += sym;
          last[2] += w;
        } else run.segs.push([sym, l, w]);
      }
      return run;
    });
  });
}
