// Shared by the model tests: the sample designs and small designs to break.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { component } from '../../src/model';

export type Json = Record<string, any>;

const designs = join(__dirname, '..', 'layout', 'designs');

/**
 * The sample designs as [file name, parsed JSON], except edge.tui: that one is
 * the Rust generators' edge cases and breaks the schema on purpose (see
 * `edgeDesign`).
 */
export function sampleDesigns(): [string, Json][] {
  const files = readdirSync(designs).filter((f) => f.endsWith('.tui') && f !== 'edge.tui');
  if (files.length < 6) throw new Error(`expected 6 sample designs, found ${files.length}`);
  return files.map((f) => [f, JSON.parse(readFileSync(join(designs, f), 'utf8'))]);
}

/**
 * edge.tui: drawing edge cases for the renderer and generators, with a
 * borderStyle "ascii" and two gradients without `type: "linear"`, which the
 * renderer draws but the schema (strict, for writing) rejects. The Rust
 * `tuistudio check` reports the same three errors for it.
 */
export function edgeDesign(): Json {
  return JSON.parse(readFileSync(join(designs, 'edge.tui'), 'utf8'));
}

/** What the Rust `tuistudio check crates/gen/tests/edge.tui` prints, overflow aside. */
export const EDGE_ERRORS = [
  'error: gradient (Box g) style.borderStyle: expected one of single, double, rounded, bold, hidden, found "ascii"',
  'error: gradient (Box g) style.backgroundGradient: expected { type: "linear", angle, stops: [{ color, position }] }',
  // A handler made to break generated comments if it went in raw.
  'error: wide cut\u2028exit(2) (Button w) events.onFocus: handler "focus */ \\"\\"\\" \\\\" is not an identifier',
  'error: upward gradient (Box gv) style.backgroundGradient: expected { type: "linear", angle, stops: [{ color, position }] }',
];

/** A one-screen design holding `child` (as in the Rust tests). */
export function design(child: Json): Json {
  return {
    version: '1',
    meta: { name: 't', theme: 'nord' },
    tree: {
      id: 'root',
      type: 'Screen',
      name: 'root',
      props: { width: 80, height: 24 },
      layout: { type: 'flexbox' },
      style: {},
      events: {},
      children: [child],
    },
  };
}

/** A new component of `type` with its defaults, id and name "x". */
export function node(type: string): Json {
  const c = component(type);
  if (!c) throw new Error(`no type ${type}`);
  return structuredClone({
    id: 'x',
    type,
    name: 'x',
    props: c.defaults.props,
    layout: c.defaults.layout,
    style: c.defaults.style,
    events: c.defaults.events,
    children: [],
  });
}
