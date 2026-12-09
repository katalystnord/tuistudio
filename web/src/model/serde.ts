// Reading typed fields out of a `JNode` tree with serde's messages: "invalid
// type: integer `5`, expected a string", "missing field `id`" and so on.
//
// `Place` says where an error is reported: serde_json fixes a position when
// the error happens while reading text (`streamed`), not at all for a value
// already in memory (`unplaced`), and for edit operations, which serde reads
// whole before checking (an internally tagged enum), at one fixed place.

import { JsonError, skipWs, type JNode } from './json';
import { debugStr, floatForError } from './rust';

/** Where an error about `n` is reported, by what went wrong. */
export interface Place {
  /** A value of the wrong type: after a scalar, at the start of a list or object. */
  value(n: JNode): number | null;
  /** A field missing from the object `n`: after its closing brace. */
  end(n: JNode): number | null;
  /** A field given twice: after the key. */
  key(keyEnd: number): number | null;
}

export const unplaced: Place = { value: () => null, end: () => null, key: () => null };

export function streamed(bytes: Uint8Array): Place {
  return {
    value: (n) => (n.t === 'arr' || n.t === 'obj' ? n.s : n.e),
    end: (n) => n.e,
    key: (keyEnd) => skipWs(bytes, keyEnd),
  };
}

/** Every error at one place (operations: after the list item, see edit.ts). */
export function fixed(at: number | null): Place {
  return { value: () => at, end: () => at, key: () => at };
}

/** Thrown on reaching a list or object the text never closed: the syntax error is the one to report. */
export class Unfinished extends Error {}

/** A value as serde's `Unexpected` names it. */
export function unexpected(n: JNode): string {
  switch (n.t) {
    case 'null':
      return 'null';
    case 'bool':
      return `boolean \`${n.v}\``;
    case 'num':
      return n.kind === 'f64'
        ? `floating point \`${floatForError(n.v)}\``
        : `integer \`${BigInt(n.raw)}\``;
    case 'str':
      return `string ${debugStr(n.v)}`;
    case 'arr':
      return 'sequence';
    case 'obj':
      return 'map';
  }
}

export function invalidType(n: JNode, expected: string, place: Place): JsonError {
  return new JsonError(`invalid type: ${unexpected(n)}, expected ${expected}`, place.value(n));
}

export function missingField(name: string, obj: JNode, place: Place): JsonError {
  return new JsonError(`missing field \`${name}\``, place.end(obj));
}

export function duplicateField(name: string, keyEnd: number, place: Place): JsonError {
  return new JsonError(`duplicate field \`${name}\``, place.key(keyEnd));
}

/** serde's list of the fields there are, after "unknown field `x`, ". */
export function oneOf(names: readonly string[]): string {
  const q = names.map((n) => `\`${n}\``);
  if (q.length === 0) return 'there are no fields';
  if (q.length === 1) return `expected ${q[0]}`;
  if (q.length === 2) return `expected ${q[0]} or ${q[1]}`;
  return `expected one of ${q.join(', ')}`;
}

export function string(n: JNode, place: Place): string {
  if (n.t === 'str') return n.v;
  throw invalidType(n, 'a string', place);
}

export function bool(n: JNode, place: Place): boolean {
  if (n.t === 'bool') return n.v;
  throw invalidType(n, 'a boolean', place);
}

/** An unsigned integer type: `u16` or `usize`. */
export function unsigned(n: JNode, type: 'u16' | 'usize', place: Place): number {
  if (n.t !== 'num' || n.kind === 'f64') throw invalidType(n, type, place);
  const max = type === 'u16' ? 65535n : 18446744073709551615n;
  const v = BigInt(n.raw);
  if (v < 0n || v > max) {
    throw new JsonError(`invalid value: integer \`${v}\`, expected ${type}`, place.value(n));
  }
  return n.v;
}

/** A JSON object (`Map<String, Value>`): checked to be one, its contents taken as they are. */
export function map(n: JNode, place: Place): JNode & { t: 'obj' } {
  if (n.t === 'obj') return n;
  throw invalidType(n, 'a map', place);
}

/** Stops at a list or object the text never closed. */
export function finished(n: JNode): void {
  if ((n.t === 'arr' || n.t === 'obj') && !n.done) throw new Unfinished();
  if (n.t === 'arr') n.items.forEach(finished);
  if (n.t === 'obj') n.entries.forEach((e) => finished(e.value));
}
