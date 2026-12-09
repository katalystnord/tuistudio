// JSON read the way the Rust rewrite reads it (serde_json), so a mistake in a
// design or in edit operations gets the same message, at the same line and
// column, from this command line as from tuistudio-rs.
//
// `parse` builds a tree of values with their byte offsets. On a syntax error
// it keeps what it read so far (containers left open are marked `done:
// false`): serde_json reads and checks types as it goes, so a wrong type
// before the syntax error is reported instead of it. The `Expect` helpers
// below give serde's type messages; the callers (the `.tui` loader in
// `load.ts`, the edit operations in `edit.ts`) walk the tree in document
// order and stop at the first open container.

/** A JSON value with where it is in the text (byte offsets, `s` inclusive, `e` exclusive). */
export type JNode =
  | { t: 'null'; s: number; e: number }
  | { t: 'bool'; v: boolean; s: number; e: number }
  | { t: 'num'; kind: 'u64' | 'i64' | 'f64'; v: number; raw: string; s: number; e: number }
  | { t: 'str'; v: string; s: number; e: number }
  | { t: 'arr'; items: JNode[]; s: number; e: number; done: boolean }
  | { t: 'obj'; entries: Entry[]; s: number; e: number; done: boolean };

export interface Entry {
  key: string;
  /** Byte offset just after the key's closing quote. */
  keyEnd: number;
  value: JNode;
}

/** An error with serde_json's message; `at` is the byte index its position is taken from (none for values not read from text). */
export class JsonError extends Error {
  at: number | null;
  constructor(message: string, at: number | null) {
    super(message);
    this.at = at;
  }
}

/** The text serde_json gives: the message, then ` at line L column C` when it has a place. */
export function describe(err: JsonError, bytes: Uint8Array | null): string {
  if (err.at === null || bytes === null) return err.message;
  const { line, column } = position(bytes, err.at);
  return `${err.message} at line ${line} column ${column}`;
}

/** serde_json's `position_of_index`: lines from 1, columns in bytes from the line start. */
export function position(bytes: Uint8Array, i: number): { line: number; column: number } {
  let line = 1;
  let start = 0;
  for (let k = 0; k < i && k < bytes.length; k++) {
    if (bytes[k] === 0x0a) {
      line++;
      start = k + 1;
    }
  }
  return { line, column: i - start };
}

const MESSAGES = {
  eofList: 'EOF while parsing a list',
  eofObject: 'EOF while parsing an object',
  eofString: 'EOF while parsing a string',
  eofValue: 'EOF while parsing a value',
  colon: 'expected `:`',
  listCommaOrEnd: 'expected `,` or `]`',
  objectCommaOrEnd: 'expected `,` or `}`',
  ident: 'expected ident',
  value: 'expected value',
  escape: 'invalid escape',
  number: 'invalid number',
  range: 'number out of range',
  codePoint: 'invalid unicode code point',
  control: 'control character (\\u0000-\\u001F) found while parsing a string',
  key: 'key must be a string',
  loneSurrogate: 'lone leading surrogate in hex escape',
  trailingComma: 'trailing comma',
  trailing: 'trailing characters',
  hexEnd: 'unexpected end of hex escape',
  recursion: 'recursion limit exceeded',
} as const;

const isWs = (b: number) => b === 0x20 || b === 0x0a || b === 0x09 || b === 0x0d;
const isDigit = (b: number | undefined) => b !== undefined && b >= 0x30 && b <= 0x39;

/** The byte index after the whitespace from `i`. */
export function skipWs(bytes: Uint8Array, i: number): number {
  while (i < bytes.length && isWs(bytes[i])) i++;
  return i;
}

export interface Parsed {
  /** What was read; partial when there is an error. */
  root?: JNode;
  error?: JsonError;
}

/** Parse `text` as serde_json's `from_str` does (one value, whitespace around it). */
export function parse(text: string | Uint8Array): Parsed & { bytes: Uint8Array } {
  const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
  const p = new Parser(bytes);
  const out: Parsed & { bytes: Uint8Array } = { bytes };
  try {
    out.root = p.value((n) => (out.root = n));
    p.i = skipWs(bytes, p.i);
    if (p.i < bytes.length) throw p.peekError(MESSAGES.trailing);
  } catch (e) {
    if (!(e instanceof JsonError)) throw e;
    out.error = e;
  }
  return out;
}

const decoder = new TextDecoder();

class Parser {
  bytes: Uint8Array;
  i = 0;
  depth = 128;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  error(message: string) {
    return new JsonError(message, this.i);
  }

  peekError(message: string) {
    return new JsonError(message, Math.min(this.bytes.length, this.i + 1));
  }

