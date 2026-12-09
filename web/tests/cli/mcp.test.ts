// The MCP server as an agent's client sees it: JSON-RPC lines over stdio,
// started in a project folder. A port of tuistudio-rs crates/mcp/tests/stdio.rs,
// run against the bundle that `npm run build:cli` makes.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

// Each test starts the bundle as a process; on CI's slower runners that
// passed vitest's 5 s default (2026-12-09).
vi.setConfig({ testTimeout: 30_000 });
import { Client, bundles, project, remove } from './helpers';

let bin: string;
const dirs: string[] = [];
const clients: Client[] = [];

beforeAll(async () => {
  bin = (await bundles())['tuistudio-mcp'];
}, 120_000);
afterAll(() => {
  clients.forEach((c) => c.close());
  dirs.forEach(remove);
});

async function start(): Promise<[Client, string]> {
  const dir = project();
  dirs.push(dir);
  const c = new Client(bin, dir);
  clients.push(c);
  const init = await c.initialize();
  expect(init.serverInfo.name).toBe('tuistudio');
  expect(init.capabilities).toEqual({ tools: {} });
  expect(init.protocolVersion).toBe('2025-11-25');
  expect(init.instructions).toContain('render');
  return [c, dir];
}

it('lists the tools with schemas', async () => {
  const [c] = await start();
  const { tools } = await c.request('tools/list', {});
  expect(tools.map((t: any) => t.name)).toEqual([
    'check',
    'components',
    'edit',
    'generate',
    'inspect',
    'new_design',
    'render',
  ]);
  const edit = tools.find((t: any) => t.name === 'edit');
  const schema = JSON.stringify(edit.inputSchema);
  for (const op of ['add', 'set', 'move', 'remove', 'set_meta'])
    expect(schema).toContain(`"${op}"`);
  expect(edit.inputSchema.required).toEqual(['file', 'ops']);
  const render = tools.find((t: any) => t.name === 'render');
  expect(render.annotations.readOnlyHint).toBe(true);
  expect(Object.keys(render.inputSchema.properties)).toEqual([
    'file',
    'width',
    'height',
    'responsive',
    'legend',
  ]);
});

it('answers the protocol', async () => {
  const [c] = await start();
  expect(await c.raw('ping')).toMatchObject({ result: {} });
  expect(await c.raw('resources/list')).toMatchObject({
    error: { code: -32601, message: 'resources/list' },
  });
  expect(await c.raw('tools/call', { name: 'zzz', arguments: {} })).toMatchObject({
    error: { code: -32602, message: 'tool not found' },
  });
  const old = await c.request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 't', version: '0' },
  });
  expect(old.protocolVersion).toBe('2024-11-05');
  // A line that is not JSON gets a parse error (id null); the next request still works.
  c.child.stdin.write('garbage\n');
  expect(await c.raw('ping')).toMatchObject({ result: {} });
});

it('reads arguments as serde does', async () => {
  const [c] = await start();
  const f = 'ui/dashboard.tui';
  expect(await c.call('inspect', {})).toEqual([
    'failed to deserialize parameters: missing field `file`',
    true,
  ]);
  expect(await c.call('render', { file: 1 })).toEqual([
    'failed to deserialize parameters: invalid type: integer `1`, expected a string',
    true,
  ]);
  expect(await c.call('render', { file: f, width: -1 })).toEqual([
    'failed to deserialize parameters: invalid value: integer `-1`, expected u16',
    true,
  ]);
  expect(await c.call('render', { file: f, height: 70000 })).toEqual([
    'failed to deserialize parameters: invalid value: integer `70000`, expected u16',
    true,
  ]);
  expect(await c.call('render', { file: f, legend: 'yes' })).toEqual([
    'failed to deserialize parameters: invalid type: string "yes", expected a boolean',
    true,
  ]);
  // null is "not given" for an optional argument (serde's Option).
  expect(
    await c.call('render', {
      file: f,
      width: 3,
      height: 2,
      legend: false,
      layout: 'fixed', // the Rust layout argument: unknown now, so ignored
      responsive: null,
      other: 1,
    })
  ).toEqual(['╭──\n│ ⌂\n', false]);
  // Width and height not given: the Screen's (edge.tui is 60x14); one given:
  // the other from the Screen.
  const size = async (args: object) => {
    const [out] = await c.call('render', { file: 'ui/edge.tui', legend: false, ...args });
    const lines = (out as string).split('\n');
    lines.pop();
    return [lines[0].length, lines.length];
  };
  expect(await size({})).toEqual([60, 14]);
  expect(await size({ height: 3 })).toEqual([60, 3]);
  expect(await c.call('edit', { file: f, ops: [{ op: 'set', target: 'run', prop: 1 }] })).toEqual([
    'failed to deserialize parameters: unknown field `prop`, expected one of `target`, `name`, `props`, `layout`, `style`, `events`, `hidden`, `locked`',
    true,
  ]);
});

