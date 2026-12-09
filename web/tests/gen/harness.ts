// Shared by the generators' proofs (tests/common in tuistudio-rs crates/gen):
// running a program in a pseudo-terminal, reading its screen with a terminal
// emulator, and comparing it with the core's render cell by cell. A program
// under test prints MARKER once its first frame is out, then waits for a key.

import { spawnSync, type SpawnSyncOptions } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Terminal } from '@xterm/headless';
import * as pty from 'node-pty';
import {
  Modifier,
  Theme,
  contains,
  render,
  themeName,
  toAnsiWith,
  type Design,
  type RenderOptions,
} from '../../src/core';
import { load, type Sample } from './designs';

export const MARKER = '\x1b]9999;drawn\x07';

/** Where the check programs are built (kept between runs, so later builds are quick). */
export const CACHE = join(__dirname, '..', '..', 'node_modules', '.cache', 'tuistudio-gen');

/** The screen as a terminal emulator shows it. */
export type Screen = Terminal;

function feed(term: Terminal, data: string): Promise<void> {
  return new Promise((done) => term.write(data, done));
}

/** The colours `run` reports as the terminal's own when asked (`colors`). */
export const TERMINAL_FG = '#d0d0d0';
export const TERMINAL_BG = '#101820';

/** The colour queries `run` answers when asked to (OSC 10 and 11), with the answer. */
const COLOR_QUERIES: [string, string][] = [
  ['\x1b]10;?\x1b\\', TERMINAL_FG],
  ['\x1b]11;?\x1b\\', TERMINAL_BG],
].map(([q, c], i) => {
  const [r, g, b] = [c.slice(1, 3), c.slice(3, 5), c.slice(5, 7)];
  return [q, `\x1b]${10 + i};rgb:${r}${r}/${g}${g}/${b}${b}\x1b\\`];
});

/**
 * Run the program for one design in a pseudo-terminal of its size and return
 * the screen as the terminal shows it once the program says its first frame
 * is out. The emulator answers the queries a terminal answers (the cursor
 * position, the device attributes) as it reads the output; with `colors` set,
 * the queries for the terminal's own foreground and background are answered
 * too, with TERMINAL_FG and TERMINAL_BG, in order with the others.
 */
export async function run(
  bin: string,
  args: string[],
  name: string,
  w: number,
  h: number,
  colors = false
): Promise<Screen> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  env.TERM = 'xterm-256color';
  env.COLORTERM = 'truecolor';
  // A user's terminal, not a CI log.
  delete env.CI;
  delete env.CONTINUOUS_INTEGRATION;
  const child = pty.spawn(bin, args, { name: 'xterm-256color', cols: w, rows: h, env });
  // The live emulator answers queries; the screen compared is the output up
  // to the marker, read by a second one.
  const live = new Terminal({ cols: w, rows: h, allowProposedApi: true });
  live.onData((answer) => child.write(answer));
  let got = '';
  // The output is fed to the live emulator in order, a colour query's answer
  // sent once everything before it has been read (and answered).
  let fed = 0;
  let scanned = 0;
  let feeding = Promise.resolve();
  const feedLive = () => {
    for (;;) {
      let next: [number, string, string] | undefined;
      if (colors) {
        for (const [q, a] of COLOR_QUERIES) {
          const at = got.indexOf(q, scanned);
          if (at >= 0 && (!next || at < next[0])) next = [at, q, a];
        }
      }
      if (!next) break;
      const [at, q, a] = next;
      const piece = got.slice(fed, at + q.length);
      fed = at + q.length;
      scanned = fed;
      feeding = feeding.then(() => feed(live, piece)).then(() => void child.write(a));
    }
    // A query split over two reads is found on the next.
    scanned = Math.max(scanned, got.length - 8);
    const rest = got.slice(fed);
    fed = got.length;
    feeding = feeding.then(() => feed(live, rest));
  };
  let exited: { exitCode: number; signal?: number } | undefined;
  child.onExit((e) => {
    exited = e;
  });
  const upto = await new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${name}: no frame within 30 s`)), 30_000);
    child.onData((d) => {
      got += d;
      feedLive();
      const i = got.indexOf(MARKER);
      if (i >= 0) {
        clearTimeout(timer);
        resolve(i);
      }
    });
    child.onExit((e) => {
      // A program that ended without drawing is reported at once, with what it wrote.
      setTimeout(() => {
        if (!got.includes(MARKER)) {
          clearTimeout(timer);
          reject(
            new Error(`${name}: the program ended (${JSON.stringify(e)}) without drawing:\n${got}`)
          );
        }
      }, 100);
    });
  });
  const screen = new Terminal({ cols: w, rows: h, allowProposedApi: true });
  await feed(screen, got.slice(0, upto));
  child.write('q');
  await new Promise<void>((done) => {
    const t = setTimeout(() => {
      child.kill();
      done();
    }, 5000);
    if (exited) {
      clearTimeout(t);
      done();
    } else {
      child.onExit(() => {
        clearTimeout(t);
        done();
      });
    }
  });
  live.dispose();
  return screen;
}

type Look = [string, string, string, boolean, boolean, boolean, boolean, boolean];

/** A colour as the comparison shows it: "#rrggbb", "default" or a palette index. */
function hexColor(c: string | undefined): string {
  return c ?? 'default';
}

/** A cell's colour as the emulator holds it, in the comparison's terms. */
function cellColor(rgb: boolean, palette: boolean, value: number): string {
  return rgb ? `#${value.toString(16).padStart(6, '0')}` : palette ? `palette ${value}` : 'default';
}