  /** A value; `attach` receives a container as soon as it opens, so a partial tree survives an error. */
  value(attach: (n: JNode) => void): JNode {
    this.i = skipWs(this.bytes, this.i);
    const s = this.i;
    const b = this.bytes[this.i];
    if (b === undefined) throw this.peekError(MESSAGES.eofValue);
    switch (b) {
      case 0x6e: // n
        this.i++;
        this.ident('ull');
        return { t: 'null', s, e: this.i };
      case 0x74: // t
        this.i++;
        this.ident('rue');
        return { t: 'bool', v: true, s, e: this.i };
      case 0x66: // f
        this.i++;
        this.ident('alse');
        return { t: 'bool', v: false, s, e: this.i };
      case 0x22: // "
        this.i++;
        return { t: 'str', v: this.string(), s, e: this.i };
      case 0x5b: {
        // [
        if (--this.depth === 0) throw this.peekError(MESSAGES.recursion);
        this.i++;
        const n: JNode = { t: 'arr', items: [], s, e: s, done: false };
        attach(n);
        let first = true;
        for (;;) {
          this.i = skipWs(this.bytes, this.i);
          let c = this.bytes[this.i];
          if (c === 0x5d) break;
          if (c === 0x2c && !first) {
            this.i++;
            this.i = skipWs(this.bytes, this.i);
            c = this.bytes[this.i];
          } else if (c === undefined) {
            throw this.peekError(MESSAGES.eofList);
          } else if (first) {
            first = false;
          } else {
            throw this.peekError(MESSAGES.listCommaOrEnd);
          }
          if (c === 0x5d) throw this.peekError(MESSAGES.trailingComma);
          if (c === undefined) throw this.peekError(MESSAGES.eofValue);
          const at = n.items.length;
          n.items[at] = this.value((child) => (n.items[at] = child));
        }
        this.i++;
        this.depth++;
        n.e = this.i;
        n.done = true;
        return n;
      }
      case 0x7b: {
        // {
        if (--this.depth === 0) throw this.peekError(MESSAGES.recursion);
        this.i++;
        const n: JNode = { t: 'obj', entries: [], s, e: s, done: false };
        attach(n);
        let first = true;
        for (;;) {
          this.i = skipWs(this.bytes, this.i);
          let c = this.bytes[this.i];
          if (c === 0x7d) break;
          if (c === 0x2c && !first) {
            this.i++;
            this.i = skipWs(this.bytes, this.i);
            c = this.bytes[this.i];
          } else if (c === undefined) {
            throw this.peekError(MESSAGES.eofObject);
          } else if (first) {
            first = false;
          } else {
            throw this.peekError(MESSAGES.objectCommaOrEnd);
          }
          if (c === 0x7d) throw this.peekError(MESSAGES.trailingComma);
          if (c === undefined) throw this.peekError(MESSAGES.eofValue);
          if (c !== 0x22) throw this.peekError(MESSAGES.key);
          this.i++;
          const key = this.string();
          const keyEnd = this.i;
          this.i = skipWs(this.bytes, this.i);
          if (this.bytes[this.i] === undefined) throw this.peekError(MESSAGES.eofObject);
          if (this.bytes[this.i] !== 0x3a) throw this.peekError(MESSAGES.colon);
          this.i++;
          const at = n.entries.length;
          const value = this.value((child) => (n.entries[at] = { key, keyEnd, value: child }));
          n.entries[at] = { key, keyEnd, value };
        }
        this.i++;
        this.depth++;
        n.e = this.i;
        n.done = true;
        return n;
      }
      case 0x2d: // -
        this.i++;
        return this.number(s, false);
      default:
        if (isDigit(b)) return this.number(s, true);
        throw this.peekError(MESSAGES.value);
    }
  }

  ident(rest: string) {
    for (const ch of rest) {
      const b = this.bytes[this.i];
      if (b === undefined) throw this.error(MESSAGES.eofValue);
      this.i++;
      if (b !== ch.charCodeAt(0)) throw this.error(MESSAGES.ident);
    }
  }

  number(s: number, positive: boolean): JNode {
    const bytes = this.bytes;
    const first = bytes[this.i];
    if (first === undefined) throw this.error(MESSAGES.number);
    this.i++;
    if (first === 0x30) {
      if (isDigit(bytes[this.i])) throw this.peekError(MESSAGES.number);
    } else if (isDigit(first)) {
      while (isDigit(bytes[this.i])) this.i++;
    } else {
      throw this.error(MESSAGES.number);
    }
    let float = false;
    if (bytes[this.i] === 0x2e) {
      float = true;
      this.i++;
      if (!isDigit(bytes[this.i])) {
        throw this.peekError(bytes[this.i] === undefined ? MESSAGES.eofValue : MESSAGES.number);
      }
      while (isDigit(bytes[this.i])) this.i++;
    }
    if (bytes[this.i] === 0x65 || bytes[this.i] === 0x45) {
      float = true;
      this.i++;
      if (bytes[this.i] === 0x2b || bytes[this.i] === 0x2d) this.i++;
      const c = bytes[this.i];
      if (c === undefined) throw this.error(MESSAGES.eofValue);
      this.i++;
      if (!isDigit(c)) throw this.error(MESSAGES.number);
      while (isDigit(bytes[this.i])) this.i++;
    }
    const raw = decoder.decode(bytes.subarray(s, this.i));
    const v = Number(raw);
    if (float || !Number.isSafeInteger(v)) {
      // Integers beyond u64 (or i64) become floats in serde_json.
      const big = float ? null : BigInt(raw);
      if (
        big !== null &&
        (positive ? big <= 18446744073709551615n : big >= -9223372036854775808n)
      ) {
        return { t: 'num', kind: positive ? 'u64' : 'i64', v, raw, s, e: this.i };
      }
      if (!Number.isFinite(v)) throw this.error(MESSAGES.range);
      return { t: 'num', kind: 'f64', v: v === 0 && !positive ? -0 : v, raw, s, e: this.i };
    }
    // serde_json reads -0 as the float -0.0.
    if (!positive && v === 0) return { t: 'num', kind: 'f64', v: -0, raw, s, e: this.i };
    return { t: 'num', kind: positive ? 'u64' : 'i64', v, raw, s, e: this.i };
  }

