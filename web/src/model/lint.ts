// Problems in a design, found with the catalogue.
//
// Ported from the Rust rewrite (tuistudio-rs, crates/core/src/lint.rs); the
// messages are the same, word for word.
//
// Errors are things the schema rejects or that break generated code (a
// duplicate id, a handler name that is not an identifier). Warnings are things
// that still render but are probably wrong (an unknown key, two components
// with the same name, a component without a name).
//
// The Rust lint reads a file its typed loader has already accepted. This one
// reads any parsed JSON, so it also reports what that loader would refuse
// (a wrong version, an id that is not text, children that are not a list),
// and, as warnings, unknown keys at the top level, in `meta` and on a
// component itself, which the schema rejects and the Rust lint passes over.

import {
  ANSI_NAMES,
  COMPONENTS,
  ITEM_KEYS,
  LAYOUT_FIELDS,
  STYLE_FIELDS,
  THEME_LIST,
  component,
} from './catalog';
import type { Field, Kind } from './catalog';

export type Severity = 'error' | 'warning';

export interface Problem {
  severity: Severity;
  /** The component's id ("" for the file itself; its place, e.g. `tree.children[1]`, when it has no id). */
  id: string;
  /** The component's name ("" when it has none or for the file itself). */
  name: string;
  /** The component's type ("" for the file itself). */
  type: string;
  /** Where in the component (or file), e.g. `props.items[2].label`; "" for the whole component. */
  field: string;
  /** The component's name (or "(no name)") followed by the field, e.g. `run props.lable`; the field alone for the file. */
  path: string;
  message: string;
}

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The problem as one line, the way the Rust `tuistudio check` prints it. */
export function formatProblem(p: Problem): string {
  if (p.id === '') return `${p.severity}: ${p.field}: ${p.message}`;
  const name = p.name === '' ? '(no name)' : p.name;
  return `${p.severity}: ${name} (${p.type} ${p.id})${p.field ? ` ${p.field}` : ''}: ${p.message}`;
}

/** `N errors, M warnings`. */
export function summary(problems: readonly { severity: Severity }[]): string {
  const errors = problems.filter((p) => p.severity === 'error').length;
  const warnings = problems.length - errors;
  const plural = (n: number) => (n === 1 ? '' : 's');
  return `${errors} error${plural(errors)}, ${warnings} warning${plural(warnings)}`;
}

const TOP_KEYS = ['version', 'meta', 'tree'];
const META_KEYS = ['name', 'theme', 'savedAt'];
const NODE_KEYS = [
  'id',
  'type',
  'name',
  'props',
  'layout',
  'style',
  'events',
  'children',
  'locked',
  'hidden',
  'collapsed',
];