type Cell = NonNullable<
  ReturnType<NonNullable<ReturnType<Screen['buffer']['active']['getLine']>>['getCell']>
>;

/** The cells that differ, described. */
export function differences(file: Design, opts: RenderOptions, screen: Screen): string[] {
  const want = render(file, opts).buffer;
  const buf = screen.buffer.active;
  const out: string[] = [];
  for (let y = 0; y < opts.height; y++) {
    const line = buf.getLine(y);
    for (let x = 0; x < opts.width; x++) {
      const cell = line?.getCell(x);
      if (!cell) continue;
      if (cell.getWidth() === 0) continue; // the second half of a wide character
      const w = want.get(x, y);
      const m = w.modifier;
      const expected: Look = [
        w.symbol,
        hexColor(w.fg),
        hexColor(w.bg),
        contains(m, Modifier.BOLD),
        contains(m, Modifier.DIM),
        contains(m, Modifier.ITALIC),
        contains(m, Modifier.UNDERLINED),
        contains(m, Modifier.REVERSED),
      ];
      const got: Look = [
        cell.getChars() === '' ? ' ' : cell.getChars(),
        cellColor(cell.isFgRGB(), cell.isFgPalette(), cell.getFgColor()),
        cellColor(cell.isBgRGB(), cell.isBgPalette(), cell.getBgColor()),
        cell.isBold() !== 0,
        cell.isDim() !== 0,
        cell.isItalic() !== 0,
        cell.isUnderline() !== 0,
        cell.isInverse() !== 0,
      ];
      // On a blank cell only the background, underline and reverse show; its
      // foreground, bold, dim and italic do not.
      const pick = (l: Look) => (l[0] === ' ' ? [l[2], l[6], l[7]] : l);
      const same =
        expected[0] === ' ' && got[0] === ' '
          ? JSON.stringify(pick(expected)) === JSON.stringify(pick(got))
          : JSON.stringify(expected) === JSON.stringify(got);
      if (!same)
        out.push(`(${x},${y}) want ${JSON.stringify(expected)} got ${JSON.stringify(got)}`);
    }
  }
  return out;
}

/**
 * The cells that differ from the core's 256-colour export (`toAnsiWith`
 * with `palette256`, as `tuistudio render --format ansi256`), read by the
 * same terminal emulator: for targets that draw in 256 colours. Italic and
 * dim are not compared, since such a target (Blessed) has no attribute for
 * them.
 */
export async function differences256(
  file: Design,
  opts: RenderOptions,
  screen: Screen
): Promise<string[]> {
  const buf = render(file, opts).buffer;
  const ansi = toAnsiWith(buf, Theme.named(themeName(file)), 'palette256');
  const want = new Terminal({ cols: opts.width, rows: opts.height, allowProposedApi: true });
  // No newline after the last row, which would scroll the screen.
  await feed(want, ansi.replace(/\n$/, '').split('\n').join('\r\n'));
  type L = [string, string, string, boolean, boolean, boolean];
  const look = (c: Cell): L => [
    c.getChars() === '' ? ' ' : c.getChars(),
    cellColor(c.isFgRGB(), c.isFgPalette(), c.getFgColor()),
    cellColor(c.isBgRGB(), c.isBgPalette(), c.getBgColor()),
    c.isBold() !== 0,
    c.isUnderline() !== 0,
    c.isInverse() !== 0,
  ];
  const out: string[] = [];
  for (let y = 0; y < opts.height; y++) {
    const wl = want.buffer.active.getLine(y);
    const gl = screen.buffer.active.getLine(y);
    for (let x = 0; x < opts.width; x++) {
      const w = wl?.getCell(x);
      const g = gl?.getCell(x);
      if (!w || !g) continue;
      if (g.getWidth() === 0) continue;
      const [expected, got] = [look(w), look(g)];
      const pick = (l: L) => [l[2], l[4], l[5]];
      const same =
        expected[0] === ' ' && got[0] === ' '
          ? JSON.stringify(pick(expected)) === JSON.stringify(pick(got))
          : JSON.stringify(expected) === JSON.stringify(got);
      if (!same)
        out.push(`(${x},${y}) want ${JSON.stringify(expected)} got ${JSON.stringify(got)}`);
    }
  }
  want.dispose();
  return out;
}