  /** The string after an opening quote, up to and including the closing one. */
  string(): string {
    const bytes = this.bytes;
    let out = '';
    let start = this.i;
    for (;;) {
      while (
        this.i < bytes.length &&
        bytes[this.i] !== 0x22 &&
        bytes[this.i] !== 0x5c &&
        bytes[this.i] >= 0x20
      )
        this.i++;
      if (this.i >= bytes.length) throw this.error(MESSAGES.eofString);
      const b = bytes[this.i];
      if (b === 0x22) {
        out += decoder.decode(bytes.subarray(start, this.i));
        this.i++;
        return out;
      }
      if (b === 0x5c) {
        out += decoder.decode(bytes.subarray(start, this.i));
        this.i++;
        out += this.escape();
        start = this.i;
        continue;
      }
      this.i++;
      throw this.error(MESSAGES.control);
    }
  }

  escape(): string {
    const c = this.bytes[this.i];
    if (c === undefined) throw this.error(MESSAGES.eofString);
    this.i++;
    switch (c) {
      case 0x22:
        return '"';
      case 0x5c:
        return '\\';
      case 0x2f:
        return '/';
      case 0x62:
        return '\b';
      case 0x66:
        return '\f';
      case 0x6e:
        return '\n';
      case 0x72:
        return '\r';
      case 0x74:
        return '\t';
      case 0x75: {
        const n = this.hex();
        if (n >= 0xdc00 && n <= 0xdfff) throw this.error(MESSAGES.loneSurrogate);
        if (n < 0xd800 || n > 0xdbff) return String.fromCharCode(n);
        for (const want of [0x5c, 0x75]) {
          const next = this.bytes[this.i];
          if (next === undefined) throw this.error(MESSAGES.eofString);
          this.i++;
          if (next !== want) throw this.error(MESSAGES.hexEnd);
        }
        const low = this.hex();
        if (low < 0xdc00 || low > 0xdfff) throw this.error(MESSAGES.loneSurrogate);
        return String.fromCharCode(n, low);
      }
      default:
        throw this.error(MESSAGES.escape);
    }
  }

  hex(): number {
    if (this.i + 4 > this.bytes.length) {
      this.i = this.bytes.length;
      throw this.error(MESSAGES.eofString);
    }
    const text = decoder.decode(this.bytes.subarray(this.i, this.i + 4));
    this.i += 4;
    if (!/^[0-9a-fA-F]{4}$/.test(text)) throw this.error(MESSAGES.escape);
    return parseInt(text, 16);
  }
}

// ------------------------------------------------------------- tree <-> value

/** The plain JavaScript value (keys in order; a repeated key keeps its first place and its last value). */
export function toValue(n: JNode): unknown {
  switch (n.t) {
    case 'null':
      return null;
    case 'bool':
    case 'str':
    case 'num':
      return n.v;
    case 'arr':
      return n.items.map(toValue);
    case 'obj': {
      const o: Record<string, unknown> = {};
      for (const { key, value } of n.entries) {
        Object.defineProperty(o, key, {
          value: toValue(value),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return o;
    }
  }
}

/** A tree for a value that was not read from text (no places; integers as integers). */
export function fromValue(v: unknown): JNode {
  if (v === null || v === undefined) return { t: 'null', s: -1, e: -1 };
  if (typeof v === 'boolean') return { t: 'bool', v, s: -1, e: -1 };
  if (typeof v === 'number') {
    const kind = Number.isInteger(v) ? (v < 0 ? 'i64' : 'u64') : 'f64';
    return { t: 'num', kind, v, raw: String(v), s: -1, e: -1 };
  }
  if (typeof v === 'string') return { t: 'str', v, s: -1, e: -1 };
  if (Array.isArray(v)) return { t: 'arr', items: v.map(fromValue), s: -1, e: -1, done: true };
  const entries = Object.entries(v as object).map(([key, value]) => ({
    key,
    keyEnd: -1,
    value: fromValue(value),
  }));
  return { t: 'obj', entries, s: -1, e: -1, done: true };
}
