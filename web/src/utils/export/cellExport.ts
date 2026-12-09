// Text, ANSI and HTML export of the design: the core renderer's cells, the
// same ones the canvas paints and the generated code draws.

import { Theme, render, toAnsiWith, toText, type AnsiColorMode, type Buffer } from '../../core';
import type { ComponentNode } from '../../types';
import { ansiToHtml } from './ansiHtml';

export type CellFormat = 'text' | 'ansi' | 'ansi256' | 'trueColor';

const MODES: Record<Exclude<CellFormat, 'text'>, AnsiColorMode> = {
  ansi: 'palette16',
  ansi256: 'palette256',
  trueColor: 'trueColor',
};

export interface CellInput {
  root: ComponentNode | null;
  theme: string;
  width: number;
  height: number;
  responsive?: boolean;
}

function cells(input: CellInput): { buffer: Buffer; theme: Theme } | null {
  if (!input.root) return null;
  const { buffer } = render(
    { meta: { theme: input.theme }, tree: input.root },
    { width: input.width, height: input.height, responsive: input.responsive ?? false }
  );
  return { buffer, theme: Theme.named(input.theme) };
}

/**
 * The design as plain text or with ANSI escapes. The 16-colour form names
 * the theme's ANSI slots, so it takes the colours of the terminal's own theme;
 * 256 and true colour carry the theme's colours.
 */
export function exportCells(input: CellInput, format: CellFormat): string {
  const c = cells(input);
  if (!c) return '';
  return format === 'text' ? toText(c.buffer) : toAnsiWith(c.buffer, c.theme, MODES[format]);
}

/** The ANSI export as HTML for previewing, the 16 colours shown in the theme's palette. */
export function cellsHtml(
  input: CellInput,
  format: CellFormat
): { html: string; background: string } {
  const theme = Theme.named(input.theme);
  const ansi = exportCells(input, format === 'text' ? 'trueColor' : format);
  return { html: ansiToHtml(ansi, theme.colors), background: theme.background() };
}

/** A standalone HTML page showing the design in true colour on the theme's background. */
export function cellsHtmlPage(input: CellInput): string {
  if (!input.root) return '';
  const { html, background } = cellsHtml(input, 'trueColor');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TUIStudio Export</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      background-color: #141414;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
    }
    .terminal {
      background-color: ${background};
      color: ${Theme.named(input.theme).foreground() ?? '#cccccc'};
      padding: 20px;
      line-height: 1;
      white-space: pre;
      font-family: 'JetBrains Mono', 'DejaVu Sans Mono', Menlo, Consolas, monospace;
      font-size: 14px;
      border-radius: 8px;
      border: 1px solid #333;
    }
  </style>
</head>
<body>
  <div class="terminal">${html}</div>
</body>
</html>`;
}
