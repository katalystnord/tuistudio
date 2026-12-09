// Structured edits to a design: add, change, move and remove components.
//
// Ported from the Rust rewrite (tuistudio-rs, crates/core/src/edit.rs), names
// and messages kept. This is how an agent (through MCP or `tuistudio edit`)
// changes a design without rewriting the JSON by hand. A batch of operations
// is all or nothing: if any one fails, or the result has an error the design
// did not have before, nothing changes.
//
// Components are found by id, or by name when exactly one component has it.
// A new component starts from its type's defaults (as the editor's palette
// does) with the given values merged over them. In every merge, `null`
// removes a key.
//
// One editor behaviour is deliberately not copied: adding a child to a Box or
// Grid there resets the parent's fixed height (and width, in a row) to
// `auto`. That is a convenience for mouse users; an agent gets exactly the
// change it asked for.
//
// Unlike the Rust model, a loaded design keeps its key order and any keys it
// does not know, so an edit changes only what it names.

import { COMPONENTS, component } from './catalog';
import type { TuiFile } from './file';
import { JsonError, describe, parse, skipWs, toValue, fromValue, type JNode } from './json';
import { formatProblem, lint } from './lint';
import { debugStr } from './rust';
import {
  Unfinished,
  bool,
  duplicateField,
  finished,
  fixed,
  invalidType,
  map,
  missingField,
  oneOf,
  streamed,
  string,
  unplaced,
  unsigned,
  type Place,
} from './serde';
import { themeNames } from '../core/theme';

type Json = Record<string, unknown>;

/** One edit. In JSON: `{"op": "add", ...}` and so on. */
export type Op =
  /** Add a new component under `parent`, starting from its type's defaults. */
  | {
      op: 'add';
      /** Id or unique name of the container to add it to. */
      parent: string;
      /** Component type, e.g. "Button". */
      type: string;
      /** Name code will refer to it by; unique in the design. */
      name: string;
      /** Position among the parent's children (0 = first); default last. */
      index?: number;
      props: Json;
      layout: Json;
      style: Json;
      events: Json;
    }
  /** Change an existing component. Only the given fields change. */
  | {
      op: 'set';
      target: string;
      name?: string;
      props: Json;
      layout: Json;
      style: Json;
      events: Json;
      hidden?: boolean;
      locked?: boolean;
    }
  /** Move a component (with its children) under another container. */
  | { op: 'move'; target: string; parent: string; index?: number }
  /** Remove a component and its children. */
  | { op: 'remove'; target: string }
  /** Change the design's own name or theme. */
  | { op: 'set_meta'; name?: string; theme?: string };

// --------------------------------------------------------- reading operations

type Reader = (v: JNode, place: Place) => unknown;
const text: Reader = (v, p) => string(v, p);
const optional =
  (r: Reader): Reader =>
  (v, p) =>
    v.t === 'null' ? undefined : r(v, p);
const index: Reader = optional((v, p) => unsigned(v, 'usize', p));
const object: Reader = (v, p) => toValue(map(v, p));

/** Each operation's fields in declaration order, and which are required. */
const VARIANTS: Record<Op['op'], { fields: [string, Reader][]; required: string[] }> = {
  add: {
    fields: [
      ['parent', text],
      ['type', text],
      ['name', text],
      ['index', index],
      ['props', object],
      ['layout', object],
      ['style', object],
      ['events', object],
    ],
    required: ['parent', 'type', 'name'],
  },
  set: {
    fields: [
      ['target', text],
      ['name', optional(text)],
      ['props', object],
      ['layout', object],
      ['style', object],
      ['events', object],
      ['hidden', optional((v, p) => bool(v, p))],
      ['locked', optional((v, p) => bool(v, p))],
    ],
    required: ['target'],
  },
  move: {
    fields: [
      ['target', text],
      ['parent', text],
      ['index', index],
    ],
    required: ['target', 'parent'],
  },
  remove: { fields: [['target', text]], required: ['target'] },
  set_meta: {
    fields: [
      ['name', optional(text)],
      ['theme', optional(text)],
    ],
    required: [],
  },
};
const OP_NAMES = Object.keys(VARIANTS);