it('an agent session', async () => {
  const [c, dir] = await start();
  const f = 'ui/dashboard.tui';

  const [screen, rendered] = await c.call('render', { file: f });
  expect(rendered).toBe(false);
  let err: boolean;
  expect(screen).toContain('⌂ Dashboard');
  expect(screen).toContain('onClick=handleClick id=comp_5');

  const [code] = await c.call('generate', { file: f, target: 'ratatui' });
  expect(code).toContain('pub fn render(area: Rect, buf: &mut Buffer)');
  let [msg] = await c.call('generate', { file: f, target: 'ratatui', output: 'ui/dashboard.rs' });
  expect(msg).toMatch(/^wrote .*ui\/dashboard.rs \(\d+ lines\)$/);
  expect(readFileSync(join(dir, 'ui', 'dashboard.rs'), 'utf8')).toBe(code);
  [msg] = await c.call('generate', { file: f, target: 'bubbletea', output: 'ui/dashboard.go' });
  expect(msg).toContain('tuistudio_kit.go (the kit the code draws with)');
  const expects: [string, string][] = [
    ['bubbletea', 'func DashboardView() string'],
    ['textual', 'class Dashboard(Widget):'],
    ['ink', 'export function Dashboard() {'],
    ['opentui', 'export class Dashboard extends Renderable {'],
    ['blessed', 'export function createDashboard('],
    ['tview', 'func NewDashboard() *Dashboard {'],
    ['notcurses', 'dashboard_draw(struct ncplane* n'],
  ];
  for (const [target, text] of expects) {
    const [out, e] = await c.call('generate', { file: f, target });
    expect(e, target).toBe(false);
    expect(out, target).toContain(text);
  }
  [msg, err] = await c.call('generate', { file: f, target: 'cobol' });
  expect(err).toBe(true);
  expect(msg).toContain('unknown target');

  const [tree] = await c.call('inspect', { file: f });
  expect(tree).toContain('Button "run"  id=comp_5');

  const [doc] = await c.call('components', { type: 'Table' });
  expect(doc).toContain('rows');
  expect(doc).toContain('[[text or number]]');

  // A rejected edit leaves the file byte for byte as it was.
  const before = readFileSync(join(dir, f));
  [msg, err] = await c.call('edit', {
    file: f,
    ops: [{ op: 'set', target: 'run', props: { label: 5 } }],
  });
  expect(err).toBe(true);
  expect(msg).toContain('would add these errors');
  expect(readFileSync(join(dir, f))).toEqual(before);

  [msg, err] = await c.call('edit', {
    file: f,
    ops: [
      {
        op: 'add',
        parent: 'actions',
        type: 'Button',
        name: 'cancel',
        props: { label: 'Cancel' },
        events: { onClick: 'cancelJob' },
      },
    ],
  });
  expect(err, msg).toBe(false);
  expect(msg).toMatch(
    /^added Button "cancel" \(id comp-\d+-1\) to Box "actions" \(id comp_7\) at position 2\nsaved .*ui\/dashboard.tui$/
  );

  // The code has handleClick but not cancelJob yet.
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'main.rs'), 'fn handleClick() {}\n');
  const [report] = await c.call('check', { file: f, code_dir: 'src' });
  expect(report).toContain('cancel (Button');
  expect(report).toContain('"cancelJob" does not appear');
  expect(report).not.toContain('"handleClick" does not appear');
  expect(
    report.endsWith('ui/dashboard.tui: 1 error, 1 warning at 80x24, handlers checked in src')
  ).toBe(true);

  [msg, err] = await c.call('new_design', {
    file: 'ui/settings.tui',
    name: 'Settings',
    theme: 'nord',
  });
  expect(err, msg).toBe(false);
  expect(msg).toMatch(/^created .*ui\/settings.tui with a Screen named "Settings" \(id root\)$/);
  const [again, e2] = await c.call('new_design', { file: 'ui/settings.tui', name: 'Settings' });
  expect(e2).toBe(true);
  expect(again).toContain('already exists');
  [msg, err] = await c.call('new_design', { file: 'ui/notes.txt', name: 'x' });
  expect(err).toBe(true);
  expect(msg).toContain('only .tui files');

  [msg, err] = await c.call('render', { file: 'ui/missing.tui' });
  expect(err).toBe(true);
  expect(msg).toMatch(/ui\/missing.tui: No such file or directory \(os error 2\)$/);
});
