// `tuistudio`: render and inspect TUIStudio designs without the editor.
//
// Made for people at a shell and for coding agents: `render` prints a design
// as the exact cells a terminal would show, followed by a legend that names
// every component and the cells it occupies, so the design can be read as a
// spec. A port of the Rust rewrite's command (tuistudio-rs, crates/cli), with
// the same commands, options, output and exit codes; it has the corrected
// layout only (the Rust `--layout web` mode is not here).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname } from 'node:path';
import {
  Theme,
  legend,
  render,
  themeName,
  toAnsi,
  toAnsiWith,
  toText,
  themeNames,
} from '../src/core';
import type { RenderOptions } from '../src/core';
import {
  Ids,
  apply,
  check,
  describe,
  formatIssue,
  inspect,
  newDesign,
  nowIso,
  parseOps,
  schema,
  type TuiFile,
} from '../src/model';
import { debugStr } from '../src/model/rust';
import { handlersInCode } from './code';
import { MAX_SIZE, exists, ioMessage, load, readText, refuseDesignOutput, save } from './files';
import * as gen from './gen';

declare const __TUISTUDIO_VERSION__: string;
export const VERSION = typeof __TUISTUDIO_VERSION__ === 'string' ? __TUISTUDIO_VERSION__ : '0.0.0';

const USAGE = `tuistudio: render and inspect TUIStudio designs (.tui files)

Usage:
  tuistudio render <file.tui> [options]     the screen as cells, plus a legend
  tuistudio inspect <file.tui> [--format text|json]
                                            the component tree, showing only
                                            what differs from each type's defaults
  tuistudio check <file.tui> [options]      problems in the design; exit 1 on errors
  tuistudio edit <file.tui> <ops.json | ->  change a design with operations
                                            (add, set, move, remove, set_meta),
                                            all or nothing; see below
  tuistudio new <file.tui> --name NAME [--size WxH] [--theme T]
                                            start a new design
  tuistudio generate <target> <file.tui>
                    [--size WxH] [--responsive] [--package P]
                    [-o FILE] [--watch]
                                            the design as source code, for a
                                            target: ratatui (Rust), bubbletea
                                            or tview (Go, package P, default
                                            ui), textual (Python), ink or
                                            opentui (TypeScript), blessed
                                            (JavaScript, 256 colours),
                                            notcurses (a C header); --watch
                                            keeps -o up to date as the design
                                            changes
  tuistudio components [TYPE]               the component types, or one in full
  tuistudio schema                          the JSON Schema for .tui files

Options for render:
  --size WxH      Canvas size in cells (default 80x25, the editor's default)
  --responsive    The root fills the canvas, ignoring its own width and height
  --format F      text (default): the screen as plain text, then a legend
                  ansi:           the screen with 24-bit colour escapes, then a legend
                  ansi256:        the same in the 256-colour palette (theme colours
                                  as the 16 ANSI colours, so the terminal's theme applies)
                  ansi16:         the same in the 16 ANSI colours only
                  json:           screen lines and component regions as JSON
  --no-legend     text/ansi only: print the screen without the legend

Options for check:
  --size WxH, --responsive
                  canvas used to find components that overflow
  --code DIR      also check that every event handler named in the design
                  appears as an identifier in the source files under DIR
  --strict        exit 1 on warnings too
  --format F      text (default) or json

Edit operations (a JSON array; components by id or unique name; null removes a key):
  {"op":"add","parent":"sidebar","type":"Button","name":"save",
   "props":{"label":"Save"},"events":{"onClick":"saveFile"},"index":0}
  {"op":"set","target":"title","props":{"content":"Deploys"},"style":{"bold":null}}
  {"op":"move","target":"save","parent":"footer","index":0}
  {"op":"remove","target":"old_panel"}
  {"op":"set_meta","name":"Main","theme":"nord"}

The MCP server, tuistudio-mcp, offers the same to coding agents.

  tuistudio --help | --version
`;

/** Where a command writes; `exit` set by `check` (1 after a report). */
export interface Io {
  out: (s: string) => void;
  err: (s: string) => void;
  stdin: () => string;
  exit?: number;
}

/** A failure: printed as `tuistudio: message`, exit 1. */
class Fail extends Error {}

/** Runs a command; returns the exit code, or a promise for `generate --watch`, which runs until stopped. */
export function run(args: string[], io: Io): number | Promise<number> {
  try {
    const r = dispatch(args, io);
    if (r instanceof Promise) {
      return r.then(
        () => 0,
        (e) => {
          io.err(`tuistudio: ${(e as Error).message}\n`);
          return 1;
        }
      );
    }
    return io.exit ?? 0;
  } catch (e) {
    if (!(e instanceof Error)) throw e;
    io.err(`tuistudio: ${e.message}\n`);
    return 1;
  }
}

