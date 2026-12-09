// ANSI text shown as HTML: the export panel's preview and the HTML export.

/** A generic 16-colour palette, for ANSI text not tied to a theme. */
const DEFAULT_16: readonly string[] = [
  '#1c1c1c',
  '#cc3333',
  '#33cc33',
  '#cccc33',
  '#3333cc',
  '#cc33cc',
  '#33cccc',
  '#cccccc',
  '#666666',
  '#ff5555',
  '#55ff55',
  '#ffff55',
  '#5555ff',
  '#ff55ff',
  '#55ffff',
  '#ffffff',
];

/**
 * Convert ANSI escape sequences to HTML spans for browser rendering. `ansi16`
 * is the palette the 16 colours (and 256-colour indices 0 to 15) are shown in.
 */
export function ansiToHtml(text: string, ansi16: readonly string[] = DEFAULT_16): string {
  let result = '';
  let pos = 0;
  let fg: string | null = null;
  let bg: string | null = null;
  let bold = false;
  let dim = false;
  let italic = false;
  let underline = false;
  let strikethrough = false;
  let inverse = false;
  let spanOpen = false;

  const closeSpan = () => {
    if (spanOpen) {
      result += '</span>';
      spanOpen = false;
    }
  };

  const openSpan = () => {
    const styles: string[] = [];
    const actualFg = inverse ? bg || '#1c1c1c' : fg;
    const actualBg = inverse ? fg || '#cccccc' : bg;
    if (actualFg) styles.push(`color:${actualFg}`);
    if (actualBg) styles.push(`background-color:${actualBg}`);
    if (bold) styles.push('font-weight:bold');
    if (dim) styles.push('opacity:0.6');
    if (italic) styles.push('font-style:italic');
    const deco: string[] = [];
    if (underline) deco.push('underline');
    if (strikethrough) deco.push('line-through');
    if (deco.length) styles.push(`text-decoration:${deco.join(' ')}`);
    if (styles.length) {
      result += `<span style="${styles.join(';')}">`;
      spanOpen = true;
    }
  };

  while (pos < text.length) {
    if (text[pos] === '\x1b' && text[pos + 1] === '[') {
      let end = pos + 2;
      while (end < text.length && !/[A-Za-z]/.test(text[end])) end++;
      if (text[end] === 'm') {
        const seqStr = text.slice(pos + 2, end);
        const codes = seqStr === '' ? [0] : seqStr.split(';').map(Number);
        closeSpan();
        let i = 0;
        while (i < codes.length) {
          const code = codes[i];
          if (code === 0) {
            fg = null;
            bg = null;
            bold = false;
            dim = false;
            italic = false;
            underline = false;
            strikethrough = false;
            inverse = false;
          } else if (code === 1) bold = true;
          else if (code === 2) dim = true;
          else if (code === 3) italic = true;
          else if (code === 4) underline = true;
          else if (code === 7) inverse = true;
          else if (code === 9) strikethrough = true;
          else if (code === 22) {
            bold = false;
            dim = false;
          } else if (code === 23) italic = false;
          else if (code === 24) underline = false;
          else if (code === 27) inverse = false;
          else if (code === 29) strikethrough = false;
          else if (code >= 30 && code <= 37) fg = ansi16[code - 30];
          else if (code === 39) fg = null;
          else if (code >= 40 && code <= 47) bg = ansi16[code - 40];
          else if (code === 49) bg = null;
          else if (code >= 90 && code <= 97) fg = ansi16[code - 90 + 8];
          else if (code >= 100 && code <= 107) bg = ansi16[code - 100 + 8];
          else if (code === 38 && codes[i + 1] === 5) {
            fg = ansi256ToHex(codes[i + 2], ansi16);
            i += 2;
          } else if (code === 48 && codes[i + 1] === 5) {
            bg = ansi256ToHex(codes[i + 2], ansi16);
            i += 2;
          } else if (code === 38 && codes[i + 1] === 2) {
            fg = `rgb(${codes[i + 2]},${codes[i + 3]},${codes[i + 4]})`;
            i += 4;
          } else if (code === 48 && codes[i + 1] === 2) {
            bg = `rgb(${codes[i + 2]},${codes[i + 3]},${codes[i + 4]})`;
            i += 4;
          }
          i++;
        }
        openSpan();
      }
      pos = end + 1;
    } else {
      const ch = text[pos];
      if (ch === '&') result += '&amp;';
      else if (ch === '<') result += '&lt;';
      else if (ch === '>') result += '&gt;';
      else result += ch;
      pos++;
    }
  }
  closeSpan();
  return result;
}

function ansi256ToHex(n: number, ansi16: readonly string[]): string {
  if (n < 16) return ansi16[n] || '#ffffff';
  if (n >= 232) {
    const v = 8 + (n - 232) * 10;
    return `rgb(${v},${v},${v})`;
  }
  const idx = n - 16;
  const r = Math.floor(idx / 36);
  const g = Math.floor((idx % 36) / 6);
  const b = idx % 6;
  const c = (x: number) => (x === 0 ? 0 : 55 + x * 40);
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}
