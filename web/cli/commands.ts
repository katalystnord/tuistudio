// What the `tuistudio` command and the MCP server do, once: each front end
// reads its own arguments (flags, or JSON tool arguments) and prints the
// result its own way, and calls these for the work. Errors are thrown as
// `Error`s whose message is what the user sees.

import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname } from 'node:path';
import {
  legend,
  render,
  screenSize,
  themeNames,
  toText,
  type Design,
  type RenderOptions,
} from '../src/core';
import {
  Ids,
  apply,
  check,
  lint,
  newDesign,
  nowIso,
  summary,
  type Issue,
  type Op,
} from '../src/model';
import { debugStr } from '../src/model/rust';
import { handlersInCode } from './code';
import { exists, ioMessage, load, parse, refuseDesignOutput, save } from './files';
import * as gen from './gen';

/**
 * The options before a size is given: a width or height of 0 is taken from
 * the design's Screen (`sized`).
 */
export const defaultOpts = (): RenderOptions => ({ width: 0, height: 0, responsive: false });

/** `opts` with a width or height of 0 taken from the design's Screen, or 80x25 without one. */
export function sized(design: Design, opts: RenderOptions): RenderOptions {
  const [w, h] = screenSize(design) ?? [80, 25];
  return { ...opts, width: opts.width || w, height: opts.height || h };
}

/** The design as text, and the legend of its components when `withLegend`. */
export function renderText(path: string, opts: RenderOptions, withLegend: boolean, shown = path) {
  const design = load(path, shown);
  const out = render(design, sized(design, opts));
  return toText(out.buffer) + (withLegend ? '\n' + legend(out.regions) : '');
}

export interface CheckReport {
  /** The options the design was checked at, its size resolved. */
  opts: RenderOptions;
  issues: Issue[];
  errors: number;
  warnings: number;
}

/**
 * Problems in the design, and with `code` (a folder), event handlers the
 * program's code does not define. `shown` names the file in messages.
 */
export function checkDesign(
  path: string,
  opts: RenderOptions,
  code?: { path: string; shown: string },
  shown = path
): CheckReport {
  const design = load(path, shown);
  const at = sized(design, opts);
  const extra = code === undefined ? [] : handlersInCode(design, code.path, code.shown);
  const issues = check(design, at, extra);
  const errors = issues.filter((i) => i.severity === 'error').length;
  return { opts: at, issues, errors, warnings: issues.length - errors };
}

/** A check's last line: "file: 1 error, 2 warnings at 80x25". */
export function checkLine(name: string, report: CheckReport, codeName?: string): string {
  const opts = report.opts;
  let line = `${name}: ${summary(report.issues)} at ${opts.width}x${opts.height}`;
  if (opts.responsive) line += ' responsive';
  if (codeName !== undefined) line += `, handlers checked in ${codeName}`;
  return line;
}

export interface Generated {
  code: string;
  /** Components the target cannot draw as designed, as "name (what)". */
  gaps: string[];
}

/**
 * The design at `path` as source code for `target`; from `text` when given
 * (the file's contents, already read).
 */
export function generateCode(
  target: string,
  path: string,
  opts: RenderOptions,
  pkg: string,
  shown = path,
  text?: string
): Generated {
  const why = gen.refuse(target);
  if (why) throw new Error(why);
  const design = text === undefined ? load(path, shown) : parse(text, shown);
  const source = basename(shown) || shown;
  const stem = basename(shown, extname(shown)) || 'design';
  return {
    code: gen.generate(target, design, sized(design, opts), stem, pkg, source),
    gaps: gen.gaps(target, design, sized(design, opts)),
  };
}

/** Writes generated code to `out`, never over a design. */
export function writeCode(out: string, code: string, shown = out): void {
  refuseDesignOutput(out);
  try {
    writeFileSync(out, code);
  } catch (e) {
    throw new Error(`${shown}: ${ioMessage(e)}`);
  }
}

export interface Edited {
  /** One line per operation done. */
  done: string[];
  /** "1 error, 2 warnings" when the saved design has problems (the edit added no error). */
  problems?: string;
}

/** Applies `ops` to the design and saves it, all or nothing. */
export function editDesign(path: string, ops: Op[], shown = path): Edited {
  const { design, done } = apply(load(path, shown), ops, Ids.now());
  (design.meta ??= {}).savedAt = nowIso();
  save(path, design, shown);
  // apply refuses errors the edit adds; ones already there are reported.
  const problems = lint(design);
  return { done, problems: problems.length > 0 ? summary(problems) : undefined };
}

/** A new design at `path`: a Screen named `name`, `width` x `height`, in `theme`. */
export function createDesign(
  path: string,
  name: string,
  width: number,
  height: number,
  theme: string,
  shown = path
): void {
  if (exists(path)) throw new Error(`${shown} already exists`);
  const names: string[] = themeNames();
  if (!names.includes(theme)) {
    throw new Error(`unknown theme ${debugStr(theme)}; the themes are ${names.join(', ')}`);
  }
  const dir = dirname(path);
  try {
    mkdirSync(dir, { recursive: true });
  } catch (e) {
    throw new Error(`${dirname(shown)}: ${ioMessage(e)}`);
  }
  save(path, newDesign(name, width, height, theme), shown);
}
