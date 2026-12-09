// The canvas paints exactly the renderer's cells: paintCells draws into a
// recording context and tests/canvas/check.ts compares every cell with the
// Buffer, font-independently (see there for what is checked). Over every
// sample design, several themes, and cell sizes for zoom 1, a fractional zoom
// on a 2x screen and a small zoom; plus a made-up buffer with every box
// drawing character, every modifier and wide characters.
//
// scripts/check-canvas.mjs runs the same check on the editor's real canvas in
// the browser.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { Buffer, Modifier, Style, Theme, kit, render } from '../../src/core';
import { CELL_FONT_FAMILY, paintCells } from '../../src/components/editor/canvas/paintCells';
import { Recorder, armsFromName, checkPaint, type CheckMetrics } from './check';

const DESIGNS = join(__dirname, '..', 'layout', 'designs');
const designs = readdirSync(DESIGNS).filter((f) => f.endsWith('.tui'));

const SIZES: [string, CheckMetrics][] = [
  ['zoom 1', { cellWidth: 8, cellHeight: 16 }],
  ['zoom 1.37 at 2x', { cellWidth: 8 * 1.37 * 2, cellHeight: 16 * 1.37 * 2 }],
  ['zoom 0.5', { cellWidth: 4, cellHeight: 8 }],
];

function paint(buf: Buffer, theme: Theme, m: CheckMetrics): Recorder {
  const r = new Recorder();
  paintCells(r, buf, theme, { ...m, fontFamily: CELL_FONT_FAMILY });
  return r;
}

describe('the Unicode names give the arms', () => {
  test.each([
    ['BOX DRAWINGS LIGHT HORIZONTAL', { left: 'light', right: 'light' }],
    ['BOX DRAWINGS LIGHT DOWN AND RIGHT', { down: 'light', right: 'light' }],
    ['BOX DRAWINGS UP HEAVY AND RIGHT DOWN LIGHT', { up: 'heavy', right: 'light', down: 'light' }],
    ['BOX DRAWINGS DOWN SINGLE AND RIGHT DOUBLE', { down: 'light', right: 'double' }],
    [
      'BOX DRAWINGS DOUBLE DOWN AND HORIZONTAL',
      { down: 'double', left: 'double', right: 'double' },
    ],
    ['BOX DRAWINGS LIGHT UP AND HEAVY DOWN', { up: 'light', down: 'heavy' }],
    ['BOX DRAWINGS LIGHT ARC DOWN AND RIGHT', { down: 'light', right: 'light' }],
    ['BOX DRAWINGS HEAVY LEFT', { left: 'heavy' }],
  ])('%s', (name, arms) => {
    expect(armsFromName(name)).toEqual(arms);
  });
});

describe('every sample design paints its cells', () => {
  for (const file of designs) {
    for (const themeName of ['dracula', 'solarized-light', 'default']) {
      for (const [label, m] of SIZES) {
        test(`${file}, ${themeName}, ${label}`, () => {
          const design = JSON.parse(readFileSync(join(DESIGNS, file), 'utf8'));
          design.meta = { ...(design.meta ?? {}), theme: themeName };
          const { buffer } = render(design, { width: 80, height: 25, responsive: false });
          const theme = Theme.named(themeName);
          expect(checkPaint(paint(buffer, theme, m).calls, buffer, theme, m)).toEqual([]);
        });
      }
    }
  }
});

/** Every box drawing and block character, each between neighbours that join it, every modifier, wide characters. */
function madeUp(): Buffer {
  const width = 40;
  const buf = Buffer.empty({ x: 0, y: 0, width, height: 24 });
  const clip = { x: 0, y: 0, w: width, h: 24 };
  const put = (x: number, y: number, s: string, st = Style.new()) =>
    kit.put(buf, buf.area, x, y, s, st, clip);
  // The 160 characters, 32 to a row, on every other row, and each joined by
  // a cross on its left and right and below.
  for (let i = 0; i < 160; i++) {
    const ch = String.fromCodePoint(0x2500 + i);
    const x = 2 + (i % 32);
    const y = 1 + Math.floor(i / 32) * 3;
    put(
      x,
      y,
      ch,
      Style.new()
        .withFg('#ff5555')
        .withBg(i % 3 ? '#112233' : '#000000')
    );
    put(x, y + 1, i % 2 ? '┼' : '╬');
  }
  const mods: [string, number][] = [
    ['B', Modifier.BOLD],
    ['D', Modifier.DIM],
    ['I', Modifier.ITALIC],
    ['U', Modifier.UNDERLINED],
    ['R', Modifier.REVERSED],
    ['X', Modifier.CROSSED_OUT],
    ['H', Modifier.HIDDEN],
    [
      'A',
      Modifier.BOLD | Modifier.ITALIC | Modifier.UNDERLINED | Modifier.CROSSED_OUT | Modifier.DIM,
    ],
    ['V', Modifier.REVERSED | Modifier.DIM | Modifier.UNDERLINED],
  ];
  mods.forEach(([label, m], i) => {
    put(1 + i * 4, 17, `${label}x─`, Style.new().withModifier(m));
    put(1 + i * 4, 18, `${label} █`, Style.new().withFg('#50fa7b').withModifier(m));
  });
  // Wide characters, one over a coloured box, so its two cells' backgrounds
  // differ in the buffer; a terminal shows the first cell's across both.
  for (let x = 0; x < 12; x++) put(x, 20, ' ', Style.new().withBg('#334455'));
  put(1, 20, '世界 ok', Style.new().withFg('#f1fa8c'));
  put(
    1,
    21,
    '日本語x',
    Style.new().withFg('#8be9fd').withBg('#44475a').withModifier(Modifier.UNDERLINED)
  );
  // A combining accent on a cell.
  put(1, 22, 'é ü', Style.new());
  return buf;
}

describe('a made-up buffer with every box character and modifier', () => {
  const buf = madeUp();
  for (const themeName of ['dracula', 'solarized-light']) {
    for (const [label, m] of SIZES) {
      test(`${themeName}, ${label}`, () => {
        const theme = Theme.named(themeName);
        expect(checkPaint(paint(buf, theme, m).calls, buf, theme, m, 50)).toEqual([]);
      });
    }
  }
});
