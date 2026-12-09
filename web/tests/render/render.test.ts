// The cell renderer: every cell of every sample design (symbol, colours,
// modifiers) must equal cells-golden.json. That file was first written by the
// Rust rewrite's renderer (2026-12-09), which this one matched cell for cell;
// the Rust rewrite is gone and this renderer owns the file now. After a
// deliberate change to how something draws, rewrite it and review the diff:
//   UPDATE_GOLDEN=1 npx vitest run tests/render/render.test.ts
// Plus the Rust renderer's own unit tests, ported, and cases the designs do
// not reach.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  Buffer,
  Exec,
  Gradient,
  Modifier,
  Style,
  THEMES,
  Theme,
  charWidth,
  contains,
  kit,
  render,
  toAnsi,
  toText,
  type Design,
  type Op,
} from '../../src/core';
import { THEMES as STORE_THEMES } from '../../src/stores/themeStore';

type GoldenCell = [string, string | null, string | null, string];
type Golden = Record<string, { width: number; height: number; rows: GoldenCell[][] }>;

const MODS: [number, string][] = [
  [Modifier.BOLD, 'bold'],
  [Modifier.DIM, 'dim'],
  [Modifier.ITALIC, 'italic'],
  [Modifier.UNDERLINED, 'underlined'],
  [Modifier.REVERSED, 'reversed'],
  [Modifier.CROSSED_OUT, 'crossed'],
];

/** A buffer's cells in the golden file's shape. */
function dump(buf: Buffer): GoldenCell[][] {
  const rows: GoldenCell[][] = [];
  for (let y = 0; y < buf.area.height; y++) {
    const row: GoldenCell[] = [];
    for (let x = 0; x < buf.area.width; x++) {
      const c = buf.get(x, y);
      const mods = MODS.filter(([m]) => contains(c.modifier, m)).map(([, n]) => n);
      row.push([c.symbol, c.fg ?? null, c.bg ?? null, mods.join(',')]);
    }
    rows.push(row);
  }
  return rows;
}

const rowText = (row: GoldenCell[]) => row.map((c) => c[0]).join('');

/** A readable account of where two dumps differ, or '' when they do not. */
function differences(name: string, got: GoldenCell[][], want: GoldenCell[][]): string {
  const out: string[] = [];
  let shown = 0;
  for (let y = 0; y < want.length; y++) {
    const cells: string[] = [];
    for (let x = 0; x < want[y].length; x++) {
      const g = got[y]?.[x];
      const w = want[y][x];
      if (JSON.stringify(g) !== JSON.stringify(w)) {
        cells.push(`  (${x}, ${y}): got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`);
      }
    }
    if (cells.length > 0 && shown < 5) {
      shown++;
      out.push(`row ${y}:`, `  got  |${rowText(got[y] ?? [])}|`, `  want |${rowText(want[y])}|`);
      out.push(...cells.slice(0, 6));
      if (cells.length > 6) out.push(`  ... and ${cells.length - 6} more cells`);
    }
  }
  return out.length === 0 ? '' : `${name}: cells differ\n${out.join('\n')}`;
}

const dir = join(__dirname, '..', 'layout', 'designs');
const GOLDEN_FILE = join(__dirname, 'cells-golden.json');
const load = (name: string) => JSON.parse(readFileSync(join(dir, `${name}.tui`), 'utf8')) as Design;
if (process.env.UPDATE_GOLDEN) {
  // The same designs at the same sizes, drawn by this renderer.
  const old = JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) as Golden;
  const out: Golden = {};
  for (const [name, { width, height }] of Object.entries(old)) {
    const r = render(load(name), { width, height, responsive: false });
    out[name] = { width, height, rows: dump(r.buffer) };
  }
  writeFileSync(GOLDEN_FILE, JSON.stringify(out));
}
const golden = JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) as Golden;

describe('every cell of the sample designs matches the golden cells', () => {
  for (const [name, want] of Object.entries(golden)) {
    test(name, () => {
      const r = render(load(name), { width: want.width, height: want.height, responsive: false });
      expect(differences(name, dump(r.buffer), want.rows)).toBe('');
    });
  }
});

