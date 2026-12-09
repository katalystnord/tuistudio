// Code generators: a design as source code for a TUI framework, first ported
// from the Rust rewrite's crates/gen. Headless: no React, DOM or stores.
//
// Each generator writes the drawing steps the core renderer runs (`drawList`)
// as the framework's own calls, so the program draws what the editor shows.
// tests/gen/ proves it: every sample design's program is compiled, run in a
// pseudo-terminal and compared cell by cell with `render`;
// tests/gen/golden.test.ts keeps each target's output byte for byte.

import type { Design, RenderOptions } from '../core';
import * as blessed from './blessed';
import * as bubbletea from './bubbletea';
import type { Formatter } from './format';
import { KIT_FILE, kitFile } from './goKit';
import * as ink from './ink';
import * as notcurses from './notcurses';
import * as opentui from './opentui';
import * as ratatui from './ratatui';
import * as textual from './textual';
import * as tview from './tview';

export type { Formatter } from './format';
export { gaps, gapText, type Gap } from './gaps';
export { runs, type Look, type Run } from './cells';
export { KIT_FILE } from './goKit';
export { structName } from './ratatui';
export { typeName } from './bubbletea';
export { snake as cSnake } from './notcurses';
export { pascal } from './text';

/** What to generate: the design, at a canvas size, and its names. */
export interface Job {
  design: Design;
  opts: RenderOptions;
  /** The design's name for generated identifiers, usually its file name without `.tui`. */
  name: string;
  /** The Go package, for Bubble Tea and tview. */
  pkg: string;
  /** The design file, named in the header. */
  source: string;
  /** Lays the code out as rustfmt or gofmt would; the other targets ignore it. */
  format?: Formatter;
}

export interface Target {
  /** The name the CLI and MCP server use. */
  id: 'ratatui' | 'bubbletea' | 'textual' | 'ink' | 'opentui' | 'blessed' | 'tview' | 'notcurses';
  label: string;
  language: string;
  /** With the dot. */
  extension: string;
  generate(job: Job): string;
  /**
   * Files the code needs beside it, as [file name, contents], the same for
   * every design: the Go kit for Bubble Tea.
   */
  support?(pkg: string): [string, string][];
}

/** The targets `generate` knows, in the order the CLI lists them. */
export const TARGETS: Target[] = [
  {
    id: 'ratatui',
    label: 'Ratatui',
    language: 'Rust',
    extension: '.rs',
    generate: (j) => ratatui.module(j.design, j.opts, j.source, j.format),
  },
  {
    id: 'bubbletea',
    label: 'Bubble Tea',
    language: 'Go',
    extension: '.go',
    generate: (j) => bubbletea.file(j.design, j.opts, j.pkg, j.name, j.source, j.format),
    support: (pkg) => [[KIT_FILE, kitFile(pkg)]],
  },
  {
    id: 'textual',
    label: 'Textual',
    language: 'Python',
    extension: '.py',
    generate: (j) => textual.module(j.design, j.opts, j.name, j.source),
  },
  {
    id: 'ink',
    label: 'Ink',
    language: 'TypeScript',
    extension: '.tsx',
    generate: (j) => ink.module(j.design, j.opts, j.name, j.source),
  },
  {
    id: 'opentui',
    label: 'OpenTUI',
    language: 'TypeScript',
    extension: '.ts',
    generate: (j) => opentui.module(j.design, j.opts, j.name, j.source),
  },
  {
    id: 'blessed',
    label: 'Blessed',
    language: 'JavaScript',
    extension: '.js',
    generate: (j) => blessed.module(j.design, j.opts, j.name, j.source),
  },
  {
    id: 'tview',
    label: 'tview',
    language: 'Go',
    extension: '.go',
    generate: (j) => tview.file(j.design, j.opts, j.pkg, j.name, j.source),
  },
  {
    id: 'notcurses',
    label: 'notcurses',
    language: 'C',
    extension: '.h',
    generate: (j) => notcurses.header(j.design, j.opts, j.name, j.source),
  },
];

function target(id: string): Target {
  const t = TARGETS.find((t) => t.id === id);
  if (t) return t;
  throw new Error(
    `unknown target ${JSON.stringify(id)}; use one of ${TARGETS.map((t) => t.id).join(', ')}`
  );
}

/**
 * The source code for `target`. `name` is the design's name for generated
 * identifiers (usually its file name without `.tui`), `pkg` the Go package
 * for Bubble Tea and tview, `source` the design file named in the header.
 * `format` lays the code out as rustfmt or gofmt would (the Rust generators
 * run them when installed); without it the code is as written. The other
 * targets are written already laid out (Textual as ruff format would) and
 * ignore it.
 */
export function generate(
  id: string,
  design: Design,
  opts: RenderOptions,
  name: string,
  pkg: string,
  source: string,
  format?: Formatter
): string {
  return target(id).generate({ design, opts, name, pkg, source, format });
}

/**
 * Files a target's code needs beside it, as [file name, contents]: the Go kit
 * for Bubble Tea. The same for every design, so writing it again for another
 * design changes nothing. (tview's code draws with tcell alone.)
 */
export function supportFiles(id: string, pkg: string): [string, string][] {
  return TARGETS.find((t) => t.id === id)?.support?.(pkg) ?? [];
}
