// Text measured in terminal columns, not UTF-16 units: CJK characters take
// two columns, combining marks none. Each character counts as `put` writes
// it (core/cells.ts `charWidth`, unicode-width's rule), so a box as wide as
// its text holds every character the renderer draws. Wrapping is the kit's
// (core/kit.ts `wrap`), so the layout and the drawing break lines alike.

import { charWidth } from '../../core/cells';

/** Columns `s` occupies in a terminal. */
export function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += charWidth(ch) ?? 0;
  return w;
}