/**
 * The cells that differ, for a target that draws neither dim nor reverse
 * (notcurses), run with `run(.., true)` answering colour queries: dim is not
 * compared, and a reversed cell must show its colours swapped, the
 * terminal's own taken as TERMINAL_FG and TERMINAL_BG.
 */
export function differencesWithoutDimAndReverse(
  file: Design,
  opts: RenderOptions,
  screen: Screen
): string[] {
  const want = render(file, opts).buffer;
  const buf = screen.buffer.active;
  type L = [string, string, string, boolean, boolean, boolean, boolean];
  const out: string[] = [];
  for (let y = 0; y < opts.height; y++) {
    const line = buf.getLine(y);
    for (let x = 0; x < opts.width; x++) {
      const cell = line?.getCell(x);
      if (!cell) continue;
      if (cell.getWidth() === 0) continue;
      const w = want.get(x, y);
      const m = w.modifier;
      let [fg, bg] = [hexColor(w.fg), hexColor(w.bg)];
      if (contains(m, Modifier.REVERSED)) {
        const known = (c: string, terminal: string) => (c === 'default' ? terminal : c);
        [fg, bg] = [known(bg, TERMINAL_BG), known(fg, TERMINAL_FG)];
      }
      const expected: L = [
        w.symbol,
        fg,
        bg,
        contains(m, Modifier.BOLD),
        contains(m, Modifier.ITALIC),
        contains(m, Modifier.UNDERLINED),
        false,
      ];
      const got: L = [
        cell.getChars() === '' ? ' ' : cell.getChars(),
        cellColor(cell.isFgRGB(), cell.isFgPalette(), cell.getFgColor()),
        cellColor(cell.isBgRGB(), cell.isBgPalette(), cell.getBgColor()),
        cell.isBold() !== 0,
        cell.isItalic() !== 0,
        cell.isUnderline() !== 0,
        cell.isInverse() !== 0,
      ];
      const pick = (l: L) => [l[2], l[5], l[6]];
      const same =
        expected[0] === ' ' && got[0] === ' '
          ? JSON.stringify(pick(expected)) === JSON.stringify(pick(got))
          : JSON.stringify(expected) === JSON.stringify(got);
      if (!same)
        out.push(`(${x},${y}) want ${JSON.stringify(expected)} got ${JSON.stringify(got)}`);
    }
  }
  return out;
}

/** The screen's text, row by row. */
export function contents(screen: Screen): string {
  const buf = screen.buffer.active;
  const rows: string[] = [];
  for (let y = 0; y < screen.rows; y++) rows.push(buf.getLine(y)?.translateToString(true) ?? '');
  return rows.join('\n');
}

/** How a design's screen is compared with the core's. */
export type Compare = (
  file: Design,
  opts: RenderOptions,
  screen: Screen
) => string[] | Promise<string[]>;

/** Run every design and collect what differs, one message per design. */
export function checkAll(
  samples: Sample[],
  runOne: (name: string, w: number, h: number) => Promise<Screen>
): Promise<string[]> {
  return checkAllBy(samples, runOne, differences);
}

/** `checkAll` with another comparison, such as `differences256`. */
export async function checkAllBy(
  samples: Sample[],
  runOne: (name: string, w: number, h: number) => Promise<Screen>,
  compare: Compare
): Promise<string[]> {
  const failures: string[] = [];
  for (const s of samples) {
    const screen = await runOne(s.name, s.opts.width, s.opts.height);
    const diff = await compare(load(s.path), s.opts, screen);
    if (diff.length > 0) {
      failures.push(
        `${s.name}: ${diff.length} cells differ\n  ${diff.slice(0, 12).join('\n  ')}\nscreen:\n${contents(screen)}`
      );
    }
    screen.dispose();
  }
  return failures;
}

