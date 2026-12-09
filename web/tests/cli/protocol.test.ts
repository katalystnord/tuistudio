// The MCP server's JSON-RPC and tool edges, called directly (Server.handle
// takes a line and returns the reply line). From the review, 2026-12-09.

import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { Server } from '../../cli/mcp';

const dir = mkdtempSync(join(tmpdir(), 'tuistudio-protocol-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
cpSync(join(__dirname, '../layout/designs/dashboard.tui'), join(dir, 'd.tui'));
const server = new Server(dir);

const reply = (line: string) => {
  const out = server.handle(line);
  return out === undefined ? undefined : JSON.parse(out);
};
const call = (name: string, args: object) => {
  const r = reply(
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    })
  );
  return [r.result.content[0].text as string, r.result.isError as boolean] as const;
};

test('a large numeric id comes back exactly as sent', () => {
  const out = server.handle('{"jsonrpc":"2.0","id":12345678901234567890,"method":"ping"}')!;
  expect(out).toContain('"id":12345678901234567890,');
});

test('JSON-RPC errors carry the right codes', () => {
  expect(reply('not json')).toMatchObject({ id: null, error: { code: -32700 } });
  expect(reply('[1, 2]')).toMatchObject({ id: null, error: { code: -32600 } });
  expect(reply('{"jsonrpc":"2.0","id":true,"method":"ping"}')).toMatchObject({
    id: null,
    error: { code: -32600 },
  });
  expect(reply('{"jsonrpc":"2.0","id":2,"method":"tools/call","params":"x"}')).toMatchObject({
    id: 2,
    error: { code: -32602 },
  });
  expect(reply('{"jsonrpc":"2.0","id":3,"method":"nope"}')).toMatchObject({
    error: { code: -32601 },
  });
  // notifications and responses get no reply
  expect(reply('{"jsonrpc":"2.0","method":"notifications/initialized"}')).toBeUndefined();
  expect(reply('{"jsonrpc":"2.0","id":4,"result":{}}')).toBeUndefined();
});

test('a render is limited to 1000 x 1000 cells', () => {
  const [text, isError] = call('render', { file: 'd.tui', width: 65535, height: 65535 });
  expect(isError).toBe(true);
  expect(text).toContain('1 to 1000');
  expect(call('render', { file: 'd.tui', width: 0 })[1]).toBe(true);
  expect(call('new_design', { file: 'n.tui', name: 'n', width: 5000 })[1]).toBe(true);
  expect(call('render', { file: 'd.tui', width: 1000, height: 3, legend: false })[1]).toBe(false);
});

test('generate refuses to write code over a design', () => {
  const before = readFileSync(join(dir, 'd.tui'), 'utf8');
  const [text, isError] = call('generate', { file: 'd.tui', target: 'ink', output: 'd.tui' });
  expect(isError).toBe(true);
  expect(text).toContain('.tui');
  expect(readFileSync(join(dir, 'd.tui'), 'utf8')).toBe(before);
});

test('edit counts errors already in the design as errors, not warnings', () => {
  cpSync(join(__dirname, '../layout/designs/edge.tui'), join(dir, 'e.tui'));
  const [text, isError] = call('edit', {
    file: 'e.tui',
    ops: [{ op: 'set', target: 't', props: { content: 'x' } }],
  });
  expect(isError).toBe(false);
  expect(text).toMatch(/; 4 error\(s\), 0 warning\(s\), see check$/);
});

test('an edit can set a key named __proto__', () => {
  const [, isError] = call('edit', {
    file: 'd.tui',
    ops: [{ op: 'set', target: 'title', props: JSON.parse('{"__proto__": {"x": 1}}') }],
  });
  expect(isError).toBe(false);
  const saved = readFileSync(join(dir, 'd.tui'), 'utf8');
  expect(saved).toContain('"__proto__"');
});

test('a save leaves no temporary file behind', () => {
  call('edit', { file: 'd.tui', ops: [{ op: 'set', target: 'title', props: { content: 'y' } }] });
  expect(readdirSync(dir).filter((f) => f.startsWith('.') || f.endsWith('.tmp'))).toEqual([]);
  expect(existsSync(join(dir, 'd.tui'))).toBe(true);
});