function dispatch(args: string[], io: Io): void | Promise<void> {
  const [cmd, ...rest] = args;
  switch (cmd) {
    case undefined:
    case '-h':
    case '--help':
    case 'help':
      io.out(USAGE);
      return;
    case '-V':
    case '--version':
      io.out(`tuistudio ${VERSION}\n`);
      return;
    case 'render':
      return cmdRender(rest, io);
    case 'inspect':
      return cmdInspect(rest, io);
    case 'check':
      return cmdCheck(rest, io);
    case 'edit':
      return cmdEdit(rest, io);
    case 'new':
      return cmdNew(rest, io);
    case 'generate':
      return cmdGenerate(rest, io);
    case 'components':
      io.out(describe(rest[0]));
      return;
    case 'schema':
      io.out(JSON.stringify(schema(), null, 2) + '\n');
      return;
    default:
      throw new Fail(`unknown command ${debugStr(cmd)}; see tuistudio --help`);
  }
}

/** Walks the arguments: options by name, the rest as the one file. */
class Args {
  private it: string[];
  file?: string;

  constructor(args: string[]) {
    this.it = [...args];
  }

  next(): string | undefined {
    return this.it.shift();
  }

  value(missing: string): string {
    const v = this.it.shift();
    if (v === undefined) throw new Fail(missing);
    return v;
  }

  /** Not an option: the file, once. */
  positional(a: string) {
    if (a.startsWith('-')) throw new Fail(`unknown option ${debugStr(a)}`);
    if (this.file !== undefined) throw new Fail(`unexpected argument ${debugStr(a)}`);
    this.file = a;
  }
}

/** `WIDTHxHEIGHT`, each 1 to 1000. */
export function parseSize(v: string): [number, number] {
  const bad = () => new Fail(`bad size ${debugStr(v)}; use WIDTHxHEIGHT, e.g. 100x30`);
  const cut = v.search(/[xX]/);
  if (cut < 0) throw bad();
  const num = (s: string) => {
    // Rust's u16 parse: digits with an optional +.
    if (!/^\+?[0-9]+$/.test(s)) throw bad();
    const n = Number(s.replace(/^\+0*/, '').replace(/^0+(?=\d)/, '') || '0');
    if (!(n <= 65535)) throw bad();
    return n;
  };
  const w = num(v.slice(0, cut));
  const h = num(v.slice(cut + 1));
  if (w === 0 || h === 0 || w > MAX_SIZE || h > MAX_SIZE) throw bad();
  return [w, h];
}

/** `--layout`: only `fixed` here. */
function parseLayout(v: string | undefined): void {
  if (v === 'fixed') return;
  if (v === 'web') {
    throw new Fail(
      "--layout web (the old web editor's layout) is not in this build; it lays out with fixed only"
    );
  }
  throw new Fail('--layout needs fixed');
}

const defaultOpts = (): RenderOptions => ({ width: 80, height: 25, responsive: false });

function cmdRender(argv: string[], io: Io): void {
  const opts = defaultOpts();
  let format = 'text';
  let withLegend = true;
  const a = new Args(argv);
  for (let s = a.next(); s !== undefined; s = a.next()) {
    switch (s) {
      case '--size':
        [opts.width, opts.height] = parseSize(a.value('--size needs a value like 100x30'));
        break;
      case '--responsive':
        opts.responsive = true;
        break;
      case '--layout':
        parseLayout(a.next());
        break;
      case '--format':
        format = a.value('--format needs text, ansi, ansi256, ansi16 or json');
        break;
      case '--no-legend':
        withLegend = false;
        break;
      default:
        a.positional(s);
    }
  }
  if (a.file === undefined) throw new Fail('render needs a .tui file');
  const path = a.file;
  const design = load(path);
  const out = render(design, opts);
  switch (format) {
    case 'text':
    case 'ansi':
    case 'ansi256':
    case 'ansi16': {
      const theme = Theme.named(themeName(design));
      if (format === 'text') io.out(toText(out.buffer));
      else if (format === 'ansi') io.out(toAnsi(out.buffer));
      else io.out(toAnsiWith(out.buffer, theme, format === 'ansi256' ? 'palette256' : 'palette16'));
      if (withLegend) io.out('\n' + legend(out.regions));
      return;
    }
    case 'json': {
      const doc = {
        file: path,
        name: metaName(design),
        theme: themeName(design),
        width: opts.width,
        height: opts.height,
        responsive: opts.responsive,
        layout: 'fixed',
        lines: lines(toText(out.buffer)),
        regions: out.regions.map(({ events, ...r }) =>
          Object.keys(events).length ? { ...r, events } : r
        ),
      };
      io.out(JSON.stringify(doc, null, 2) + '\n');
      return;
    }
    default:
      throw new Fail(`unknown format ${debugStr(format)}; use text, ansi, ansi256, ansi16 or json`);
  }
}

