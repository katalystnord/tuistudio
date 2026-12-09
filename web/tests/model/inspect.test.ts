// `inspect`: only what differs from each type's defaults. The text is the
// Rust CLI's snapshot (tuistudio-rs crates/cli/tests/snapshots/
// inspect-dashboard.txt, copied to tests/cli/), the JSON as its cli.rs checks.
// Also the `.tui` loader's messages, recorded from tuistudio-rs.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe as group, expect, it } from 'vitest';
import { describe, inspect, loadTui, type TuiFile } from '../../src/model';
import { changed } from '../../src/model/inspect';

const dashboardText = readFileSync(
  join(__dirname, '..', 'layout', 'designs', 'dashboard.tui'),
  'utf8'
);
const dashboard = (): TuiFile => {
  const r = loadTui(dashboardText);
  if ('error' in r) throw new Error(r.error);
  return r.design;
};

group('inspect (inspect.rs)', () => {
  it('shows only what differs from defaults', () => {
    const snapshot = readFileSync(join(__dirname, '..', 'cli', 'inspect-dashboard.txt'), 'utf8');
    expect(inspect.text(dashboard())).toBe(snapshot);
  });

  it('json: every component with its parent and events', () => {
    const doc = inspect.json(dashboard(), 'x.tui') as any;
    expect(doc.file).toBe('x.tui');
    expect(doc.name).toBe('Main Screen');
    expect(doc.components).toHaveLength(12);
    const run = doc.components.find((c: any) => c.name === 'run');
    expect(run.events.onClick).toBe('handleClick');
    expect(run.parent).toBe('comp_7');
    expect(doc.components[0].parent).toBeNull();
    expect(Object.keys(doc.components[0])).toEqual([
      'id',
      'name',
      'type',
      'known_type',
      'depth',
      'parent',
      'children',
      'hidden',
      'events',
      'changed',
    ]);
  });

  it('flags and unknown types', () => {
    const d = dashboard();
    Object.assign(d.tree.children[0], { hidden: true, locked: true, type: 'Wat' });
    const text = inspect.text(d);
    expect(text).toContain('Wat "tabs"  id=comp_10  [hidden, locked, unknown type]');
  });

  it('changed compares JSON values, key order aside; x and y of 0 are left out', () => {
    expect(changed({ a: { x: 1, y: 2 }, b: 1 }, { a: { y: 2, x: 1 }, b: 2 })).toEqual({ b: 1 });
    const d = dashboard();
    Object.assign(d.tree.layout, { x: 0, y: 3 });
    expect(inspect.text(d)).toContain('layout gap=0 padding=0 y=3');
  });
});

group('components (catalog.rs describe)', () => {
  it('lists the types and describes one', () => {
    expect(describe().split('\n')[1]).toBe(
      '  Screen      layout     Main container/screen (container); props: theme'
    );
    const table = describe('Table');
    expect(table).toContain(
      '  rows              [[text or number]]                 Rows of cells\n'
    );
    expect(table).toContain('  layout {"type":"none"}\n');
    expect(() => describe('Nope')).toThrow(
      'unknown component type "Nope"; the types are Screen, Box'
    );
  });
});

group('loading a .tui file (model.rs from_json)', () => {
  // Recorded from tuistudio-rs `tuistudio inspect` (2026-12-09).
  const cases: [string, string][] = [
    ['{', 'not a valid .tui file: EOF while parsing an object at line 1 column 1'],
    [
      '{"version":"2","tree":{"id":"r","type":"Screen"}}',
      'unsupported .tui version "2" (this build reads version "1")',
    ],
    [
      '{"version":1}',
      'not a valid .tui file: invalid type: integer `1`, expected a string at line 1 column 12',
    ],
    ['{"tree":{}}', 'not a valid .tui file: missing field `id` at line 1 column 10'],
    [
      '{"version":"1","tree":{"id":"r"}}',
      'not a valid .tui file: missing field `type` at line 1 column 32',
    ],
    [
      '{"version":"1","tree":{"id":"r","type":"Screen","children":[{"id":5,"type":"Box"}]}}',
      'not a valid .tui file: invalid type: integer `5`, expected a string at line 1 column 67',
    ],
    [
      '{"version":"1","meta":null,"tree":{"id":"r","type":"Screen"}}',
      'not a valid .tui file: invalid type: null, expected struct Meta at line 1 column 26',
    ],
    [
      '[]',
      'not a valid .tui file: invalid type: sequence, expected struct TuiFile at line 1 column 0',
    ],
    [
      '{"version":"1","tree":{"id":"r","type":"Screen"}} x',
      'not a valid .tui file: trailing characters at line 1 column 51',
    ],
  ];
  it.each(cases)('%s', (text, message) => {
    expect(loadTui(text)).toEqual({ error: message });
  });

  it('keeps what it does not know', () => {
    const r = loadTui(
      '{"version":"1","tree":{"id":"r","type":"Wat","extra":1,"name":"x"},"more":true}'
    );
    expect(r).toEqual({
      design: { version: '1', tree: { id: 'r', type: 'Wat', extra: 1, name: 'x' }, more: true },
    });
  });
});
