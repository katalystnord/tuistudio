// The command line and the MCP server against the Rust rewrite's, byte for
// byte, on every sample design. Runs only with TUISTUDIO_RS=<tuistudio-rs
// checkout> (it builds tuistudio-cli and tuistudio-mcp there with cargo):
//
//   TUISTUDIO_RS=../../tuistudio-rs npx vitest run tests/cli/rust.test.ts
//
// The differences on purpose: `--version`, `--help` (no `--layout web`) and the
// MCP layout argument ("fixed" only); and an edited file keeps its key order
// and the keys it had, where Rust rewrites it in its own field order.

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bundles, designs, project, remove, runBin } from './helpers';

const RS = process.env.TUISTUDIO_RS ? resolve(process.env.TUISTUDIO_RS) : undefined;
let ts: Record<string, string>;
let dir: string;

beforeAll(async () => {
  if (!RS) return;
  const built = spawnSync('cargo', ['build', '-q', '-p', 'tuistudio-cli', '-p', 'tuistudio-mcp'], {
    cwd: RS,
    encoding: 'utf8',
  });
  if (built.status !== 0) throw new Error(built.stderr);
  ts = await bundles();
  dir = project();
}, 600_000);
afterAll(() => dir && remove(dir));

function both(args: string[], input?: string) {
  const rs = spawnSync(join(RS!, 'target', 'debug', 'tuistudio'), args, {
    cwd: dir,
    input,
    encoding: 'utf8',
  });
  const mine = runBin(ts.tuistudio, args, dir, input);
  return [{ code: rs.status, stdout: rs.stdout, stderr: rs.stderr }, mine];
}

const files = readdirSync(designs)
  .filter((f) => f.endsWith('.tui'))
  .sort();

describe.skipIf(!RS)('the same as tuistudio-rs', () => {
  it.each(files)('%s: render, inspect, check, generate', (f) => {
    const p = `ui/${f}`;
    const commands: string[][] = [];
    for (const format of ['text', 'ansi', 'ansi256', 'ansi16', 'json']) {
      commands.push(
        ['render', p, '--format', format],
        ['render', p, '--format', format, '--size', '40x12', '--responsive']
      );
    }
    commands.push(['render', p, '--no-legend']);
    for (const format of ['text', 'json']) {
      commands.push(
        ['inspect', p, '--format', format],
        ['check', p, '--format', format, '--size', '40x10', '--strict']
      );
    }
    for (const target of [
      'ratatui',
      'bubbletea',
      'textual',
      'ink',
      'opentui',
      'blessed',
      'tview',
      'notcurses',
    ]) {
      commands.push(['generate', target, p, '--package', 'screens']);
    }
    for (const args of commands) {
      const [a, b] = both(args);
      expect(b, args.join(' ')).toEqual(a);
    }
  });

  it('components, schema and errors', () => {
    const commands = [
      ['components'],
      ['components', 'Table'],
      ['components', 'Nope'],
      ['schema'],
      ['frobnicate'],
      ['render', 'ui/x.tui'],
    ];
    for (const args of commands) {
      const [a, b] = both(args);
      expect(b, args.join(' ')).toEqual(a);
    }
    for (const ops of [
      '[{"op":"remove"}]',
      '[{"op":"frob"}]',
      '[{"op":"remove","target":"root"}]',
      '[1.5e300]',
    ]) {
      const [a, b] = both(['edit', 'ui/dashboard.tui', '-'], ops);
      expect(b, ops).toEqual(a);
    }
  });

  it('MCP: the same tools apart from the layout argument', () => {
    const lines =
      [
        '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"t","version":"0"}}}',
        '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}',
        '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"render","arguments":{"file":"ui/gallery.tui"}}}',
        '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"check","arguments":{"file":"ui/edge.tui","width":40}}}',
      ].join('\n') + '\n';
    const rs = spawnSync(join(RS!, 'target', 'debug', 'tuistudio-mcp'), [], {
      cwd: dir,
      input: lines,
      encoding: 'utf8',
    });
    const mine = spawnSync(process.execPath, [ts['tuistudio-mcp']], {
      cwd: dir,
      input: lines,
      encoding: 'utf8',
    });
    const [a, b] = [rs.stdout, mine.stdout].map((s) =>
      s
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l))
    );
    const withoutLayout = (v: unknown) =>
      JSON.parse(
        JSON.stringify(v, (k, x) =>
          k === 'Mode' || k === 'layout' || k === 'version' ? undefined : x
        )
      );
    expect(withoutLayout(b[0])).toEqual(withoutLayout(a[0]));
    expect(withoutLayout(b[1])).toEqual(withoutLayout(a[1]));
    expect(b.slice(2)).toEqual(a.slice(2));
  });
});