const metaName = (d: TuiFile) => (typeof d.meta?.name === 'string' ? d.meta.name : null);

/** Rust's `str::lines`: split at newlines, no empty last line. */
function lines(s: string): string[] {
  const out = s.split('\n').map((l) => l.replace(/\r$/, ''));
  if (out[out.length - 1] === '') out.pop();
  return out;
}

function cmdInspect(argv: string[], io: Io): void {
  let format = 'text';
  const a = new Args(argv);
  for (let s = a.next(); s !== undefined; s = a.next()) {
    if (s === '--format') format = a.value('--format needs text or json');
    else a.positional(s);
  }
  if (a.file === undefined) throw new Fail('inspect needs a .tui file');
  const design = load(a.file);
  if (format === 'text') io.out(inspect.text(design));
  else if (format === 'json') io.out(JSON.stringify(inspect.json(design, a.file), null, 2) + '\n');
  else throw new Fail(`unknown format ${debugStr(format)}; use text or json`);
}

function cmdCheck(argv: string[], io: Io): void {
  const opts = defaultOpts();
  let code: string | undefined;
  let strict = false;
  let format = 'text';
  const a = new Args(argv);
  for (let s = a.next(); s !== undefined; s = a.next()) {
    switch (s) {
      case '--size':
        [opts.width, opts.height] = parseSize(a.value('--size needs a value like 100x30'));
        break;
      case '--responsive':
        opts.responsive = true;
        break;
      case '--layout':
        parseLayout(a.next());
        break;
      case '--code':
        code = a.value('--code needs a folder');
        break;
      case '--strict':
        strict = true;
        break;
      case '--format':
        format = a.value('--format needs text or json');
        break;
      default:
        a.positional(s);
    }
  }
  if (a.file === undefined) throw new Fail('check needs a .tui file');
  const path = a.file;
  const design = load(path);
  const issues = check(design, opts, code === undefined ? [] : handlersInCode(design, code, code));
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.length - errors;
  if (format === 'text') {
    for (const i of issues) io.out(formatIssue(i) + '\n');
    io.out(
      `${path}: ${summary(errors, warnings)} at ${opts.width}x${opts.height}${opts.responsive ? ' responsive' : ''}${
        code === undefined ? '' : `, handlers checked in ${code}`
      }\n`
    );
  } else if (format === 'json') {
    const doc = {
      file: path,
      width: opts.width,
      height: opts.height,
      responsive: opts.responsive,
      layout: 'fixed',
      code: code ?? null,
      errors,
      warnings,
      issues,
    };
    io.out(JSON.stringify(doc, null, 2) + '\n');
  } else {
    throw new Fail(`unknown format ${debugStr(format)}; use text or json`);
  }
  // The report is already printed; exit 1 without a second message.
  if (errors > 0 || (strict && warnings > 0)) io.exit = 1;
}

export function summary(errors: number, warnings: number): string {
  const plural = (n: number) => (n === 1 ? '' : 's');
  return `${errors} error${plural(errors)}, ${warnings} warning${plural(warnings)}`;
}

function cmdEdit(argv: string[], io: Io): void {
  if (argv.length !== 2) {
    throw new Fail('edit needs a .tui file and the operations (a .json file, or - for stdin)');
  }
  const [path, opsFile] = argv;
  let text: string;
  try {
    text = opsFile === '-' ? io.stdin() : readText(opsFile);
  } catch (e) {
    throw new Fail(`${opsFile === '-' ? 'stdin' : opsFile}: ${ioMessage(e)}`);
  }
  const parsed = parseOps(text);
  if ('error' in parsed) throw new Fail(`operations: ${parsed.error}`);
  const design = load(path);
  const { design: changed, done } = apply(design, parsed.ops, Ids.now());
  (changed.meta ??= {}).savedAt = nowIso();
  save(path, changed);
  for (const d of done) io.out(d + '\n');
  io.out(`saved ${path}\n`);
}

function cmdNew(argv: string[], io: Io): void {
  let name: string | undefined;
  let [w, h] = [80, 24];
  let theme = 'dracula';
  const a = new Args(argv);
  for (let s = a.next(); s !== undefined; s = a.next()) {
    switch (s) {
      case '--name':
        name = a.value('--name needs a value');
        break;
      case '--size':
        [w, h] = parseSize(a.value('--size needs a value like 100x30'));
        break;
      case '--theme':
        theme = a.value('--theme needs a value');
        break;
      default:
        a.positional(s);
    }
  }
  if (a.file === undefined) throw new Fail('new needs a .tui file to create');
  if (name === undefined) throw new Fail('new needs --name');
  const path = a.file;
  if (exists(path)) throw new Fail(`${path} already exists`);
  const names: string[] = themeNames();
  if (!names.includes(theme)) {
    throw new Fail(`unknown theme ${debugStr(theme)}; the themes are ${names.join(', ')}`);
  }
  try {
    mkdirSync(dirname(path), { recursive: true });
  } catch (e) {
    throw new Fail(`${dirname(path)}: ${ioMessage(e)}`);
  }
  save(path, newDesign(name, w, h, theme));
  io.out(`created ${path}\n`);
}

