// Loading a `.tui` file as the Rust rewrite's `TuiFile::from_json` does, for
// the command line and the MCP server: the same checks (a version, a tree,
// every component an object with a text `id` and `type`, maps where maps
// belong) and the same messages, line and column included. Everything else
// loads as it is and `lint` reports it, as in the editor.

import { JsonError, describe, parse, toValue, type JNode } from './json';
import { debugStr } from './rust';
import type { TuiFile } from './file';
import {
  Unfinished,
  bool,
  duplicateField,
  finished,
  invalidType,
  map,
  missingField,
  streamed,
  string,
  type Place,
} from './serde';

/** The design, or the message tuistudio-rs gives for the same text. */
export function loadTui(text: string | Uint8Array): { design: TuiFile } | { error: string } {
  const parsed = parse(text);
  const place = streamed(parsed.bytes);
  try {
    if (!parsed.root) throw parsed.error;
    const version = tuiFile(parsed.root, place);
    if (parsed.error) throw parsed.error;
    if (version !== '1') {
      return {
        error: `unsupported .tui version ${debugStr(version)} (this build reads version "1")`,
      };
    }
    return { design: toValue(parsed.root) as TuiFile };
  } catch (e) {
    const err = e instanceof Unfinished ? parsed.error! : e;
    if (!(err instanceof JsonError)) throw err;
    return { error: `not a valid .tui file: ${describe(err, parsed.bytes)}` };
  }
}

/** Checks a struct's fields in document order; returns the fields seen. */
function fields(
  n: JNode,
  expected: string,
  place: Place,
  check: Record<string, (v: JNode) => void>,
  required: readonly string[]
): Map<string, JNode> {
  if (n.t !== 'obj') throw invalidType(n, expected, place);
  const seen = new Map<string, JNode>();
  for (const { key, keyEnd, value } of n.entries) {
    const f = check[key];
    if (f) {
      if (seen.has(key)) throw duplicateField(key, keyEnd, place);
      seen.set(key, value);
      f(value);
    } else {
      // Unknown keys are kept (`#[serde(flatten)]`), whatever they hold.
      finished(value);
    }
  }
  if (!n.done) throw new Unfinished();
  for (const r of required) if (!seen.has(r)) throw missingField(r, n, place);
  return seen;
}

const optional = (f: (v: JNode) => void) => (v: JNode) => {
  if (v.t !== 'null') f(v);
};

function tuiFile(n: JNode, place: Place): string {
  const seen = fields(
    n,
    'struct TuiFile',
    place,
    {
      version: (v) => void string(v, place),
      meta: (v) =>
        void fields(
          v,
          'struct Meta',
          place,
          {
            name: optional((x) => void string(x, place)),
            theme: optional((x) => void string(x, place)),
            savedAt: optional((x) => void string(x, place)),
          },
          []
        ),
      tree: (v) => node(v, place),
    },
    ['version', 'tree']
  );
  return (seen.get('version') as JNode & { t: 'str' }).v;
}

function node(n: JNode, place: Place): void {
  const text = (v: JNode) => void string(v, place);
  const object = (v: JNode) => finished(map(v, place));
  const flag = (v: JNode) => void bool(v, place);
  fields(
    n,
    'struct Node',
    place,
    {
      id: text,
      type: text,
      name: text,
      props: object,
      layout: object,
      style: object,
      events: object,
      children: (v) => {
        if (v.t !== 'arr') throw invalidType(v, 'a sequence', place);
        for (const c of v.items) node(c, place);
        if (!v.done) throw new Unfinished();
      },
      locked: flag,
      hidden: flag,
      collapsed: flag,
    },
    ['id', 'type']
  );
}