/**
 * The operations in a JSON list, checked as strictly as the Rust `Op`
 * (unknown fields refused, types exact). `bytes` is the text they were read
 * from, for the line and column in messages; without it, there are none.
 * Throws a `JsonError` (or `Unfinished`, at a list or object never closed).
 */
export function readOps(root: JNode, bytes: Uint8Array | null): Op[] {
  const place = bytes ? streamed(bytes) : unplaced;
  if (root.t !== 'arr') throw invalidType(root, 'a sequence', place);
  const out: Op[] = [];
  for (const item of root.items) {
    const [op, entries] = tag(item, place);
    // serde reads a tagged operation whole and checks its fields after, so
    // their errors are placed where it stopped: past the list's next comma.
    let at: number | null = null;
    if (bytes) {
      at = skipWs(bytes, item.e);
      if (bytes[at] === 0x5d) at++;
      else if (bytes[at] === 0x2c) at = skipWs(bytes, at + 1);
    }
    out.push(content(op, entries, item, fixed(at)));
  }
  if (!root.done) throw new Unfinished();
  return out;
}

function tag(item: JNode, place: Place): [Op['op'], JNode & { t: 'obj' }] {
  if (item.t !== 'obj') throw invalidType(item, 'internally tagged enum Op', place);
  let op: Op['op'] | undefined;
  for (const { key, keyEnd, value } of item.entries) {
    if (key !== 'op') {
      finished(value);
      continue;
    }
    if (op !== undefined) throw duplicateField('op', keyEnd, place);
    if (value.t !== 'str') throw invalidType(value, 'variant identifier', place);
    if (!OP_NAMES.includes(value.v)) {
      throw new JsonError(`unknown variant \`${value.v}\`, ${oneOf(OP_NAMES)}`, place.value(value));
    }
    op = value.v as Op['op'];
  }
  if (!item.done) throw new Unfinished();
  if (op === undefined) throw missingField('op', item, place);
  return [op, item];
}

function content(op: Op['op'], item: JNode & { t: 'obj' }, whole: JNode, place: Place): Op {
  const { fields, required } = VARIANTS[op];
  const names = fields.map(([n]) => n);
  const out: Json = { op };
  const seen = new Set<string>();
  for (const { key, keyEnd, value } of item.entries) {
    if (key === 'op') continue;
    const f = fields.find(([n]) => n === key);
    if (!f) throw new JsonError(`unknown field \`${key}\`, ${oneOf(names)}`, place.key(keyEnd));
    if (seen.has(key)) throw duplicateField(key, keyEnd, place);
    seen.add(key);
    const v = f[1](value, place);
    if (v !== undefined) out[key] = v;
  }
  for (const r of required) if (!seen.has(r)) throw missingField(r, whole, place);
  for (const m of ['props', 'layout', 'style', 'events']) {
    if (names.includes(m) && out[m] === undefined) out[m] = {};
  }
  return out as Op;
}

/** Operations from JSON text, or serde_json's message for what is wrong with it. */
export function parseOps(text: string | Uint8Array): { ops: Op[] } | { error: string } {
  const parsed = parse(text);
  try {
    if (!parsed.root) throw parsed.error;
    const ops = readOps(parsed.root, parsed.bytes);
    if (parsed.error) throw parsed.error;
    return { ops };
  } catch (e) {
    const err = e instanceof Unfinished ? parsed.error! : e;
    if (!(err instanceof JsonError)) throw err;
    return { error: describe(err, parsed.bytes) };
  }
}

/** Operations from a value already in memory (`serde_json::from_value`); throws a `JsonError`. */
export function opsFromValue(v: unknown): Op[] {
  return readOps(fromValue(v), null);
}

// ----------------------------------------------------------------- applying

/** Why a batch was not applied. */
export class EditError extends Error {
  /** Operation `index` (0-based) could not be applied; or, with `issues`, the result has new errors. */
  index: number;
  issues: string[];

  constructor(index: number, message: string, issues: string[] = []) {
    super(
      issues.length > 0
        ? `the edit would add these errors, so nothing was changed:\n${issues.map((i) => `  ${i}\n`).join('')}`
        : `operation ${index + 1}: ${message}; nothing was changed`
    );
    this.index = index;
    this.issues = issues;
  }
}

