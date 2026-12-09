// How the Rust rewrite (tuistudio-rs) writes values in messages, so the
// command line and the MCP server print the same text as its `tuistudio`
// and `tuistudio-mcp`: a string as Rust's `{:?}` quotes it, and a float as
// serde shows it in an error.

/** Characters Rust's `{:?}` writes as `\u{..}`: controls, format, private use, unassigned, separators other than space, and combining marks. */
const ESCAPED = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Grapheme_Extend}]|(?! )\p{Zs}/u;

/** A string as Rust's `{:?}` writes it: `"a \"b\"\n"`. */
export function debugStr(s: string): string {
  let out = '"';
  for (const ch of s) {
    switch (ch) {
      case '\t':
        out += '\\t';
        break;
      case '\r':
        out += '\\r';
        break;
      case '\n':
        out += '\\n';
        break;
      case '\\':
        out += '\\\\';
        break;
      case '"':
        out += '\\"';
        break;
      case '\0':
        out += '\\0';
        break;
      default:
        out += ESCAPED.test(ch) ? `\\u{${ch.codePointAt(0)!.toString(16)}}` : ch;
    }
  }
  return out + '"';
}

/**
 * A float as serde_json names it in "invalid type: floating point `1.0`":
 * the shortest digits that read back the same, plain from 1e-5 to below 1e16
 * (always with a decimal point), otherwise as `1.5e+16` or `1e-7`.
 */
export function floatForError(n: number): string {
  if (!Number.isFinite(n)) return Number.isNaN(n) ? 'NaN' : n > 0 ? 'inf' : '-inf';
  if (n === 0) return Object.is(n, -0) ? '-0.0' : '0.0';
  const exp = n.toExponential();
  const e = Number(exp.slice(exp.indexOf('e') + 1));
  if (e < -5 || e > 15) return exp;
  const plain = n.toFixed(Math.max(0, -e + (exp.split('e')[0].replace(/[-.]/g, '').length - 1)));
  return plain.includes('.') ? plain : `${plain}.0`;
}