/** Check a whole design (parsed JSON). Problems come in tree order, file-level ones first. */
export function lint(design: unknown): Problem[] {
  const out: Problem[] = [];
  const fileProblem = (severity: Severity, field: string, message: string) =>
    out.push({ severity, id: '', name: '', type: '', field, path: field, message });

  if (!isObject(design)) {
    fileProblem('error', '(file)', `expected an object, found ${shape(design)}`);
    return out;
  }
  if (design.version !== '1') {
    fileProblem(
      'error',
      'version',
      `unsupported version ${shape(design.version)}; this format is "1"`
    );
  }
  for (const key of Object.keys(design)) {
    if (!TOP_KEYS.includes(key))
      fileProblem('warning', key, `unknown key${suggest(key, TOP_KEYS)}`);
  }
  if (design.meta !== undefined && !isObject(design.meta)) {
    fileProblem('error', 'meta', `expected an object, found ${shape(design.meta)}`);
  }
  const meta = isObject(design.meta) ? design.meta : {};
  for (const key of Object.keys(meta)) {
    if (!META_KEYS.includes(key)) {
      fileProblem('warning', `meta.${key}`, `unknown key${suggest(key, META_KEYS)}`);
    }
  }
  for (const key of ['name', 'savedAt']) {
    if (meta[key] !== undefined && typeof meta[key] !== 'string') {
      fileProblem('error', `meta.${key}`, `expected text, found ${shape(meta[key])}`);
    }
  }
  const theme = meta.theme;
  if (theme !== undefined && typeof theme !== 'string') {
    fileProblem('error', 'meta.theme', `expected text, found ${shape(theme)}`);
  } else if (typeof theme === 'string' && !THEME_LIST.includes(theme)) {
    fileProblem(
      'warning',
      'meta.theme',
      `unknown theme ${JSON.stringify(theme)}; drawn with dracula${suggest(theme, THEME_LIST)}`
    );
  }
  if (!isObject(design.tree)) {
    fileProblem('error', 'tree', `expected a component (an object), found ${shape(design.tree)}`);
    return out;
  }

  // Every node once, in tree order, with its read fields.
  interface Visit {
    node: Json;
    id: string;
    name: string;
    type: string;
    where: string;
  }
  const nodes: Visit[] = [];
  const walk = (node: Json, where: string) => {
    nodes.push({ node, id: text(node.id), name: text(node.name), type: text(node.type), where });
    if (Array.isArray(node.children)) {
      node.children.forEach((c, i) => {
        if (isObject(c)) walk(c, `${where}.children[${i}]`);
        else
          fileProblem(
            'error',
            `${where}.children[${i}]`,
            `expected a component (an object), found ${shape(c)}`
          );
      });
    }
  };
  walk(design.tree, 'tree');

  const ids = new Map<string, number>();
  const names = new Map<string, number>();
  for (const n of nodes) {
    ids.set(n.id, (ids.get(n.id) ?? 0) + 1);
    if (n.name !== '') names.set(n.name, (names.get(n.name) ?? 0) + 1);
  }

  for (const { node, id, name, type, where } of nodes) {
    const push = (severity: Severity, field: string, message: string) =>
      out.push({
        severity,
        id: id === '' ? where : id,
        name,
        type,
        field,
        path: `${name === '' ? '(no name)' : name}${field ? ` ${field}` : ''}`,
        message,
      });

    for (const key of ['id', 'type', 'name'] as const) {
      if (node[key] !== undefined && typeof node[key] !== 'string') {
        push('error', key, `expected text, found ${shape(node[key])}`);
      }
    }
    if (id === '') {
      if (typeof node.id === 'string' || node.id === undefined) push('error', '', 'has no id');
    } else if (ids.get(id)! > 1) {
      push('error', 'id', `id ${JSON.stringify(id)} is used ${ids.get(id)} times`);
    }
    if (name === '') {
      push('warning', 'name', 'has no name; code cannot refer to it');
    } else if (names.get(name)! > 1) {
      push(
        'warning',
        'name',
        `name ${JSON.stringify(name)} is used ${names.get(name)} times; code cannot tell them apart`
      );
    }
    for (const key of ['props', 'layout', 'style', 'events']) {
      if (node[key] !== undefined && !isObject(node[key])) {
        push('error', key, `expected an object, found ${shape(node[key])}`);
      }
    }
    if (node.children !== undefined && !Array.isArray(node.children)) {
      push('error', 'children', `expected a list, found ${shape(node.children)}`);
    }
    for (const key of Object.keys(node)) {
      if (!NODE_KEYS.includes(key)) push('warning', key, `unknown key${suggest(key, NODE_KEYS)}`);
    }
    for (const key of ['locked', 'hidden', 'collapsed']) {
      if (node[key] !== undefined && typeof node[key] !== 'boolean') {
        push('error', key, `expected true or false, found ${shape(node[key])}`);
      }
    }

    const def = component(type);
    if (!def) {
      push(
        'error',
        'type',
        `unknown component type ${JSON.stringify(type)}${suggest(
          type,
          COMPONENTS.map((c) => c.type)
        )}`
      );
      continue;
    }
    if (!def.container && Array.isArray(node.children) && node.children.length > 0) {
      push('error', 'children', `a ${type} cannot have children`);
    }
    checkMap(map(node.props), 'props', def.allProps, push);
    checkMap(map(node.layout), 'layout', LAYOUT_FIELDS, push);
    checkMap(map(node.style), 'style', STYLE_FIELDS, push);
    for (const [event, handler] of Object.entries(map(node.events))) {
      const field = `events.${event}`;
      if (typeof handler !== 'string') {
        push('error', field, 'handler must be a function name (a string)');
      } else if (!isIdentifier(handler)) {
        push('error', field, `handler ${JSON.stringify(handler)} is not an identifier`);
      }
    }
  }
  return out;
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const map = (v: unknown): Json => (isObject(v) ? v : {});

function checkMap(
  values: Json,
  what: string,
  fields: readonly Field[],
  push: (severity: Severity, field: string, message: string) => void
) {
  for (const [key, value] of Object.entries(values)) {
    const field = `${what}.${key}`;
    const def = fields.find((f) => f.key === key);
    if (!def) {
      push(
        'warning',
        field,
        `unknown ${what} key${suggest(
          key,
          fields.map((f) => f.key)
        )}`
      );
      continue;
    }
    const bad = checkValue(def.kind, value);
    if (bad) push('error', `${field}${bad[0]}`, bad[1]);
  }
}

/** [sub-path, message] when `v` does not have the shape `kind` describes. */
type Bad = [string, string] | null;

function checkValue(kind: Kind, v: unknown): Bad {
  const bad = (message: string): Bad => ['', message];
  switch (kind.kind) {
    case 'text':
      return typeof v === 'string' ? null : bad(`expected text, found ${shape(v)}`);
    case 'number':
      return isNumber(v) ? null : bad(`expected a number, found ${shape(v)}`);
    case 'integer':
      return isNumber(v) && Number.isInteger(v) && v >= 0
        ? null
        : bad(`expected a whole number of 0 or more, found ${shape(v)}`);
    case 'bool':
      return typeof v === 'boolean' ? null : bad(`expected true or false, found ${shape(v)}`);
    case 'size':
      return (isNumber(v) && v >= 0) || v === 'fill' || v === 'auto'
        ? null
        : bad(`expected cells, "fill" or "auto", found ${shape(v)}`);
    case 'color':
      if (typeof v !== 'string') return bad(`expected a colour, found ${shape(v)}`);
      if (v === '' || ANSI_NAMES.includes(v) || isHex(v)) return null;
      return bad(
        `unknown colour ${JSON.stringify(v)}; use #rrggbb or an ANSI name${suggest(v, ANSI_NAMES)}`
      );
    case 'theme':
      return typeof v === 'string' && THEME_LIST.includes(v)
        ? null
        : bad(`unknown theme ${shape(v)}${suggest(typeof v === 'string' ? v : '', THEME_LIST)}`);
    case 'enum':
      return typeof v === 'string' && kind.values.includes(v)
        ? null
        : bad(`expected one of ${kind.values.join(', ')}, found ${shape(v)}`);
    case 'strings':
      return each(v, (x) =>
        typeof x === 'string' ? null : bad(`expected text, found ${shape(x)}`)
      );
    case 'rows':
      return each(v, (row) =>
        each(row, (cell) =>
          typeof cell === 'string' || isNumber(cell)
            ? null
            : bad(`expected a cell, found ${shape(cell)}`)
        )
      );
    case 'items':
      return each(v, (x) => objectOrString(x, ITEM_KEYS));
    case 'crumbs':
      return each(v, (x) => objectOrString(x, ['label', 'icon']));
    case 'tabs':
      return each(v, (x) =>
        typeof x === 'string'
          ? bad('expected { label, icon, status, hotkey }, found text')
          : objectOrString(x, ['label', 'icon', 'status', 'hotkey'])
      );
    case 'treeItems':
      return each(v, (x) => {
        const own = objectOrString(x, ['label', 'icon', 'expanded', 'children']);
        if (own) return own;
        if (!isObject(x) || x.children === undefined) return null;
        const sub = checkValue(kind, x.children);
        return sub ? [`.children${sub[0]}`, sub[1]] : null;
      });
    case 'sides':
      if (isNumber(v)) return null;
      if (isObject(v) && ['top', 'right', 'bottom', 'left'].every((s) => isNumber(v[s])))
        return null;
      return bad(`expected a number or { top, right, bottom, left }, found ${shape(v)}`);
    case 'gradient':
      return isObject(v) && v.type === 'linear' && Array.isArray(v.stops)
        ? null
        : bad('expected { type: "linear", angle, stops: [{ color, position }] }');
  }
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isHex = (s: string) => /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s);

/** Check every element of an array, prefixing the first problem's path with `[i]`. */
function each(v: unknown, check: (x: unknown) => Bad): Bad {
  if (!Array.isArray(v)) return ['', `expected a list, found ${shape(v)}`];
  for (let i = 0; i < v.length; i++) {
    const b = check(v[i]);
    if (b) return [`[${i}]${b[0]}`, b[1]];
  }
  return null;
}

function objectOrString(v: unknown, keys: readonly string[]): Bad {
  if (typeof v === 'string') return null;
  if (!isObject(v)) return ['', `expected text or an object, found ${shape(v)}`];
  if (typeof v.label !== 'string') return ['.label', 'every entry needs a label (text)'];
  const unknown = Object.keys(v).find((k) => !keys.includes(k));
  return unknown === undefined ? null : [`.${unknown}`, `unknown key${suggest(unknown, keys)}`];
}

/** A value as a message shows it. */
function shape(v: unknown): string {
  if (v === null) return 'null';
  if (v === undefined) return 'nothing';
  if (Array.isArray(v)) return 'a list';
  if (typeof v === 'object') return 'an object';
  if (typeof v === 'string') return JSON.stringify(v);
  return String(v);
}

/** An identifier in Rust, Go, Python, TypeScript and C alike. */
export function isIdentifier(s: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(s);
}

/** `; did you mean "x"?` for the closest candidate within two edits (case ignored), or "". */
export function suggest(word: string, candidates: readonly string[]): string {
  const lower = word.toLowerCase();
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const c of candidates) {
    const d = editDistance(lower, c.toLowerCase());
    if (d <= 2 && d < bestDistance) {
      best = c;
      bestDistance = d;
    }
  }
  return best === undefined ? '' : `; did you mean ${JSON.stringify(best)}?`;
}

/** Levenshtein distance in code points. */
export function editDistance(a: string, b: string): number {
  const bs = Array.from(b);
  let prev = Array.from({ length: bs.length + 1 }, (_, j) => j);
  Array.from(a).forEach((ca, i) => {
    const cur = [i + 1];
    bs.forEach((cb, j) => {
      cur.push(Math.min(prev[j] + (ca === cb ? 0 : 1), prev[j + 1] + 1, cur[j] + 1));
    });
    prev = cur;
  });
  return prev[bs.length];
}
