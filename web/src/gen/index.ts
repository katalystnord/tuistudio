// Code generators: a design as source code for a TUI framework, ported from
// tuistudio-rs crates/gen (lib.rs). Headless: no React, DOM or stores.
//
// Each generator writes the drawing steps the core renderer runs (`drawList`)
// as the framework's own calls, so the program draws what the editor shows.
// tests/gen/ proves it: every sample design's program is compiled, run in a
// pseudo-terminal and compared cell by cell with `render`. The output equals
// the Rust generators' for the same design (tests/gen/golden.test.ts).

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
export { snake } from './notcurses';
export { pascal } from './text';

export interface Target {
  /** The name the Rust CLI and MCP server use. */
  id: 'ratatui' | 'bubbletea' | 'textual' | 'ink' | 'opentui' | 'blessed' | 'tview' | 'notcurses';
  label: string;
  language: string;
  /** With the dot. */
  extension: string;
}

/** The targets `generate` knows, in the Rust CLI's order. */
export const TARGETS: Target[] = [
  { id: 'ratatui', label: 'Ratatui', language: 'Rust', extension: '.rs' },
  { id: 'bubbletea', label: 'Bubble Tea', language: 'Go', extension: '.go' },
  { id: 'textual', label: 'Textual', language: 'Python', extension: '.py' },
  { id: 'ink', label: 'Ink', language: 'TypeScript', extension: '.tsx' },
  { id: 'opentui', label: 'OpenTUI', language: 'TypeScript', extension: '.ts' },
  { id: 'blessed', label: 'Blessed', language: 'JavaScript', extension: '.js' },
  { id: 'tview', label: 'tview', language: 'Go', extension: '.go' },
  { id: 'notcurses', label: 'notcurses', language: 'C', extension: '.h' },
];

/**
 * The source code for `target`. `name` is the design's name for generated
 * identifiers (usually its file name without `.tui`), `pkg` the Go package
 * for Bubble Tea and tview, `source` the design file named in the header.
 * `format` lays the code out as rustfmt or gofmt would (the Rust generators
 * run them when installed); without it the code is as written. The other
 * targets are written already laid out (Textual as ruff format would) and
 * ignore it, as in Rust.
 */
export function generate(
  target: string,
  design: Design,
  opts: RenderOptions,
  name: string,
  pkg: string,
  source: string,
  format?: Formatter
): string {
  switch (target) {
    case 'ratatui':
      return ratatui.module(design, opts, source, format);
    case 'bubbletea':
      return bubbletea.file(design, opts, pkg, name, source, format);
    case 'textual':
      return textual.module(design, opts, name, source);
    case 'ink':
      return ink.module(design, opts, name, source);
    case 'opentui':
      return opentui.module(design, opts, name, source);
    case 'blessed':
      return blessed.module(design, opts, name, source);
    case 'tview':
      return tview.file(design, opts, pkg, name, source);
    case 'notcurses':
      return notcurses.header(design, opts, name, source);
    default:
      throw new Error(
        `unknown target ${JSON.stringify(target)}; use one of ${TARGETS.map((t) => t.id).join(', ')}`
      );
  }
}

/**
 * Files a target's code needs beside it, as [file name, contents]: the Go kit
 * for Bubble Tea. The same for every design, so writing it again for another
 * design changes nothing. (tview's code draws with tcell alone.)
 */
export function supportFiles(target: string, pkg: string): [string, string][] {
  return target === 'bubbletea' ? [[KIT_FILE, kitFile(pkg)]] : [];
}
