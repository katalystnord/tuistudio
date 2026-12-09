// Writing names and literals the way the Rust generators do, so the output
// is the same byte for byte: Rust's `{:?}` for strings and f64, Go string
// literals, and the identifier rules (`snake`, `pascal`) with Rust's notion
// of letters and digits.

const ALNUM = /^[\p{Alphabetic}\p{Nd}\p{Nl}\p{No}]$/u;
const UPPER = /^\p{Uppercase}$/u;
const LOWER = /^\p{Lowercase}$/u;
const CONTROL = /^\p{Cc}$/u;
const GRAPHEME_EXTEND = /^\p{Grapheme_Extend}$/u;
// What Rust's `char::escape_debug` escapes as `\u{..}`: everything that is not
// printable (these categories, the space excepted).
const UNPRINTABLE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]$/u;

/** Rust's `char::is_alphanumeric`. */
export const isAlphanumeric = (ch: string) => ALNUM.test(ch);
/** Rust's `char::is_uppercase`. */
export const isUppercase = (ch: string) => UPPER.test(ch);
/** Rust's `char::is_lowercase`. */
export const isLowercase = (ch: string) => LOWER.test(ch);
/** Rust's `char::is_ascii_digit`. */
export const isAsciiDigit = (ch: string) => ch >= '0' && ch <= '9' && ch.length === 1;

/** A string as Rust's `{:?}` writes it, quotes included. */
export function rustString(s: string): string {
  let out = '"';
  for (const ch of s) {
    switch (ch) {
      case '\0':
        out += '\\0';
        continue;
      case '\t':
        out += '\\t';
        continue;
      case '\r':
        out += '\\r';
        continue;
      case '\n':
        out += '\\n';
        continue;
      case '\\':
        out += '\\\\';
        continue;
      case '"':
        out += '\\"';
        continue;
    }
    if (ch !== ' ' && (UNPRINTABLE.test(ch) || GRAPHEME_EXTEND.test(ch))) {
      out += `\\u{${ch.codePointAt(0)!.toString(16)}}`;
    } else {
      out += ch;
    }
  }
  return out + '"';
}

/** An f64 as Rust's `{:?}` writes it: `70.0`, `0.5`, `1e16`, `2.5e-7`. */
export function rustF64(n: number): string {
  if (Number.isNaN(n)) return 'NaN';
  if (!Number.isFinite(n)) return n > 0 ? 'inf' : '-inf';
  if (n === 0) return Object.is(n, -0) ? '-0.0' : '0.0';
  const abs = Math.abs(n);
  if (abs >= 1e16 || abs < 1e-4) return n.toExponential().replace('e+', 'e');
  const s = String(n);
  return s.includes('.') ? s : `${s}.0`;
}

/** A byte as two lower-case hex digits. */
export const hex2 = (v: number) => v.toString(16).padStart(2, '0');

/** "#rrggbb" as numbers. */
export function rgbOf(c: string): [number, number, number] {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}

/** A Go string literal. */
export function goString(s: string): string {
  let out = '"';
  for (const ch of s) {
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (CONTROL.test(ch)) out += `\\u${ch.codePointAt(0)!.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return out + '"';
}

/** "dashboard", "my-screen" or "my screen" as `Dashboard`, `MyScreen`. */
export function pascal(name: string): string {
  let out = '';
  let up = true;
  for (const ch of name) {
    if (isAlphanumeric(ch)) {
      out += up ? ch.toUpperCase() : ch;
      up = false;
    } else {
      up = true;
    }
  }
  if (out === '' || isAsciiDigit(out[0])) out = 'D' + out;
  return out;
}

/** `base`, or `base`, `sep` and a number when it is taken (then taken). */
export function uniqueWith(names: Set<string>, base: string, sep: string): string {
  let name = base;
  let k = 2;
  while (names.has(name)) {
    name = `${base}${sep}${k}`;
    k += 1;
  }
  names.add(name);
  return name;
}

/** Every `from` in `s` replaced (`String.replaceAll`, which ES2020 lacks). */
export function replaceAll(s: string, from: string, to: string): string {
  return s.split(from).join(to);
}

/**
 * Text from the design (a component or handler name, the file name) for a
 * generated comment or docstring. It stays on one line and cannot end the
 * comment early in any target language: control and line separator
 * characters become spaces, a block comment's end becomes `* /`, three
 * double quotes become `"" "` (a Python docstring), and a backslash is
 * doubled (a Python docstring reads `\N` as an escape). Text that would
 * still end in a backslash gets a full stop after it: in C a backslash at
 * the end of a line comment joins the next line of code to the comment.
 */
export function commentText(s: string): string {
  let t = s.replace(/[\p{Cc}\u2028\u2029]/gu, ' ');
  t = replaceAll(replaceAll(t, '*/', '* /'), '\\', '\\\\');
  // One pass leaves three in a row where two runs meet (six quotes).
  while (t.includes('"""')) t = replaceAll(t, '"""', '"" "');
  return t.endsWith('\\') ? `${t}.` : t;
}