/** Makes ids for new components: `comp-<millis>-<n>`, like the editor, skipping any already in the design. */
export class Ids {
  prefix: string;
  counter = 0;

  constructor(prefix: string) {
    this.prefix = prefix;
  }

  /** Ids stamped with the current time. */
  static now(): Ids {
    return new Ids(`comp-${Date.now()}`);
  }

  /** Ids with a fixed stamp, for tests. */
  static fixed(stamp: string): Ids {
    return new Ids(`comp-${stamp}`);
  }

  next(root: Node): string {
    for (;;) {
      this.counter++;
      const id = `${this.prefix}-${this.counter}`;
      if (!find(root, id)) return id;
    }
  }
}

/** A component as stored: what the edits read and write. */
type Node = Json & { id: string; type: string; name?: string; children?: Node[] };

const nameOf = (n: Node) => (typeof n.name === 'string' ? n.name : '');
const childrenOf = (n: Node): Node[] => (Array.isArray(n.children) ? n.children : []);

export function find(n: Node, id: string): Node | undefined {
  if (n.id === id) return n;
  for (const c of childrenOf(n)) {
    const hit = find(c, id);
    if (hit) return hit;
  }
  return undefined;
}

function walk(n: Node, f: (n: Node, depth: number) => void, depth = 0) {
  f(n, depth);
  for (const c of childrenOf(n)) walk(c, f, depth + 1);
}

/**
 * Apply `ops` to a copy of `file`. Returns the new design and a line per
 * operation; throws an `EditError` saying why nothing was changed.
 */
export function apply(
  file: TuiFile,
  ops: readonly Op[],
  ids: Ids
): { design: TuiFile; done: string[] } {
  const design = structuredClone(file);
  const done: string[] = [];
  ops.forEach((op, index) => {
    try {
      done.push(applyOne(design, op, ids));
    } catch (e) {
      if (e instanceof OpFailed) throw new EditError(index, e.message);
      throw e;
    }
  });
  const before = errors(file);
  const added = errors(design).filter((i) => !before.includes(i));
  if (added.length > 0) throw new EditError(0, '', added);
  return { design, done };
}

class OpFailed extends Error {}

function errors(file: TuiFile): string[] {
  return lint(file)
    .filter((p) => p.severity === 'error')
    .map(formatProblem);
}

function applyOne(file: TuiFile, op: Op, ids: Ids): string {
  const root = file.tree as unknown as Node;
  switch (op.op) {
    case 'add': {
      const def = component(op.type);
      if (!def) {
        throw new OpFailed(
          `unknown component type ${debugStr(op.type)}; the types are ${COMPONENTS.map((c) => c.type).join(', ')}`
        );
      }
      const parentId = resolve(root, op.parent);
      const id = ids.next(root);
      const d = structuredClone(def.defaults);
      const node: Node = {
        id,
        type: op.type,
        name: op.name,
        props: merge(d.props, op.props),
        layout: merge(d.layout, op.layout),
        style: merge(d.style, op.style),
        events: merge(d.events, op.events),
        children: [],
        locked: false,
        hidden: false,
        collapsed: false,
      };
      const p = find(root, parentId)!;
      container(p);
      const children = (p.children = childrenOf(p));
      const at = Math.min(op.index ?? children.length, children.length);
      children.splice(at, 0, node);
      return `added ${op.type} ${debugStr(op.name)} (id ${id}) to ${label(p)} at position ${at}`;
    }
    case 'set': {
      const n = find(root, resolve(root, op.target))!;
      if (op.name !== undefined) n.name = op.name;
      for (const key of ['props', 'layout', 'style', 'events'] as const) {
        if (Object.keys(op[key]).length > 0)
          n[key] = merge(isObject(n[key]) ? n[key] : {}, op[key]);
      }
      if (op.hidden !== undefined) n.hidden = op.hidden;
      if (op.locked !== undefined) n.locked = op.locked;
      return `changed ${label(n)}`;
    }
    case 'move': {
      const id = resolve(root, op.target);
      const parentId = resolve(root, op.parent);
      if (id === root.id) throw new OpFailed('the root component cannot be moved');
      const moving = find(root, id)!;
      if (find(moving, parentId)) {
        throw new OpFailed(`cannot move ${label(moving)} into itself or one of its children`);
      }
      container(find(root, parentId)!);
      const node = take(root, id)!;
      const p = find(root, parentId)!;
      const children = (p.children = childrenOf(p));
      const at = Math.min(op.index ?? children.length, children.length);
      children.splice(at, 0, node);
      return `moved ${label(node)} to ${label(p)} at position ${at}`;
    }
    case 'remove': {
      const id = resolve(root, op.target);
      if (id === root.id) throw new OpFailed('the root component cannot be removed');
      const node = take(root, id)!;
      let count = 0;
      walk(node, () => count++);
      const extra = count > 1 ? ` and ${count - 1} inside it` : '';
      return `removed ${label(node)}${extra}`;
    }
    case 'set_meta': {
      const meta = (file.meta ??= {});
      if (op.name !== undefined) meta.name = op.name;
      if (op.theme !== undefined) {
        const names = themeNames();
        if (!(names as string[]).includes(op.theme)) {
          throw new OpFailed(
            `unknown theme ${debugStr(op.theme)}; the themes are ${names.join(', ')}`
          );
        }
        meta.theme = op.theme;
      }
      return "changed the design's name or theme";
    }
  }
}

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** `Type "name" (id)`, for messages. */
function label(n: Node): string {
  return `${n.type} ${debugStr(nameOf(n))} (id ${n.id})`;
}

