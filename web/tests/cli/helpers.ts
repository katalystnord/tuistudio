// Shared by the command line tests: the bundles built as `npm run build:cli`
// builds them (into a temporary folder, once per test file), run as a person
// or an agent runs them.

import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const web = join(__dirname, '..', '..');
export const designs = join(web, 'tests', 'layout', 'designs');

let built: Promise<Record<string, string>> | undefined;

/** The paths of tuistudio.mjs and tuistudio-mcp.mjs, freshly built. */
export function bundles(): Promise<Record<string, string>> {
  built ??= (async () => {
    const { buildCli } = await import(join(web, 'scripts', 'build-cli.mjs'));
    return buildCli(mkdtempSync(join(tmpdir(), 'tuistudio-cli-build-')));
  })();
  return built;
}

/** A fresh folder holding a copy of the sample designs in `ui/`. */
export function project(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tuistudio-cli-test-'));
  mkdirSync(join(dir, 'ui'));
  cpSync(designs, join(dir, 'ui'), { recursive: true });
  return dir;
}

export const remove = (dir: string) => rmSync(dir, { recursive: true, force: true });

export interface Ran {
  code: number | null;
  stdout: string;
  stderr: string;
}

export function runBin(bin: string, args: string[], cwd: string, input?: string): Ran {
  const r = spawnSync(process.execPath, [bin, ...args], {
    cwd,
    input,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** JSON-RPC lines over a server's stdio, as an agent's client sends them. */
export class Client {
  child: ChildProcessWithoutNullStreams;
  private buffer = '';
  private waiting = new Map<number | string, (msg: any) => void>();
  private nextId = 0;

  constructor(bin: string, cwd: string) {
    this.child = spawn(process.execPath, [bin], { cwd });
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk: string) => {
      this.buffer += chunk;
      let nl: number;
      while ((nl = this.buffer.indexOf('\n')) >= 0) {
        const msg = JSON.parse(this.buffer.slice(0, nl));
        this.buffer = this.buffer.slice(nl + 1);
        this.waiting.get(msg.id)?.(msg);
      }
    });
  }

  send(msg: object) {
    this.child.stdin.write(JSON.stringify(msg) + '\n');
  }

  /** The whole response message. */
  raw(method: string, params?: unknown): Promise<any> {
    const id = ++this.nextId;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.send({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
    });
  }

  async request(method: string, params?: unknown): Promise<any> {
    const msg = await this.raw(method, params);
    if (msg.error) throw new Error(JSON.stringify(msg.error));
    return msg.result;
  }

  /** A tool's text and whether it is an error. */
  async call(name: string, args: object): Promise<[string, boolean]> {
    const r = await this.request('tools/call', { name, arguments: args });
    return [r.content.map((c: any) => c.text).join(''), r.isError === true];
  }

  async initialize() {
    const init = await this.request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'test', version: '0' },
    });
    this.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return init;
  }

  close() {
    this.child.kill();
  }
}
