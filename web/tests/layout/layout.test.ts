// The layout engine's rules, one test per fix, and every box of the sample
// designs against fixed-golden.json. That file was first written by the Rust
// rewrite's engine (2026-12-09), which this engine matched box for box; the
// Rust rewrite is gone and this engine owns the file now. After a deliberate
// layout change, rewrite it and review the diff:
//   UPDATE_GOLDEN=1 npx vitest run tests/layout

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { render, toText, type Design } from '../../src/core';
import { LayoutEngine } from '../../src/utils/layout';
import type { ComponentNode } from '../../src/types';

type Json = Record<string, unknown>;

function lay(root: Json, width = 80, height = 25) {
  const engine = new LayoutEngine();
  engine.calculateLayout(root as unknown as ComponentNode, width, height, false);
  return engine;
}

const design = (tree: Json) => ({ version: '1', tree }) as unknown as Design;

function rect(e: LayoutEngine, id: string) {
  const l = e.getLayout(id);
  if (!l) throw new Error(`no layout for ${id}`);
  return [l.x, l.y, l.width, l.height];
}

const node = (
  id: string,
  type: string,
  props: Json,
  layout: Json,
  style: Json,
  children: Json[] = []
) => ({
  id,
  type,
  name: id,
  props,
  layout,
  style,
  events: {},
  children,
});

const text = (id: string, content: string, props: Json = {}) =>
  node(id, 'Text', { ...props, content }, { type: 'none' }, {});

/** A 60x20 screen without border or padding, laying out `children` in a column. */
const column = (layout: Json, children: Json[], style: Json = { border: false }) =>
  node(
    'root',
    'Screen',
    { width: 60, height: 20 },
    { type: 'flexbox', direction: 'column', ...layout },
    style,
    children
  );

