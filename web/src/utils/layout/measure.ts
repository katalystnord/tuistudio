// Text measured in terminal columns, not UTF-16 units: CJK characters take
// two columns, combining marks none. `string-width` follows Unicode's East
// Asian Width and emoji data, as terminals (and Rust's unicode-width) do.
// Wrapping is the kit's (core/kit.ts `wrap`), so the layout and the drawing
// break lines alike.

import stringWidth from 'string-width';

/** Columns `s` occupies in a terminal. */
export function textWidth(s: string): number {
  return stringWidth(s);
}