/** One `put` into a fresh buffer of `w` x 1. */
function putRow(text: string, w: number, clip = { x: 0, y: 0, w, h: 1 }, x = 0): string[] {
  const buf = Buffer.empty({ x: 0, y: 0, width: w, height: 1 });
  new Exec(buf).run({ op: 'put', x, y: 0, text, style: Style.new(), clip });
  return Array.from({ length: w }, (_, i) => buf.get(i, 0).symbol);
}

describe('cells', () => {
  test('a fill is opaque even to colours', () => {
    const buf = Buffer.empty({ x: 0, y: 0, width: 3, height: 1 });
    buf
      .get(1, 0)
      .setSymbol('x')
      .setStyle(Style.new().withFg('#ff0000').withModifier(Modifier.BOLD));
    const area = { x: 0, y: 0, w: 3, h: 1 };
    new Exec(buf).run({ op: 'fill', area, style: Style.new().withBg('#0000ff') });
    const c = buf.get(1, 0);
    expect([c.symbol, c.fg, c.bg, c.modifier]).toEqual([' ', undefined, '#0000ff', 0]);
  });

  test('a combining mark joins the cell before it', () => {
    // "cafe" with U+0301, then a control character, then "x".
    expect(putRow('café\u0007x', 6)).toEqual(['c', 'a', 'f', 'é', 'x', ' ']);
    // A mark whose cell is clipped goes with it, not onto another cell.
    expect(putRow('ab́', 3, { x: 0, y: 0, w: 1, h: 1 })).toEqual(['a', ' ', ' ']);
  });

  test('a wide character takes two cells and is left out when it does not fit whole', () => {
    const buf = Buffer.empty({ x: 0, y: 0, width: 5, height: 1 });
    buf.get(1, 0).setSymbol('q').setStyle(Style.new().withBg('#00ff00'));
    const style = Style.new().withFg('#ff0000');
    new Exec(buf).run({
      op: 'put',
      x: 0,
      y: 0,
      text: '世界',
      style,
      clip: { x: 0, y: 0, w: 3, h: 1 },
    });
    // The cell after a wide character is reset, then styled.
    const second = buf.get(1, 0);
    expect([second.symbol, second.fg, second.bg]).toEqual([' ', '#ff0000', undefined]);
    expect(buf.get(0, 0).symbol).toBe('世');
    // 界 would reach past the clip, so it is not drawn.
    expect(buf.get(2, 0).symbol).toBe(' ');
    expect(toText(buf)).toBe('世   \n');
  });

  test('text stops at the right edge of the canvas', () => {
    expect(putRow('abcdef', 4, { x: 0, y: 0, w: 99, h: 1 }, 1)).toEqual([' ', 'a', 'b', 'c']);
  });

  test('a style patches a cell: colours only when given, modifiers added then removed', () => {
    const buf = Buffer.empty({ x: 0, y: 0, width: 1, height: 1 });
    const c = buf.get(0, 0);
    c.setStyle(
      Style.new()
        .withFg('#111111')
        .withBg('#222222')
        .withModifier(Modifier.BOLD | Modifier.ITALIC)
    );
    c.setStyle(Style.new().withFg('#333333').withoutModifier(Modifier.BOLD));
    expect([c.fg, c.bg, c.modifier]).toEqual(['#333333', '#222222', Modifier.ITALIC]);
  });

  test('character widths follow unicode-width', () => {
    expect(charWidth('a')).toBe(1);
    expect(charWidth('\u0007')).toBeUndefined();
    expect(charWidth('\u0085')).toBeUndefined();
    expect(charWidth('世')).toBe(2);
    expect(charWidth('́')).toBe(0);
    // Where string-width disagrees.
    expect(charWidth('ᅡ')).toBe(0);
    expect(charWidth('\u{1f1e6}')).toBe(1);
    expect(charWidth('៘')).toBe(3);
  });
});