/** Run a build step; throw with its output when it fails. */
export function must(cmd: string, args: string[], what: string, opts: SpawnSyncOptions = {}): void {
  const out = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26, ...opts });
  if (out.error) throw new Error(`${what}: ${out.error.message}`);
  if (out.status !== 0) throw new Error(`${what} failed:\n${out.stdout}${out.stderr}`);
}

/** Write `text` to `path` unless it is already there, so build tools see unchanged files as unchanged. */
export function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  let old: string | undefined;
  try {
    old = readFileSync(path, 'utf8');
  } catch {
    old = undefined;
  }
  if (old !== text) writeFileSync(path, text);
}

/**
 * A change a program makes to the fields of a design's generated struct
 * (`s`), and the same change as edits to the design. Every edit keeps each
 * box where it was: the generated layout is the design's, fixed. The Rust and
 * Go code is tuistudio-rs's, as it is.
 */
export interface Case {
  name: string;
  design: string;
  /** `set` edits: the component (by id or unique name) and props to set. */
  edits: { target: string; props: Record<string, unknown> }[];
  rust: string;
  go: string;
}

export const CASES: Case[] = [
  {
    name: 'dashboard_changed',
    design: 'dashboard',
    rust: `
            use designs::dashboard::{Part, part_at};
            // What a click finds: the topmost component, and its handlers.
            assert_eq!(part_at(area, area.x + 24, area.y + 19), Some(Part::Run));
            assert_eq!(part_at(area, area.x + 35, area.y + 19), Some(Part::Stop));
            assert_eq!(part_at(area, area.x + 30, area.y + 19), Some(Part::Actions));
            assert_eq!(part_at(area, area.x + 79, area.y + 24), None);
            assert_eq!(Part::Run.handlers(), &[("onClick", "handleClick")]);
            assert!(Part::Nav.handlers().is_empty());
            s.title = "Tests passed".into();
            s.progress.value = 70.0;
            // Clicks on the third menu entry and the third tab select them.
            assert_eq!(s.entry_at(area, area.x + 3, area.y + 5), Some((Part::Nav, 1)));
            assert_eq!(s.entry_at(area, area.x + 3, area.y + 3), None, "the menu's border");
            if let Some((Part::Nav, k)) = s.entry_at(area, area.x + 10, area.y + 6) {
                s.nav.selected = k;
            }
            if let Some((Part::Tabs, k)) = s.entry_at(area, area.x + 35, area.y + 1) {
                s.tabs.active = k;
            }
            // Drawn somewhere else, everything moves with it.
            let moved = ratatui::layout::Rect::new(area.x + 3, area.y + 2, area.width - 3, area.height - 2);
            assert_eq!(part_at(moved, moved.x + 24, moved.y + 19), Some(Part::Run));
            assert_eq!(s.entry_at(moved, moved.x + 10, moved.y + 6), Some((Part::Nav, 2)));
            assert_eq!(Part::Run.rect(moved), ratatui::layout::Rect::new(25, 20, 7, 3));
            s.jobs.rows[1][1] = "a cell longer than its column".into();
            s.run.disabled = true;
        `,
    edits: [
      { target: 'title', props: { content: 'Tests passed' } },
      { target: 'progress', props: { value: 70 } },
      { target: 'nav', props: { selectedIndex: 2 } },
      { target: 'tabs', props: { activeTab: 2 } },
      {
        target: 'jobs',
        props: {
          rows: [
            ['Cell 1', 'Cell 2'],
            ['Cell 3', 'a cell longer than its column'],
          ],
        },
      },
      { target: 'run', props: { disabled: true } },
    ],
    go: `
            // What a click finds: the topmost component, and its handlers.
            p, ok := ui.DashboardPartAt(24, 19)
            check(ok && p == ui.DashboardRun, "the Run button")
            check(ui.DashboardRun.Area() == ui.Area{X: 22, Y: 18, W: 7, H: 3}, "Run's box")
            p, _ = ui.DashboardPartAt(22, 18)
            check(p == ui.DashboardRun, "the Run button's corner")
            p, _ = ui.DashboardPartAt(30, 19)
            check(p == ui.DashboardActions, "the box between the buttons")
            _, ok = ui.DashboardPartAt(79, 24)
            check(!ok, "nothing below the design")
            check(ui.DashboardRun.Handlers()[0] == [2]string{"onClick", "handleClick"}, "Run's handler")
            check(ui.DashboardNav.Handlers() == nil, "no handlers on the menu")
            p, k, ok := s.EntryAt(3, 5)
            check(ok && p == ui.DashboardNav && k == 1, "the second menu entry")
            _, _, ok = s.EntryAt(3, 3)
            check(!ok, "the menu's border")
            // Clicks on the third menu entry and the third tab select them.
            if p, k, ok := s.EntryAt(10, 6); ok && p == ui.DashboardNav {
                s.Nav.Selected = k
            }
            if p, k, ok := s.EntryAt(35, 1); ok && p == ui.DashboardTabs {
                s.Tabs.Active = k
            }
            s.Title = "Tests passed"
            s.Progress.Value = 70
            s.Jobs.Rows[1][1] = "a cell longer than its column"
            s.Run.Disabled = true
        `,
  },
  {
    name: 'gallery_changed',
    design: 'gallery',
    rust: `
            s.text_input.value = "Ada".into();
            s.checkbox.checked = true;
            s.radio.checked = true;
            s.toggle.on = true;
            s.progress_bar.value = 75.0;
            s.list.selected = 2;
            s.menu.selected = 1;
            s.tabs.active = 1;
        `,
    edits: [
      { target: 'comp_4', props: { value: 'Ada' } },
      { target: 'comp_6', props: { checked: true } },
      { target: 'comp_7', props: { checked: true } },
      { target: 'comp_9', props: { checked: true } },
      { target: 'comp_12', props: { value: 75 } },
      { target: 'comp_14', props: { selectedIndex: 2 } },
      { target: 'comp_16', props: { selectedIndex: 1 } },
      { target: 'comp_17', props: { activeTab: 1 } },
    ],
    go: `
            s.TextInput.Value = "Ada"
            s.Checkbox.Checked = true
            s.Radio.Checked = true
            s.Toggle.On = true
            s.ProgressBar.Value = 75
            s.List.Selected = 2
            s.Menu.Selected = 1
            s.Tabs.Active = 1
        `,
  },
];

