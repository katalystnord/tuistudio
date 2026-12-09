// Edits as an agent sends them: JSON operations, all or nothing. A port of
// tuistudio-rs crates/core/tests/edit.rs (and edit.rs's own iso test), plus
// the operations' error messages as the Rust CLI prints them, line and column
// included (recorded from tuistudio-rs `tuistudio edit`).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EditError,
  Ids,
  apply,
  isoFromUnixMillis,
  lint,
  loadTui,
  newDesign,
  opsFromValue,
  parseOps,
  serializeDesign,
  type Op,
  type TuiFile,
} from '../../src/model';
import { find } from '../../src/model/edit';
import { debugStr } from '../../src/model/rust';

const designs = join(__dirname, '..', 'layout', 'designs');

function sample(name: string): TuiFile {
  const r = loadTui(readFileSync(join(designs, name), 'utf8'));
  if ('error' in r) throw new Error(r.error);
  return r.design;
}

const dashboard = () => sample('dashboard.tui');
const ops = (v: unknown): Op[] => opsFromValue(v);
const run = (file: TuiFile, v: unknown) => apply(file, ops(v), Ids.fixed('t'));
const node = (d: TuiFile, id: string) => find(d.tree as any, id) as any;

function err(file: TuiFile, v: unknown): string {
  try {
    run(file, v);
  } catch (e) {
    expect(e).toBeInstanceOf(EditError);
    return (e as Error).message;
  }
  throw new Error('the edit was applied');
}

describe('edit (edit.rs)', () => {
  it('add starts from defaults and merges', () => {
    const { design, done } = run(dashboard(), [
      {
        op: 'add',
        parent: 'actions',
        type: 'Button',
        name: 'cancel',
        index: 0,
        props: { label: 'Cancel', iconLeft: null },
        events: { onClick: 'cancelJob' },
      },
    ]);
    expect(done).toEqual([
      'added Button "cancel" (id comp-t-1) to Box "actions" (id comp_7) at position 0',
    ]);
    const b = node(design, 'comp-t-1');
    expect(b.props.label).toBe('Cancel');
    expect(b.props.iconRightEnabled).toBe(false); // default kept
    expect('iconLeft' in b.props).toBe(false); // null removes
    expect(b.events.onClick).toBe('cancelJob');
    expect(b.style.borderStyle).toBe('rounded'); // default style
    expect(node(design, 'comp_7').children[0].id).toBe('comp-t-1');
  });

  it('set, move, remove and set_meta', () => {
    const { design, done } = run(dashboard(), [
      { op: 'set', target: 'title', props: { content: 'Deploys' }, style: { bold: null } },
      { op: 'move', target: 'progress', parent: 'actions', index: 0 },
      { op: 'remove', target: 'jobs' },
      { op: 'set_meta', theme: 'nord' },
    ]);
    expect(done).toHaveLength(4);
    expect(node(design, 'comp_2').props.content).toBe('Deploys');
    expect('bold' in node(design, 'comp_2').style).toBe(false);
    expect(node(design, 'comp_7').children[0].name).toBe('progress');
    expect(node(design, 'comp_4')).toBeUndefined();
    expect(design.meta?.theme).toBe('nord');
    // Everything else is untouched: the edit is a precise change, not a rewrite.
    expect(node(design, 'comp_1')).toEqual(node(dashboard(), 'comp_1'));
  });

  it('failures change nothing and say why', () => {
    const d = dashboard();
    const before = serializeDesign(d);

    let e = err(d, [
      { op: 'set', target: 'title', props: { content: 'x' } },
      { op: 'remove', target: 'nope' },
    ]);
    expect(
      e.startsWith(
        'operation 2: no component has the id or name "nope"; the names are Main Screen, tabs'
      )
    ).toBe(true);
    expect(e.endsWith('nothing was changed')).toBe(true);

    e = err(d, [{ op: 'add', parent: 'run', type: 'Text', name: 't' }]);
    expect(e).toBe(
      'operation 1: Button "run" (id comp_5) cannot have children; nothing was changed'
    );

    e = err(d, [{ op: 'add', parent: 'root', type: 'Label', name: 't' }]);
    expect(e).toContain('unknown component type "Label"; the types are Screen, Box');

    e = err(d, [{ op: 'move', target: 'body', parent: 'actions' }]);
    expect(e).toContain('cannot move Box "body" (id comp_9) into itself or one of its children');

    e = err(d, [{ op: 'remove', target: 'root' }]);
    expect(e).toContain('the root component cannot be removed');

    e = err(d, [{ op: 'move', target: 'root', parent: 'body' }]);
    expect(e).toContain('the root component cannot be moved');

    e = err(d, [{ op: 'set_meta', theme: 'sepia' }]);
    expect(e).toContain('unknown theme "sepia"; the themes are default, solarized-dark');

    // Applies, but would leave an error the design did not have.
    e = err(d, [{ op: 'set', target: 'body', layout: { direction: 'sideways' } }]);
    expect(e).toContain('would add these errors');
    expect(e).toContain('layout.direction');

    // Names shared by several components need an id.
    e = err(sample('justify.tui'), [{ op: 'remove', target: 'Button' }]);
    expect(e).toContain('5 components are named "Button"; use an id:');

    // All or nothing: the design given was not touched.
    expect(serializeDesign(d)).toBe(before);
  });

  it('positions: index clamps to the end, default last, done lines say where', () => {
    const { design, done } = run(dashboard(), [
      { op: 'add', parent: 'actions', type: 'Text', name: 'a', index: 99 },
      { op: 'move', target: 'run', parent: 'actions' },
      { op: 'remove', target: 'body' },
    ]);
    expect(done[0]).toBe('added Text "a" (id comp-t-1) to Box "actions" (id comp_7) at position 2');
    expect(done[1]).toBe(
      'moved Button "run" (id comp_5) to Box "actions" (id comp_7) at position 2'
    );
    expect(done[2]).toBe('removed Box "body" (id comp_9) and 9 inside it');
    expect(node(design, 'comp_9')).toBeUndefined();
  });

  it('operations are strict JSON', () => {
    expect(() => ops([{ op: 'set', target: 'x', prop: { label: 'typo' } }])).toThrow(
      'unknown field `prop`, expected one of `target`, `name`, `props`, `layout`, `style`, `events`, `hidden`, `locked`'
    );
  });

  it('new design is clean and round trips', () => {
    const d = newDesign('Settings', 100, 30, 'gruvbox');
    expect(lint(d).filter((p) => p.severity === 'error')).toEqual([]);
    const again = loadTui(serializeDesign(d));
    expect('design' in again && again.design).toEqual(d);
    expect((d.tree.props as any).width).toBe(100);
    expect(d.meta?.theme).toBe('gruvbox');
    expect(Object.keys(d.tree)).toEqual([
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
    ]);
  });

  it('iso dates', () => {
    expect(isoFromUnixMillis(0)).toBe('1970-01-01T00:00:00.000Z');
    // 2026-12-08T00:00:00.000Z, the sample designs' savedAt.
    expect(isoFromUnixMillis(1_796_688_000_000)).toBe('2026-12-08T00:00:00.000Z');
    expect(isoFromUnixMillis(951_782_400_123)).toBe('2000-02-29T00:00:00.123Z');
  });
});