describe('borders', () => {
  const border = (over: Record<string, unknown>, w = 5, h = 3) => {
    const buf = Buffer.empty({ x: 0, y: 0, width: w, height: h });
    const single = { h: '─', v: '│', tl: '┌', tr: '┐', bl: '└', br: '┘' };
    const op: Op = {
      op: 'border',
      border: {
        area: { x: 0, y: 0, w, h },
        style: Style.new(),
        main: single,
        sides: [single, single, single, single],
        show: [true, true, true, true],
        corners: true,
        ...over,
      },
    };
    new Exec(buf).run(op);
    return toText(buf);
  };

  test('hidden sides and no corners', () => {
    expect(border({})).toBe('┌───┐\n│   │\n└───┘\n');
    expect(border({ show: [true, false, true, true] })).toBe('┌────\n│    \n└────\n');
    expect(border({ show: [false, true, true, true] })).toBe('│   │\n│   │\n└───┘\n');
    expect(border({ corners: false })).toBe('─────\n│   │\n─────\n');
  });

  test('a title is bold and centred in the top border', () => {
    expect(border({ title: 'Hi' }, 10, 3)).toBe('┌── Hi ──┐\n│        │\n└────────┘\n');
    // Too narrow for a title: none.
    expect(border({ title: 'Hi' }, 6, 3)).toBe('┌────┐\n│    │\n└────┘\n');
  });
});

describe('gradients', () => {
  test('interpolate between stops', () => {
    const g = new Gradient(90, [
      [0, [0, 0, 0]],
      [100, [255, 255, 255]],
    ]);
    expect(g.at(0)).toEqual([0, 0, 0]);
    expect(g.at(0.5)).toEqual([128, 128, 128]);
    expect(g.at(1)).toEqual([255, 255, 255]);
  });

  test('run across, down and back by angle', () => {
    const stops: [number, [number, number, number]][] = [
      [0, [0, 0, 0]],
      [100, [200, 0, 0]],
    ];
    const a = { x: 0, y: 0, w: 3, h: 3 };
    const red = (angle: number, x: number, y: number) =>
      new Gradient(angle, stops).colorAt(a, x, y)[0];
    expect([red(0, 2, 0), red(0, 0, 2)]).toEqual([0, 200]); // down
    expect([red(180, 0, 0), red(180, 0, 2)]).toEqual([200, 0]); // up
    expect([red(90, 0, 0), red(90, 2, 0)]).toEqual([0, 200]); // across
    expect([red(270, 0, 0), red(270, 2, 0)]).toEqual([200, 0]); // back
    expect(red(-90, 0, 0)).toBe(200);
  });
});

describe('themes', () => {
  test('resolve names, hex and unknown themes', () => {
    const t = Theme.named('nord');
    expect(t.color('red')).toBe('#bf616a');
    expect(t.color('#0f0')).toBe('#00ff00');
    expect(t.color('#ABCDEF')).toBe('#abcdef');
    expect(t.color('chartreuse')).toBeUndefined();
    expect(Theme.named('nope').color('red')).toBe(Theme.named('dracula').color('red'));
    expect(Theme.named('constructor').color('red')).toBe(Theme.named('dracula').color('red'));
    expect(Object.keys(THEMES)).toHaveLength(10);
  });

  test('the editor store uses the same table', () => {
    expect(STORE_THEMES).toBe(THEMES);
  });
});

describe('text and ANSI output', () => {
  test('ANSI output starts each change of style afresh', () => {
    const buf = Buffer.empty({ x: 0, y: 0, width: 3, height: 1 });
    buf
      .get(0, 0)
      .setSymbol('a')
      .setStyle(Style.new().withFg('#ff5555').withModifier(Modifier.BOLD));
    buf
      .get(1, 0)
      .setSymbol('b')
      .setStyle(Style.new().withFg('#ff5555').withModifier(Modifier.BOLD));
    expect(toAnsi(buf)).toBe('\x1b[0m\x1b[1;38;2;255;85;85mab\x1b[0m \x1b[0m\n');
  });

  test('the kit draws relative to the area', () => {
    const buf = Buffer.empty({ x: 0, y: 0, width: 4, height: 1 });
    const l = new kit.Lines([[['hi', Style.new()]]], 'end', 'start', 'start');
    l.draw(buf, buf.area, { x: 0, y: 0, w: 4, h: 1 });
    expect(toText(buf)).toBe('  hi\n');
  });
});
