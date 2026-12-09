// `tuistudio inspect`: the component tree without rendering.
//
// Ported from the Rust rewrite (tuistudio-rs, crates/core/src/inspect.rs).
// Each component shows only the props, layout and style that differ from its
// type's defaults, so a design reads as a short spec: what was chosen, not
// what every Button has anyway. Events are always shown: they are the names
// the program has to provide.

import { component } from './catalog';
import type { TuiFile } from './file';
import { debugStr } from './rust';
import { themeName } from '../core/render';

type Json = Record<string, unknown>;
type Node = Json & { id: string; type: string; name?: unknown; children?: unknown };

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const mapOf = (v: unknown): Json => (isObject(v) ? v : {});
const nameOf = (n: Node) => (typeof n.name === 'string' ? n.name : '');
const childrenOf = (n: Node): Node[] => (Array.isArray(n.children) ? (n.children as Node[]) : []);

/** JSON equality, key order aside (serde_json's `Value` with preserve_order compares so). */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((x, i) => jsonEqual(x, b[i]))
    );
  }
  if (isObject(a) && isObject(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => k in b && jsonEqual(a[k], b[k]));
  }
  return false;
}

/** The keys of `map` whose value differs from `defaults` (or that defaults lack). */
export function changed(map: Json, defaults: Json): Json {
  const out: Json = {};
  for (const [k, v] of Object.entries(map)) {
    if (!(k in defaults) || !jsonEqual(defaults[k], v)) out[k] = v;
  }
  return out;
}

interface Changes {
  props: Json;
  layout: Json;
  style: Json;
}

function changes(n: Node): Changes {
  const c = component(n.type);
  if (!c) return { props: mapOf(n.props), layout: mapOf(n.layout), style: mapOf(n.style) };
  const d = c.defaults;
  const layout = changed(mapOf(n.layout), d.layout);
  // The editor stores x and y on every component; 0 means the same as unset,
  // and both only matter inside an absolute layout.
  for (const k of ['x', 'y']) if (layout[k] === 0) delete layout[k];
  return {
    props: changed(mapOf(n.props), d.props),
    layout,
    style: changed(mapOf(n.style), d.style),
  };
}

function walk(n: Node, f: (n: Node, depth: number) => void, depth = 0) {
  f(n, depth);
  for (const c of childrenOf(n)) walk(c, f, depth + 1);
}

export function text(file: TuiFile): string {
  const root = file.tree as unknown as Node;
  let count = 0;
  walk(root, () => count++);
  const meta = mapOf(file.meta);
  let out = `${typeof meta.name === 'string' ? meta.name : 'untitled'} (theme ${themeName(file)}, ${count} components; values equal to a type's defaults are left out)\n`;
  walk(root, (n, depth) => {
    const pad = '  '.repeat(depth);
    const name = nameOf(n) === '' ? '(no name)' : debugStr(nameOf(n));
    const flags: string[] = [];
    if (n.hidden === true) flags.push('hidden');
    if (n.locked === true) flags.push('locked');
    if (!component(n.type)) flags.push('unknown type');
    out += `${pad}${n.type} ${name}  id=${n.id}${flags.length ? `  [${flags.join(', ')}]` : ''}\n`;
    const c = changes(n);
    for (const [label, map] of [
      ['props', c.props],
      ['layout', c.layout],
      ['style', c.style],
      ['events', mapOf(n.events)],
    ] as const) {
      if (Object.keys(map).length > 0) out += `${pad}  ${label.padEnd(6)} ${pairs(map)}\n`;
    }
  });
  return out;
}

/** `key=value` pairs, values as compact JSON (strings quoted). */
function pairs(map: Json): string {
  return Object.entries(map)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(' ');
}

export function json(file: TuiFile, path: string): Json {
  const components: Json[] = [];
  const stack: string[] = [];
  walk(file.tree as unknown as Node, (n, depth) => {
    stack.length = Math.min(stack.length, depth);
    const parent = stack.length > 0 ? stack[stack.length - 1] : null;
    stack.push(n.id);
    const c = changes(n);
    components.push({
      id: n.id,
      name: nameOf(n),
      type: n.type,
      known_type: component(n.type) !== undefined,
      depth,
      parent,
      children: childrenOf(n).map((c) => c.id),
      hidden: n.hidden === true,
      events: mapOf(n.events),
      changed: { props: c.props, layout: c.layout, style: c.style },
    });
  });
  const meta = mapOf(file.meta);
  return {
    file: path,
    name: typeof meta.name === 'string' ? meta.name : null,
    theme: themeName(file),
    components,
  };
}