describe('fixes', () => {
  test('1: auto and unset sizes are natural, not one cell', () => {
    expect(rect(lay(column({}, [text('t', 'Hello world')])), 't')).toEqual([0, 0, 11, 1]);
    const e = lay(
      column({}, [
        node('f', 'Box', { width: 'fill', height: 3 }, { type: 'none' }, {}),
        text('long', 'word '.repeat(20)),
      ])
    );
    expect(rect(e, 'f')[2]).toBe(60);
    // 100 columns of text are clamped to 60 and wrap to 2 lines.
    expect(rect(e, 'long')).toEqual([0, 3, 60, 2]);
  });

  test('2: children sit inside the parent border', () => {
    const d = column({}, [text('t', 'Hi there!!')], { border: true });
    expect(rect(lay(d), 't')).toEqual([1, 1, 10, 1]);
    // Only the sides that are drawn take room.
    const open = column({}, [text('t', 'Hi there!!')], { border: true, borderLeft: false });
    expect(rect(lay(open), 't')[0]).toBe(0);
  });

  test('3: align stretch stretches', () => {
    expect(rect(lay(column({ align: 'stretch' }, [text('t', 'Hi')])), 't')[2]).toBe(60);
  });

  test('4: per-side padding counts', () => {
    const d = column({ padding: { top: 1, right: 2, bottom: 0, left: 3 }, align: 'stretch' }, [
      text('t', 'Hi'),
    ]);
    expect(rect(lay(d), 't')).toEqual([3, 1, 55, 1]);
  });

  test('5: grid auto sizes apply and stay in their cell', () => {
    const grid = node(
      'root',
      'Grid',
      { width: 60, height: 10 },
      { type: 'grid', columns: 2, rows: 1, columnGap: 0 },
      {},
      [text('t', 'x'.repeat(40), { width: 'auto', height: 'auto' })]
    );
    // Cells are 30 wide: the natural 40 is clamped to the cell.
    expect(rect(lay(grid), 't')[2]).toBe(30);
  });

  test('6: text is measured in terminal columns', () => {
    // 世界 is 4 columns wide but 2 UTF-16 units.
    expect(rect(lay(column({}, [text('t', '世界世界世界')])), 't')[2]).toBe(12);
    expect(rect(lay(column({}, [text('t', 'café café ok')])), 't')[2]).toBe(12);
  });

  test('a size the parent resolved is final', () => {
    const inner = node(
      'b',
      'Box',
      { width: 20, height: 'auto' },
      { type: 'flexbox', direction: 'column' },
      { border: true },
      [text('l1', 'one'), text('l2', 'two')]
    );
    const e = lay(column({ gap: 1 }, [inner, text('after', 'after')]));
    const [, by, , bh] = rect(e, 'b');
    expect(bh).toBe(4); // 2 lines and the border
    expect(rect(e, 'after')[1]).toBe(by + bh + 1);
    expect(rect(e, 'l2')[1]).toBe(2); // inside the border, below l1
  });

  test("a Text's height follows its wrapped lines", () => {
    expect(rect(lay(column({}, [text('t', 'aaa bbb ccc ddd', { width: 7 })])), 't')).toEqual([
      0, 0, 7, 2,
    ]);
  });

  test('a Text\'s height is the lines drawn: an empty one shows "Text"', () => {
    // Two columns: the placeholder "Text" is drawn as "Te" and "xt".
    expect(rect(lay(column({}, [text('t', '', { width: 2 })])), 't')).toEqual([0, 0, 2, 2]);
    const drawn = render(design(column({}, [text('t', '', { width: 2 })])), {
      width: 60,
      height: 20,
      responsive: false,
    });
    expect(toText(drawn.buffer).split('\n').slice(0, 2)).toEqual([
      'Te' + ' '.repeat(58),
      'xt' + ' '.repeat(58),
    ]);
  });

  test('a Text, Checkbox, Radio or Toggle with no width is as wide as it draws', () => {
    // They were 20 wide (cutting longer labels) and a Text at least 10.
    const ctl = (id: string, type: string, props: Json) => node(id, type, props, {}, {});
    const kids = [
      text('t', 'hello'),
      text('u', 'ᅟXYZ'), // U+115F: 2 cells to the renderer, 0 to string-width
      ctl('c', 'Checkbox', { label: 'Check for update' }),
      ctl('d', 'Checkbox', {
        label: 'Mine',
        checkedIcon: '██',
        checked: true,
        showBrackets: false,
      }),
      ctl('r', 'Radio', { label: 'Option one' }),
      ctl('g', 'Toggle', { label: 'Dark mode', checked: true }),
      ctl('h', 'Toggle', {}),
    ];
    const tree = column({}, kids);
    const e = lay(tree);
    const want: Record<string, [number, string]> = {
      t: [5, 'hello'],
      u: [5, 'ᅟXYZ'],
      c: [20, '[ ] Check for update'],
      d: [7, '██ Mine'],
      r: [14, '(○) Option one'],
      g: [14, '[ ●] Dark mode'],
      h: [11, '[● ] Toggle'],
    };
    const rows = toText(render(design(tree), { width: 60, height: 20 }).buffer).split('\n');
    kids.forEach((k, i) => {
      const [w, line] = want[k.id];
      expect(rect(e, k.id)[2], k.id).toBe(w);
      expect(rows[i].trimEnd(), k.id).toBe(line);
    });
  });

  test('align places children across the whole Box when it does not wrap', () => {
    // A column 60 wide: "Hi" is 2 wide, centred at 29; the wider Text at 24.
    // Both used to be centred across the widest child.
    const c = lay(column({ align: 'center' }, [text('a', 'Hi'), text('b', 'Hello world!')]));
    expect(rect(c, 'a')).toEqual([29, 0, 2, 1]);
    expect(rect(c, 'b')).toEqual([24, 1, 12, 1]);
    expect(rect(lay(column({ align: 'end' }, [text('a', 'Hi')])), 'a')[0]).toBe(58);
    // A row 20 deep: end puts a one-line Text on the last row.
    expect(rect(lay(column({ direction: 'row', align: 'end' }, [text('a', 'Hi')])), 'a')[1]).toBe(
      19
    );
    // Wrapped lines are still as deep as their deepest child.
    const w = lay(
      column({ direction: 'row', wrap: true, align: 'center' }, [
        text('s', 'Hi'),
        node('tall', 'Box', { width: 4, height: 3 }, { type: 'none' }, {}),
      ])
    );
    expect(rect(w, 's')[1]).toBe(1);
  });

  test('overflow is measured inside the border', () => {
    // 19 rows fit in the 20-row box but not inside its 18-row border.
    const e = lay(column({}, [text('t', 'x', { height: 19 })], { border: true }));
    expect(e.getNodesWithWarnings()).toContain('t');
  });
});

const GOLDEN_DIR = join(__dirname, 'designs');
const GOLDEN_FILE = join(__dirname, 'fixed-golden.json');
const ids = (n: Json): string[] => [n.id as string, ...((n.children as Json[]) ?? []).flatMap(ids)];

if (process.env.UPDATE_GOLDEN) {
  const out: Record<string, { boxes: Record<string, number[]>; warnings: string[] }> = {};
  for (const file of readdirSync(GOLDEN_DIR)
    .filter((f) => f.endsWith('.tui'))
    .sort()) {
    const design = JSON.parse(readFileSync(join(GOLDEN_DIR, file), 'utf8'));
    const e = lay(design.tree);
    const boxes: Record<string, number[]> = {};
    for (const id of ids(design.tree)) if (e.getLayout(id)) boxes[id] = rect(e, id);
    out[file.replace(/\.tui$/, '')] = { boxes, warnings: [...e.getNodesWithWarnings()].sort() };
  }
  writeFileSync(GOLDEN_FILE, JSON.stringify(out, null, 2) + '\n');
}

describe('the sample designs match the golden boxes', () => {
  const dir = GOLDEN_DIR;
  const golden = JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) as Record<
    string,
    { boxes: Record<string, number[]>; warnings: string[] }
  >;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.tui'))) {
    const name = file.replace(/\.tui$/, '');
    test(name, () => {
      const design = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      const e = lay(design.tree);
      const want = golden[name];
      const got: Record<string, number[]> = {};
      for (const id of Object.keys(want.boxes)) got[id] = rect(e, id);
      expect(got).toEqual(want.boxes);
      expect([...e.getNodesWithWarnings()].sort()).toEqual([...want.warnings].sort());
    });
  }
});
