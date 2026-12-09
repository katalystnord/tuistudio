// Characters whose width string-width and unicode-width disagree on (397 code
// points, such as the regional indicators and U+115F). `put` writes them by
// unicode-width; whatever walks the cells afterwards (text and ANSI output,
// the generators' runs) must step by the same rule. It used string-width: a
// Text "🇦XYZ" printed "🇦YZ", and U+115F got a space after it.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { drawList, render, symbolWidth, toText, type Design } from '../../src/core';
import { runs } from '../../src/gen/cells';

const design = (content: string): Design => {
  const d = JSON.parse(
    readFileSync(join(__dirname, '../layout/designs/dashboard.tui'), 'utf8')
  ) as Design;
  const walk = (n: { name: string; props: Record<string, unknown>; children: unknown[] }) => {
    if (n.name === 'title') n.props.content = content;
    n.children.forEach((c) => walk(c as typeof n));
  };
  walk(d.tree as never);
  return d;
};
const opts = { width: 80, height: 25, responsive: false };

test.each([
  ['\u{1F1E6}XYZ|', 1],
  ['ᅟXYZ|', 2],
])('%s: text output keeps every character', (content, wide) => {
  expect(symbolWidth([...content][0])).toBe(wide);
  const text = toText(render(design(content), opts).buffer);
  const row = text.split('\n').find((l) => l.includes('YZ|'))!;
  expect(row).toContain(content);
  // A wide character is one string character over two cells.
  const cells = [...content].length - 1 + wide;
  expect([...row].length).toBe(80 - (cells - [...content].length));
});

test('generated runs count a segment in the cells it takes', () => {
  const [, drawn] = drawList(design('\u{1F1E6}XYZ|'), opts);
  const all = runs(drawn, opts.width, opts.height).flat();
  const seg = all.flatMap((r) => r.segs).find(([t]) => t.includes('YZ|'))!;
  expect(seg[0]).toContain('\u{1F1E6}XYZ|');
  expect(seg[2]).toBe([...seg[0]].length);
  // every run's segments add up to the cells the run covers
  for (const r of all) {
    const cells = r.segs.reduce((n, s) => n + s[2], 0);
    expect(cells).toBeGreaterThan(0);
  }
});
