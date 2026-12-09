// The `tuistudio` command, run as a person or an agent would run it. A port
// of tuistudio-rs crates/cli/tests/cli.rs, run against the bundle that
// `npm run build:cli` makes.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Each test starts the bundle as a process; on CI's slower runners that
// passed vitest's 5 s default (2026-12-09).
vi.setConfig({ testTimeout: 30_000 });
import { bundles, project, remove, runBin, web, type Ran } from './helpers';

let bin: string;
let dir: string;
const run = (args: string[], input?: string, cwd = dir): Ran => runBin(bin, args, cwd, input);
const D = 'ui/dashboard.tui';

beforeAll(async () => {
  bin = (await bundles()).tuistudio;
  dir = project();
}, 120_000);
afterAll(() => remove(dir));

describe('tuistudio', () => {
  it('stops quietly when the reader closes the pipe early', async () => {
    const child = spawn(
      process.execPath,
      [bin, 'render', D, '--format', 'ansi', '--size', '200x100'],
      {
        cwd: dir,
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
    child.stdout.destroy();
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    const code = await new Promise((r) => child.on('close', r));
    expect(stderr).toBe('');
    expect(code).toBe(0);
  });

  it('inspect shows only what differs from defaults', () => {
    const o = run(['inspect', D]);
    expect(o.code).toBe(0);
    expect(o.stdout).toBe(readFileSync(join(__dirname, 'inspect-dashboard.txt'), 'utf8'));

    const doc = JSON.parse(run(['inspect', D, '--format', 'json']).stdout);
    expect(doc.components).toHaveLength(12);
    const button = doc.components.find((c: any) => c.name === 'run');
    expect(button.events.onClick).toBe('handleClick');
    expect(button.parent).toBe('comp_7');
  });

  it('check reports and sets the exit code', () => {
    let o = run(['check', D, '--format', 'json']);
    expect(o.code, 'warnings alone do not fail').toBe(0);
    const doc = JSON.parse(o.stdout);
    expect(doc.errors).toBe(0);
    expect(doc.warnings).toBeGreaterThan(0);
    expect(doc).not.toHaveProperty('layout');

    o = run(['check', D, '--strict']);
    expect(o.code, '--strict fails on warnings').toBe(1);
    expect(o.stderr).toBe('');
    expect(o.stdout.endsWith('ui/dashboard.tui: 0 errors, 1 warning at 80x24\n')).toBe(true);

    o = run(['check', 'ui/edge.tui']);
    expect(o.code, 'errors fail').toBe(1);
    expect(o.stdout.split('\n')[0]).toMatch(/^error: /);
  });

  it('check --code finds handlers as whole identifiers outside dependencies', () => {
    const app = join(dir, 'app');
    mkdirSync(join(app, 'src'), { recursive: true });
    mkdirSync(join(app, 'node_modules', 'dep'), { recursive: true });
    writeFileSync(join(app, 'node_modules', 'dep', 'index.js'), 'handleClick()\n');
    writeFileSync(join(app, 'src', 'main.rs'), 'fn handleClicked() {}\n');

    let o = run(['check', D, '--code', 'app']);
    expect(o.code).toBe(1);
    expect(o.stdout).toContain(
      'run (Button comp_5) events.onClick: handler "handleClick" does not appear in the code under app'
    );
    expect(o.stdout).toContain(', handlers checked in app\n');

    writeFileSync(join(app, 'src', 'main.rs'), 'fn handleClick() {}\n');
    o = run(['check', D, '--code', 'app']);
    expect(o.code, o.stdout).toBe(0);

    o = run(['check', D, '--code', 'nowhere']);
    expect([o.code, o.stderr]).toEqual([1, 'tuistudio: nowhere: not a folder\n']);
  });

  it('schema prints the committed schema', () => {
    const printed = run(['schema']).stdout;
    const committed = readFileSync(join(web, '..', 'schema', 'tui-v1.schema.json'), 'utf8');
    expect(JSON.parse(printed)).toEqual(JSON.parse(committed));
  });

  it('errors go to stderr with exit 1', () => {
    let o = run(['inspect', 'no-such-file.tui']);
    expect(o.code).toBe(1);
    expect(o.stderr).toBe('tuistudio: no-such-file.tui: No such file or directory (os error 2)\n');
    o = run(['frobnicate']);
    expect([o.code, o.stderr]).toEqual([
      1,
      'tuistudio: unknown command "frobnicate"; see tuistudio --help\n',
    ]);
    o = run(['render', D, '--size', '5x']);
    expect([o.code, o.stderr]).toEqual([
      1,
      'tuistudio: bad size "5x"; use WIDTHxHEIGHT, e.g. 100x30\n',
    ]);
    o = run(['render', D, '--bogus']);
    expect(o.stderr).toBe('tuistudio: unknown option "--bogus"\n');
    o = run(['render', D, 'extra']);
    expect(o.stderr).toBe('tuistudio: unexpected argument "extra"\n');
    o = run(['render', D, '--layout', 'fixed']);
    expect(o.stderr, 'the Rust layout option is gone').toBe(
      'tuistudio: unknown option "--layout"\n'
    );
    o = run([]);
    expect([o.code, o.stdout.split('\n')[0]]).toEqual([
      0,
      'tuistudio: render and inspect TUIStudio designs (.tui files)',
    ]);
  });

  it('edit and new write files and refuse bad edits', () => {
    const f = 'new/ui.tui';
    mkdirSync(join(dir, 'new'));
    expect(run(['new', f, '--name', 'Main', '--size', '60x20', '--theme', 'nord'])).toMatchObject({
      code: 0,
      stdout: `created ${f}\n`,
    });
    expect(run(['new', f, '--name', 'Main']).code, 'will not overwrite').toBe(1);
    expect(run(['new', 'new/x.txt', '--name', 'M']).stderr).toBe(
      'tuistudio: new/x.txt: only .tui files can be written\n'
    );

    // No width: the corrected layout gives a Text its natural size.
    let o = run(
      ['edit', f, '-'],
      '[{"op":"add","parent":"root","type":"Text","name":"title","props":{"content":"Hello"}}]'
    );
    expect(o.code, o.stderr).toBe(0);
    expect(o.stdout).toMatch(
      /^added Text "title" \(id comp-\d+-1\) to Screen "Main" \(id root\) at position 0\nsaved new\/ui.tui\n$/
    );
    expect(run(['render', f, '--size', '60x20', '--no-legend']).stdout).toContain('Hello');

    const before = readFileSync(join(dir, f));
    const ops = join(dir, 'ops.json');
    writeFileSync(ops, '[{"op":"set","target":"title","style":{"color":"chartreuse"}}]');
    o = run(['edit', f, 'ops.json']);
    expect(o.code).toBe(1);
    expect(o.stderr).toMatch(
      /^tuistudio: the edit would add these errors, so nothing was changed:\n {2}error: title \(Text comp-\d+-1\) style\.color: unknown colour "chartreuse"; use #rrggbb or an ANSI name\n\n$/
    );
    expect(readFileSync(join(dir, f)), 'a refused edit leaves the file alone').toEqual(before);

    o = run(['edit', f, '-'], '[{"op":"remove"}]');
    expect([o.code, o.stderr]).toEqual([
      1,
      'tuistudio: operations: missing field `target` at line 1 column 17\n',
    ]);
    expect(run(['edit', f]).stderr).toBe(
      'tuistudio: edit needs a .tui file and the operations (a .json file, or - for stdin)\n'
    );
  });

  it('edit says when the saved design has problems', () => {
    const o = run(
      ['edit', 'ui/edge.tui', '-'],
      '[{"op":"set","target":"t","props":{"content":"x"}}]'
    );
    expect(o.code, o.stderr).toBe(0);
    expect(o.stdout).toMatch(/\nsaved ui\/edge.tui; 4 errors, 0 warnings, see check\n$/);
  });

  it('edit keeps the file as it was apart from the change', () => {
    const f = 'ui/justify.tui';
    const before = readFileSync(join(dir, f), 'utf8');
    const o = run(['edit', f, '-'], '[{"op":"set_meta","name":"Same"}]');
    expect(o.code, o.stderr).toBe(0);
    const after = readFileSync(join(dir, f), 'utf8');
    const strip = (s: string) => s.replace(/"savedAt": "[^"]*"/, '').replace(/"name": "[^"]*"/, '');
    expect(strip(after)).toBe(strip(before));
  });

  it('render takes 256 and 16 colour formats', () => {
    // The gallery uses theme colours only: 24-bit in ansi, named in the palettes.
    for (const format of ['ansi', 'ansi256', 'ansi16']) {
      const o = run(['render', 'ui/gallery.tui', '--format', format, '--no-legend']);
      expect(o.code, format).toBe(0);
      expect(o.stdout).toContain('\x1b[');
      const truecolor = o.stdout.includes('38;2;') || o.stdout.includes('48;2;');
      expect(truecolor, format).toBe(format === 'ansi');
      expect(o.stdout.includes('38;5;') || o.stdout.includes('48;5;'), format).toBe(false);
      if (format !== 'ansi') expect(/\[0;37m|;37m|\[37m/.test(o.stdout), format).toBe(true);
    }
    // Hex colours: the nearest of the 256 in ansi256, of the 16 named in ansi16.
    const p256 = run(['render', 'ui/edge.tui', '--format', 'ansi256', '--no-legend']).stdout;
    const p16 = run(['render', 'ui/edge.tui', '--format', 'ansi16', '--no-legend']).stdout;
    expect(/[34]8;5;\d+/.test(p256)).toBe(true);
    expect(/[34]8;[25];/.test(p16)).toBe(false);
    const o = run(['render', 'ui/gallery.tui', '--format', 'ansi8']);
    expect([o.code, o.stderr]).toEqual([
      1,
      'tuistudio: unknown format "ansi8"; use text, ansi, ansi256, ansi16 or json\n',
    ]);
  });

  it("draws at the Screen's size unless --size is given, else 80x25", () => {
    const rows = (args: string[]) => {
      const lines = run(['render', ...args, '--no-legend']).stdout.split('\n');
      lines.pop();
      return [lines[0].length, lines.length];
    };
    // edge.tui's Screen is 60x14 (no wide characters on its first line).
    expect(rows(['ui/edge.tui'])).toEqual([60, 14]);
    expect(rows(['ui/edge.tui', '--size', '30x5'])).toEqual([30, 5]);
    expect(run(['check', 'ui/edge.tui']).stdout).toMatch(/ at 60x14\n$/);
    const json = JSON.parse(run(['check', 'ui/edge.tui', '--format', 'json']).stdout);
    expect([json.width, json.height]).toEqual([60, 14]);
    // A Screen without a size: 80x25.
    const d = JSON.parse(readFileSync(join(dir, 'ui/edge.tui'), 'utf8'));
    delete d.tree.props.width;
    writeFileSync(join(dir, 'unsized.tui'), JSON.stringify(d));
    expect(rows(['unsized.tui'])).toEqual([80, 25]);
  });

  it('render prints the screen, then the legend; json has the lines and regions', () => {
    const text = run(['render', D]).stdout;
    const [screen, legend] = text.split('\n\n');
    // The dashboard's Screen is 80x24.
    expect(screen.split('\n')).toHaveLength(24);
    expect(screen.split('\n')[1]).toContain('⌂ Dashboard');
    expect(legend).toContain('onClick=handleClick id=comp_5');
    expect(run(['render', D, '--no-legend']).stdout).toBe(screen + '\n');

    const doc = JSON.parse(run(['render', D, '--format', 'json', '--size', '60x10']).stdout);
    expect(doc.lines).toHaveLength(10);
    expect(doc.lines[0]).toHaveLength(60);
    expect(Object.keys(doc)).toEqual([
      'file',
      'name',
      'theme',
      'width',
      'height',
      'responsive',
      'lines',
      'regions',
    ]);
    expect(doc.regions[0].events, 'no events: no key').toBeUndefined();
    expect(doc.regions.find((r: any) => r.name === 'run').events).toEqual({
      onClick: 'handleClick',
    });
  });

  it('generate writes the targets', () => {
    let o = run(['generate', 'ratatui', D]);
    expect(o.code).toBe(0);
    expect(o.stdout).toContain('pub fn render(area: Rect, buf: &mut Buffer)');
    expect(o.stdout).toContain('run `tuistudio generate ratatui dashboard.tui` again');
    const code = o.stdout;
    o = run(['generate', 'ratatui', D, '-o', 'out.rs']);
    expect(o.code).toBe(0);
    expect(readFileSync(join(dir, 'out.rs'), 'utf8')).toBe(code);

    o = run(['generate', 'bubbletea', D, '--package', 'screens']);
    expect(
      o.stdout.startsWith('// Code generated by TUIStudio from dashboard.tui; DO NOT EDIT.')
    ).toBe(true);
    expect(o.stdout).toContain('package screens');
    expect(o.stdout).toContain('func DashboardView() string {');
    // Without -o the kit is not written, and the note says so.
    expect(o.stderr).toContain('draws with tuistudio_kit.go');
    o = run(
      ['generate', 'bubbletea', D, '-o', 'gen/dash.go'],
      undefined,
      (mkdirSync(join(dir, 'gen'), { recursive: true }), dir)
    );
    expect(o.stderr).toBe('wrote gen/tuistudio_kit.go\n');
    expect(existsSync(join(dir, 'gen', 'tuistudio_kit.go'))).toBe(true);

    expect(run(['generate', 'textual', D]).stdout).toContain('class Dashboard(Widget):');
    expect(run(['generate', 'ink', D]).stdout).toContain('export function Dashboard() {');
    expect(run(['generate', 'opentui', D]).stdout).toContain(
      'export class Dashboard extends Renderable {'
    );
    expect(run(['generate', 'blessed', D]).stdout).toContain('export function createDashboard(');
    expect(run(['generate', 'tview', D, '--package', 'screens']).stdout).toContain(
      'func NewDashboard() *Dashboard {'
    );
    expect(run(['generate', 'notcurses', D]).stdout).toContain(
      'static inline void dashboard_draw(struct ncplane* n, int y, int x) {'
    );
    expect(run(['generate', 'cobol', D]).code).toBe(1);
  });

  it('new makes the folder; generate will not write over a design', () => {
    const o = run(['new', 'deep/er/n.tui', '--name', 'N']);
    expect(o.code, o.stderr).toBe(0);
    expect(existsSync(join(dir, 'deep/er/n.tui'))).toBe(true);
    const before = readFileSync(join(dir, D), 'utf8');
    const g = run(['generate', 'ink', D, '-o', D]);
    expect(g.code).toBe(1);
    expect(g.stderr).toContain('.tui');
    expect(readFileSync(join(dir, D), 'utf8')).toBe(before);
  });

  it('generate --watch needs an output file', () => {
    const o = run(['generate', 'ratatui', D, '--watch']);
    expect(o.code).toBe(1);
    expect(o.stderr).toContain('--watch needs -o');
  });

  it('generate --watch keeps the output up to date', async () => {
    const design = join(dir, 'ui', 'dashboard.tui');
    const out = join(dir, 'watched.rs');
    const child = spawn(
      process.execPath,
      [bin, 'generate', 'ratatui', 'ui/dashboard.tui', '-o', 'watched.rs', '--watch'],
      {
        cwd: dir,
        stdio: 'ignore',
      }
    );
    const read = () => (existsSync(out) ? readFileSync(out, 'utf8') : '');
    const waitFor = async (what: string, ok: () => boolean) => {
      const start = Date.now();
      while (!ok()) {
        if (Date.now() - start > 20_000) throw new Error(`timed out waiting for ${what}`);
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    try {
      await waitFor('the first generation', () => read().includes('pub fn render('));
      // A half-saved design is reported and the last good code stays.
      const good = readFileSync(design, 'utf8');
      const before = read();
      writeFileSync(design, good.slice(0, good.length / 2));
      await new Promise((r) => setTimeout(r, 800));
      expect(read()).toBe(before);
      // A change to the design shows up in the code.
      writeFileSync(design, good.replace('"Build status"', '"Release status"'));
      await waitFor('the regenerated code', () => read().includes('Release status'));
      writeFileSync(design, good);
    } finally {
      child.kill();
    }
  }, 30_000);
});
