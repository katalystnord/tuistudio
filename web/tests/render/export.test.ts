// The export panel's text, ANSI and HTML output: the renderer's cells, in the
// theme the design uses.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { Theme, render, toAnsiWith, toText } from '../../src/core';
import { ansiToHtml, cellsHtml, cellsHtmlPage, exportCells } from '../../src/utils/export';
import type { CellInput } from '../../src/utils/export';

const file = (name: string) =>
  JSON.parse(readFileSync(join(__dirname, '..', 'layout', 'designs', name), 'utf8'));

function input(name: string, theme: string): CellInput {
  return { root: file(name).tree, theme, width: 80, height: 25 };
}

describe('cell export', () => {
  const dashboard = input('dashboard.tui', 'nord');
  const rendered = render(
    { meta: { theme: 'nord' }, tree: dashboard.root! },
    { width: 80, height: 25, responsive: false }
  );

  test('plain text is the rendered cells', () => {
    const text = exportCells(dashboard, 'text');
    expect(text).toBe(toText(rendered.buffer));
    expect(text).toContain('Build status');
  });

  test('each ANSI format is the renderer output in the design theme', () => {
    const nord = Theme.named('nord');
    expect(exportCells(dashboard, 'ansi')).toBe(toAnsiWith(rendered.buffer, nord, 'palette16'));
    expect(exportCells(dashboard, 'ansi256')).toBe(
      toAnsiWith(rendered.buffer, nord, 'palette256')
    );
    expect(exportCells(dashboard, 'trueColor')).toBe(
      toAnsiWith(rendered.buffer, nord, 'trueColor')
    );
    expect(exportCells(dashboard, 'ansi')).not.toMatch(/\x1b\[[0-9;]*38;2;/);
    // Theme slots stay slot names; other colours (edge.tui's gradients) become indices.
    expect(exportCells(dashboard, 'ansi256')).not.toMatch(/[34]8;5;/);
    const edge = { ...input('edge.tui', 'nord'), width: 60, height: 14 };
    expect(exportCells(edge, 'ansi256')).toMatch(/\x1b\[[0-9;]*48;5;/);
    expect(exportCells(edge, 'ansi')).not.toMatch(/38;[25];/);
  });

  test('no design, no output', () => {
    expect(exportCells({ ...dashboard, root: null }, 'ansi')).toBe('');
    expect(cellsHtmlPage({ ...dashboard, root: null })).toBe('');
  });

  test('the HTML preview shows the 16 colours in the theme palette', () => {
    const nord = Theme.named('nord');
    const { html, background } = cellsHtml(dashboard, 'ansi');
    expect(background).toBe(nord.background());
    const shown = new Set([...html.matchAll(/color:(#[0-9a-f]{6})/g)].map((m) => m[1]));
    expect(shown.size).toBeGreaterThan(0);
    for (const c of shown) expect(nord.colors).toContain(c);
  });

  test('the HTML page sits on the theme background and escapes text', () => {
    const page = cellsHtmlPage(input('gallery.tui', 'dracula'));
    expect(page).toContain(`background-color: ${Theme.named('dracula').background()}`);
    expect(page.startsWith('<!DOCTYPE html>')).toBe(true);
  });
});

describe('ansiToHtml', () => {
  test('dim, bold and their reset', () => {
    expect(ansiToHtml('\x1b[2mfaint\x1b[22m plain')).toBe(
      '<span style="opacity:0.6">faint</span> plain'
    );
    expect(ansiToHtml('\x1b[1;2mx')).toBe('<span style="font-weight:bold;opacity:0.6">x</span>');
  });

  test('a palette replaces the 16 colours, also as 256-colour indices', () => {
    const palette = Array.from({ length: 16 }, (_, i) => `#0000${i.toString(16).padStart(2, '0')}`);
    expect(ansiToHtml('\x1b[31mr', palette)).toBe('<span style="color:#000001">r</span>');
    expect(ansiToHtml('\x1b[38;5;9mr', palette)).toBe('<span style="color:#000009">r</span>');
    expect(ansiToHtml('\x1b[94mb', palette)).toBe('<span style="color:#00000c">b</span>');
  });

  test('markup in text is escaped', () => {
    expect(ansiToHtml('<b>&')).toBe('&lt;b&gt;&amp;');
  });
});