type Node = { id: string; name?: string; props?: Record<string, unknown>; children?: Node[] };

/** The design with each `set` edit applied: by id, else by unique name. */
export function edited(design: Design, edits: Case['edits']): Design {
  const copy = JSON.parse(JSON.stringify(design)) as Design;
  const all: Node[] = [];
  const walk = (n: Node) => {
    all.push(n);
    for (const c of n.children ?? []) walk(c);
  };
  walk(copy.tree as unknown as Node);
  for (const e of edits) {
    let hits = all.filter((n) => n.id === e.target);
    if (hits.length === 0) hits = all.filter((n) => n.name === e.target);
    if (hits.length !== 1) throw new Error(`edit target ${e.target}: ${hits.length} components`);
    const props = (hits[0].props ??= {});
    for (const [k, v] of Object.entries(e.props)) {
      if (v === null) delete props[k];
      else props[k] = v;
    }
  }
  return copy;
}

/**
 * Each case's design edited as the case says, written to `<cache>/changed/
 * <case>.tui`, as samples for `checkAll`. Every edit must keep each box where
 * it was and change something.
 */
export function changedDesigns(samples: Sample[]): Sample[] {
  const out: Sample[] = [];
  for (const c of CASES) {
    const s = samples.find((x) => x.name === c.design);
    if (!s) throw new Error(`no sample design ${c.design}`);
    const file = load(s.path);
    const changed = edited(file, c.edits);
    const boxes = (f: Design) =>
      JSON.stringify(render(f, s.opts).regions.map((r) => [r.x, r.y, r.width, r.height]));
    if (boxes(file) !== boxes(changed)) throw new Error(`${c.name}: the edits move a box`);
    const cells = (f: Design) => JSON.stringify(render(f, s.opts).buffer.content);
    if (cells(file) === cells(changed)) throw new Error(`${c.name}: nothing changes`);
    const path = join(CACHE, 'changed', `${c.name}.tui`);
    write(path, JSON.stringify(changed, null, 2));
    out.push({ name: c.name, path, opts: s.opts });
  }
  return out;
}

/**
 * A private package `name` in `dir` with `packages` installed, by npm or
 * (`bun`) by Bun; installed again only when the list changes.
 */
export function npmInstall(dir: string, name: string, packages: string[], bun = false): void {
  write(
    join(dir, 'package.json'),
    `{\n  "name": "${name}",\n  "private": true,\n  "type": "module"\n}\n`
  );
  const marker = join(dir, 'node_modules', '.installed');
  const wanted = packages.join(' ');
  let installed = '';
  try {
    installed = readFileSync(marker, 'utf8');
  } catch {
    installed = '';
  }
  if (installed === wanted) return;
  if (bun) must('bun', ['add', '--silent', ...packages], 'bun add', { cwd: dir });
  else
    must('npm', ['install', '--silent', '--no-audit', '--no-fund', ...packages], 'npm install', {
      cwd: dir,
    });
  writeFileSync(marker, wanted);
}
