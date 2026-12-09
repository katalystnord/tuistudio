// Text measured in terminal columns, not UTF-16 units: CJK characters take
// two columns, combining marks none. `string-width` follows Unicode's East
// Asian Width and emoji data, as terminals (and Rust's unicode-width) do.

import stringWidth from 'string-width';

/** Columns `s` occupies in a terminal. */
export function textWidth(s: string): number {
  return stringWidth(s);
}

/** The longest start of `s` that fits in `columns` columns. */
export function takeWidth(s: string, columns: number): string {
  let out = '';
  let used = 0;
  for (const ch of s) {
    const w = stringWidth(ch);
    if (used + w > columns) break;
    used += w;
    out += ch;
  }
  return out;
}

/**
 * `text` wrapped at spaces into lines of at most `columns` columns; a word
 * longer than a line is broken. Each `\n` starts a new paragraph.
 */
export function wrap(text: string, columns: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    let used = 0;
    for (const word of para.split(' ')) {
      const ww = textWidth(word);
      const need = line === '' ? ww : used + 1 + ww;
      if (need <= columns) {
        line = line === '' ? word : `${line} ${word}`;
        used = need;
        continue;
      }
      if (line !== '') out.push(line);
      let rest = word;
      while (textWidth(rest) > columns) {
        let head = takeWidth(rest, Math.max(columns, 1));
        // A character wider than the line still has to go somewhere.
        if (head === '') head = Array.from(rest)[0];
        rest = rest.slice(head.length);
        out.push(head);
      }
      used = textWidth(rest);
      line = rest;
    }
    out.push(line);
  }
  return out;
}
