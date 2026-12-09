// The catalogue as text for a person or an agent (`tuistudio components`,
// the MCP `components` tool): every type in one line each, or one type in
// full (its props with their shapes, and its defaults).
//
// Ported from the Rust rewrite (tuistudio-rs, crates/core/src/catalog.rs,
// `describe` and `shape`).

import {
  COMMON_PROPS,
  COMPONENTS,
  EVENTS,
  LAYOUT_FIELDS,
  STYLE_FIELDS,
  component,
} from './catalog';
import type { Kind } from './catalog';
import { debugStr } from './rust';

/** Pads to `n` characters, as Rust's `{:<n}` does. */
const pad = (s: string, n: number) => s + ' '.repeat(Math.max(0, n - Array.from(s).length));

/** The catalogue, or one type in full; throws for an unknown type. */
export function describe(type?: string): string {
  if (type === undefined) {
    let out =
      'Component types (container = may have children). Ask for one type to see its props.\n';
    for (const c of COMPONENTS) {
      const props = c.props.map((p) => p.key);
      out += `  ${pad(c.type, 11)} ${pad(c.category, 10)} ${c.description}${c.container ? ' (container)' : ''}${
        props.length ? `; props: ${props.join(', ')}` : ''
      }\n`;
    }
    out += `Every type also takes: ${COMMON_PROPS.map((p) => p.key).join(', ')}\n`;
    out += `layout: ${LAYOUT_FIELDS.map((p) => p.key).join(', ')}\n`;
    out += `style: ${STYLE_FIELDS.map((p) => p.key).join(', ')}\n`;
    out += `events (value = handler function name): ${EVENTS.join(', ')}\n`;
    return out;
  }
  const c = component(type);
  if (!c) {
    throw new Error(
      `unknown component type ${debugStr(type)}; the types are ${COMPONENTS.map((c) => c.type).join(', ')}`
    );
  }
  let out = `${c.type} (${c.category}): ${c.description}${c.container ? '; may have children' : '; no children'}\nprops:\n`;
  for (const p of c.allProps) out += `  ${pad(p.key, 17)} ${pad(shape(p.kind), 34)} ${p.doc}\n`;
  out += 'defaults for a new one:\n';
  const d = c.defaults;
  for (const [label, map] of [
    ['props', d.props],
    ['layout', d.layout],
    ['style', d.style],
    ['events', d.events],
  ] as const) {
    if (Object.keys(map).length > 0) out += `  ${pad(label, 6)} ${JSON.stringify(map)}\n`;
  }
  out += 'layout and style fields are the same for every type; ask without a type to list them.\n';
  return out;
}

/** A short description of a value shape. */
export function shape(kind: Kind): string {
  switch (kind.kind) {
    case 'text':
      return 'text';
    case 'number':
      return 'number';
    case 'integer':
      return 'whole number';
    case 'bool':
      return 'true/false';
    case 'size':
      return 'cells | "fill" | "auto"';
    case 'color':
      return '#rrggbb | ANSI name | ""';
    case 'theme':
      return 'theme name';
    case 'enum':
      return kind.values.map(debugStr).join(' | ');
    case 'strings':
      return '[text]';
    case 'rows':
      return '[[text or number]]';
    case 'items':
      return '[text | {label, icon, hotkey, ...}]';
    case 'tabs':
      return '[{label, icon, status, hotkey}]';
    case 'crumbs':
      return '[text | {label, icon}]';
    case 'treeItems':
      return '[{label, icon, expanded, children}]';
    case 'sides':
      return 'number | {top, right, bottom, left}';
    case 'gradient':
      return '{type: "linear", angle, stops}';
  }
}