function cmdGenerate(argv: string[], io: Io): void | Promise<void> {
  const target = argv[0];
  if (target === undefined) throw new Fail(`generate needs a target: ${gen.TARGETS.join(', ')}`);
  const why = gen.refuse(target);
  if (why) throw new Fail(why);
  let pkg = 'ui';
  let out: string | undefined;
  let watch = false;
  const opts = defaultOpts();
  const a = new Args(argv.slice(1));
  for (let s = a.next(); s !== undefined; s = a.next()) {
    switch (s) {
      case '--size':
        [opts.width, opts.height] = parseSize(a.value('--size needs a value like 100x30'));
        break;
      case '--responsive':
        opts.responsive = true;
        break;
      case '--layout':
        parseLayout(a.next());
        break;
      case '--watch':
        watch = true;
        break;
      case '-o':
      case '--output':
        out = a.value('-o needs a file');
        break;
      case '--package':
        pkg = a.value('--package needs a Go package name');
        break;
      default:
        a.positional(s);
    }
  }
  if (a.file === undefined) throw new Fail('generate needs a .tui file');
  const path = a.file;
  const once = (): string => {
    const design = load(path);
    const source = basename(path) || path;
    const stem = basename(path, extname(path)) || 'design';
    const code = gen.generate(target, design, opts, stem, pkg, source);
    for (const g of gen.gaps(target, design, opts)) {
      io.err(`note: ${target} cannot draw as designed: ${g}\n`);
    }
    return code;
  };
  if (out !== undefined) {
    try {
      refuseDesignOutput(out);
    } catch (e) {
      throw new Fail((e as Error).message);
    }
  }
  // Files the code needs beside it (the Go kit), next to the output.
  const support = (o: string) => {
    const dir = dirname(o) === '.' && !o.startsWith('./') ? '.' : dirname(o);
    for (const f of gen.writeSupportFiles(target, pkg, dir)) io.err(`wrote ${f}\n`);
  };
  if (watch) {
    if (out === undefined) throw new Fail('--watch needs -o: the file to keep up to date');
    support(out);
    return watchDesign(path, out, once, io);
  }
  const code = once();
  if (out !== undefined) {
    try {
      writeFileSync(out, code);
    } catch (e) {
      throw new Fail(`${out}: ${ioMessage(e)}`);
    }
    support(out);
  } else {
    io.out(code);
    for (const [name] of gen.supportFiles(target, pkg)) {
      io.err(`note: the code draws with ${name}; generate with -o to write it beside the file\n`);
    }
  }
}

/**
 * Regenerate `out` whenever the design's contents change, until stopped.
 * A design that does not load (half saved, or a mistake) is reported and
 * the last good code stays; the output is written only when it changes.
 */
async function watchDesign(
  path: string,
  out: string,
  generate: () => string,
  io: Io
): Promise<void> {
  let seen: string | undefined;
  for (;;) {
    let text: string;
    try {
      text = readText(path);
    } catch (e) {
      throw new Fail(`${path}: ${ioMessage(e)}`);
    }
    if (seen !== text) {
      try {
        const code = generate();
        let old: string | undefined;
        try {
          old = readFileSync(out, 'utf8');
        } catch {
          old = undefined;
        }
        if (old !== code) {
          try {
            writeFileSync(out, code);
          } catch (e) {
            throw new Fail(`${out}: ${ioMessage(e)}`);
          }
          io.err(`wrote ${out}\n`);
        }
      } catch (e) {
        if (e instanceof Fail) throw e;
        io.err(`error: ${(e as Error).message} (keeping ${out} as it was)\n`);
      }
      seen = text;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

// Run as a program (the bundle), not when imported.
if (typeof __TUISTUDIO_VERSION__ === 'string' && !process.env.TUISTUDIO_NO_MAIN) {
  // A reader that stops early (`tuistudio render x.tui | head`) is not an
  // error: stop quietly, as other command line tools do.
  process.stdout.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EPIPE') process.exit(0);
    throw e;
  });
  const io: Io = {
    out: (s) => process.stdout.write(s),
    err: (s) => process.stderr.write(s),
    stdin: () => readText(0),
  };
  const code = run(process.argv.slice(2), io);
  if (typeof code === 'number') process.exitCode = code;
  else void code.then((c) => (process.exitCode = c));
}
