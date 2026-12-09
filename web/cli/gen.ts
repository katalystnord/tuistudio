// The code generators (src/gen) as the command line and the MCP server use
// them: the Rust rewrite's `tuistudio_gen` interface (TARGETS as names,
// generate, gaps as text, support files written beside the code), with
// rustfmt and gofmt run as the Rust generators run them, when installed.
//
// The Rust rewrite has more targets than are ported here; asking for one of
// those says so, rather than calling it unknown.

import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import * as gen from '../src/gen';
import type { Design, RenderOptions } from '../src/core';
import { debugStr } from '../src/model/rust';
import { ioMessage, join } from './files';

/** Every target the Rust rewrite has, in its order. */
const RUST_TARGETS = [
  'ratatui',
  'bubbletea',
  'textual',
  'ink',
  'opentui',
  'blessed',
  'tview',
  'notcurses',
];

/** The targets this build can generate, in the Rust order. */
export const TARGETS: string[] = (gen.TARGETS as { id: string }[])
  .map((t) => t.id)
  .sort((a, b) => RUST_TARGETS.indexOf(a) - RUST_TARGETS.indexOf(b));

/** Why `target` cannot be generated, or undefined when it can. */
export function refuse(target: string): string | undefined {
  if (TARGETS.includes(target)) return undefined;
  if (RUST_TARGETS.includes(target)) {
    return `the ${target} generator is not ported to this build yet; use one of ${TARGETS.join(', ')}`;
  }
  return `unknown target ${debugStr(target)}; use one of ${TARGETS.join(', ')}`;
}

function run(cmd: string, args: string[], code: string, cwd?: string): string {
  const out = spawnSync(cmd, args, { input: code, cwd, encoding: 'utf8', maxBuffer: 1 << 28 });
  return out.status === 0 && out.stdout ? out.stdout : code;
}

/** rustfmt (from the temporary folder, so no project's rustfmt.toml applies) and gofmt. */
const format = (language: 'rust' | 'go', code: string) =>
  language === 'rust'
    ? run('rustfmt', ['--edition', '2024'], code, tmpdir())
    : run('gofmt', [], code);

export function generate(
  target: string,
  design: Design,
  opts: RenderOptions,
  name: string,
  pkg: string,
  source: string
): string {
  const why = refuse(target);
  if (why) throw new Error(why);
  return gen.generate(target, design, opts, name, pkg, source, format);
}

/** What `target` cannot draw as designed, one line each. */
export function gaps(target: string, design: Design, opts: RenderOptions): string[] {
  return gen.gaps(target, design, opts).map(gen.gapText);
}

/** The files the code needs beside it, as [file name, contents]. */
export function supportFiles(target: string, pkg: string): [string, string][] {
  return gen.supportFiles(target, pkg);
}

/** The support files written into `dir`, each only when it differs from what is there; returns the paths written. */
export function writeSupportFiles(target: string, pkg: string, dir: string): string[] {
  const wrote: string[] = [];
  for (const [name, text] of supportFiles(target, pkg)) {
    const path = join(dir, name);
    let old: string | undefined;
    try {
      old = readFileSync(path, 'utf8');
    } catch {
      old = undefined;
    }
    if (old !== text) {
      try {
        writeFileSync(path, text);
      } catch (e) {
        throw new Error(`${path}: ${ioMessage(e)}`);
      }
      wrote.push(path);
    }
  }
  return wrote;
}
