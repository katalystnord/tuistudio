// What a target cannot draw as the core does, by component (gaps.rs in
// tuistudio-rs crates/gen): the one list the generated files and the editor
// show. The three targets ported so far (Ratatui, Bubble Tea, tview) draw
// everything; Blessed and notcurses are listed for when they are ported.

import { Theme, drawList, themeName, type Design, type RenderOptions } from '../core';
import { runs } from './cells';
import { rgbOf } from './text';

/** One component's losses on one target. */
export interface Gap {
  /** The component's name in the design. */
  component: string;
  /** What is lost, e.g. "italic" or "exact colours". */
  lost: string[];
}

/** `name (what, what)`, as the Rust CLI prints a gap. */
export const gapText = (g: Gap) => `${g.component} (${g.lost.join(', ')})`;

/**
 * The components `target` draws differently from the core, in drawing
 * order, each with what it loses; empty for an exact target or an unknown one.
 */
export function gaps(target: string, design: Design, opts: RenderOptions): Gap[] {
  const [, drawn] = drawList(design, opts);
  const all = runs(drawn, opts.width, opts.height);
  const theme = Theme.named(themeName(design));
  const out: Gap[] = [];
  drawn.forEach((d, i) => {
    const lost: string[] = [];
    const add = (what: string) => {
      if (!lost.includes(what)) lost.push(what);
    };
    for (const r of all[i]) {
      for (const [text, look] of r.segs) {
        const shows = text.trim() !== '';
        switch (target) {
          case 'blessed': {
            for (const [on, what] of [
              [look.italic, 'italic'],
              [look.dim, 'dim'],
              [look.strikethrough, 'strikethrough'],
            ] as const) {
              if (on && shows) add(what);
            }
            const offPalette = (c: string | undefined) =>
              c !== undefined && theme.ansiIndex(c) === undefined && !inXterm256(...rgbOf(c));
            if (offPalette(look.bg) || (shows && offPalette(look.fg))) add('exact colours');
            break;
          }
          case 'notcurses':
            if (look.dim && shows) add('dim');
            if (look.reverse && (look.fg === undefined || look.bg === undefined)) {
              add('reverse, unless the terminal reports its colours');
            }
            break;
        }
      }
    }
    if (lost.length > 0) out.push({ component: d.name, lost });
  });
  return out;
}

/** Whether the colour is exactly one of xterm's 256 (cube or grey ramp). */
function inXterm256(r: number, g: number, b: number): boolean {
  const CUBE = [0, 95, 135, 175, 215, 255];
  const cube = [r, g, b].every((v) => CUBE.includes(v));
  const grey = r === g && g === b && r >= 8 && (r - 8) % 10 === 0 && r <= 238;
  return cube || grey;
}