function container(n: Node) {
  if (!component(n.type)?.container) throw new OpFailed(`${label(n)} cannot have children`);
}

/** The id of the component `key` names: an id, or a name exactly one component has. */
export function resolve(root: Node, key: string): string {
  if (find(root, key)) return key;
  const hits: string[] = [];
  walk(root, (n) => {
    if (nameOf(n) === key) hits.push(n.id);
  });
  if (hits.length === 1) return hits[0];
  if (hits.length === 0) {
    const names: string[] = [];
    walk(root, (n) => {
      if (nameOf(n) !== '') names.push(nameOf(n));
    });
    throw new OpFailed(
      `no component has the id or name ${debugStr(key)}; the names are ${names.join(', ')}`
    );
  }
  throw new OpFailed(
    `${hits.length} components are named ${debugStr(key)}; use an id: ${hits.join(', ')}`
  );
}

/** `from` over `into` (changed in place and returned); null removes a key. */
function merge(into: Json, from: Json): Json {
  for (const [k, v] of Object.entries(from)) {
    if (v === null) delete into[k];
    // defineProperty: assigning "__proto__" would change the prototype, not set a key.
    else
      Object.defineProperty(into, k, {
        value: v,
        writable: true,
        enumerable: true,
        configurable: true,
      });
  }
  return into;
}

/** Remove the component `id` from under `n` and return it. */
function take(n: Node, id: string): Node | undefined {
  const children = childrenOf(n);
  const i = children.findIndex((c) => c.id === id);
  if (i >= 0) return children.splice(i, 1)[0];
  for (const c of children) {
    const hit = take(c, id);
    if (hit) return hit;
  }
  return undefined;
}

/** A new, empty design: a Screen of the given size, as the editor starts one. */
export function newDesign(name: string, width: number, height: number, theme: string): TuiFile {
  const screen = structuredClone(component('Screen')!.defaults);
  const props = { ...screen.props, width, height, theme };
  return {
    version: '1',
    meta: { name, theme, savedAt: nowIso() },
    tree: {
      id: 'root',
      type: 'Screen',
      name,
      props,
      layout: screen.layout,
      style: screen.style,
      events: {},
      children: [],
      locked: false,
      hidden: false,
      collapsed: false,
    } as unknown as TuiFile['tree'],
  };
}

/** The current time as the editor writes `savedAt`: `2026-12-08T14:03:05.123Z`. */
export function nowIso(): string {
  return isoFromUnixMillis(Date.now());
}

export function isoFromUnixMillis(ms: number): string {
  return new Date(ms).toISOString();
}