describe('operations read from text, as `tuistudio edit` reports them', () => {
  // Each recorded from tuistudio-rs `tuistudio edit d.tui -` (2026-12-09).
  const cases: [string, string][] = [
    ['{"op":"remove"}', 'invalid type: map, expected a sequence at line 1 column 0'],
    ['[{"op":"remove"}]', 'missing field `target` at line 1 column 17'],
    [
      '[ {"op":"set","target":"x","prop":{}} ]',
      'unknown field `prop`, expected one of `target`, `name`, `props`, `layout`, `style`, `events`, `hidden`, `locked` at line 1 column 39',
    ],
    [
      '[{"op":"frob"}]',
      'unknown variant `frob`, expected one of `add`, `set`, `move`, `remove`, `set_meta` at line 1 column 13',
    ],
    ['[{"target":"x"}]', 'missing field `op` at line 1 column 15'],
    ['["x"]', 'invalid type: string "x", expected internally tagged enum Op at line 1 column 4'],
    [
      '[1, {"op":"remove","target":5}]',
      'invalid type: integer `1`, expected internally tagged enum Op at line 1 column 2',
    ],
    [
      '[{"op":"add","parent":"root","type":"Text","name":"a","index":-1}]',
      'invalid value: integer `-1`, expected usize at line 1 column 66',
    ],
    [
      '[{"op":"add","parent":"root","type":"Text","name":"a","props":null}]',
      'invalid type: null, expected a map at line 1 column 68',
    ],
    [
      '[{"op":"set","target":"run","hidden":1}]',
      'invalid type: integer `1`, expected a boolean at line 1 column 40',
    ],
    [
      '[\n  {"op":"remove",\n "target":"x", "q":1}\n]',
      'unknown field `q`, expected `target` at line 4 column 1',
    ],
    ['[\n', 'EOF while parsing a list at line 2 column 0'],
    ['[{"op":"remove","target":"x"},]', 'trailing comma at line 1 column 31'],
    ['[{"op":"remove","target":"x","target":"y"}]', 'duplicate field `target` at line 1 column 43'],
    [
      '[{"op":"add","parent":"root","type":"Text","name":"a","index":1.5}]',
      'invalid type: floating point `1.5`, expected usize at line 1 column 67',
    ],
    ['null', 'invalid type: null, expected a sequence at line 1 column 4'],
    [
      '[{"op":"set_meta","theme":5}]',
      'invalid type: integer `5`, expected a string at line 1 column 29',
    ],
    [
      '[{"op":"remove","target":1e16}]',
      'invalid type: floating point `1e+16`, expected a string at line 1 column 31',
    ],
    [
      '[{"op":"remove","target":1e15}]',
      'invalid type: floating point `1000000000000000.0`, expected a string at line 1 column 31',
    ],
    ['["\\ud800x"]', 'unexpected end of hex escape at line 1 column 9'],
  ];
  it.each(cases)('%s', (text, message) => {
    expect(parseOps(text)).toEqual({ error: message });
  });

  it('reads good operations', () => {
    expect(parseOps('[{"op":"remove","target":"x"},{"op":"set_meta","name":null}]')).toEqual({
      ops: [{ op: 'remove', target: 'x' }, { op: 'set_meta' }],
    });
  });
});

describe("strings in messages, as Rust's {:?} quotes them", () => {
  it('escapes what Rust escapes', () => {
    // Recorded from tuistudio-rs `tuistudio <this as a command>` (2026-12-09).
    const input =
      'x\ty"\'\\\u00e9\u0301\u200b\u00ad\x01\x7f\u2028\ue000\u{10FFFF}\u0378\u00a0\u3000 \u{1F600}';
    expect(debugStr(input)).toBe(
      '"x\\ty\\"\'\\\\\u00e9\\u{301}\\u{200b}\\u{ad}\\u{1}\\u{7f}\\u{2028}\\u{e000}\\u{10ffff}\\u{378}\\u{a0}\\u{3000} \u{1F600}"'
    );
  });
});
