// `tuistudio-mcp`: TUIStudio for coding agents, over MCP on stdio.
//
// The same calls as the `tuistudio` command: render a design as the cells a
// terminal shows, inspect its tree, check it (and the program's code), look
// up component types, and change it with structured edits that are
// validated before the file is written. Paths are relative to the folder the
// server was started in, which is the project the agent works on.
//
// First a port of the Rust rewrite's server (built on rmcp), with the same
// tools, arguments, results and errors; the work is cli/commands.ts, shared
// with the command line. MCP over stdio is
// JSON-RPC, one message per line, and a tools-only server needs four methods
// of it, so it is written out here rather than taken from the SDK.

import { dirname } from 'node:path';
import type { RenderOptions } from '../src/core';
import { describe, formatIssue, inspect } from '../src/model';
import { JsonError, parse, type JNode } from '../src/model/json';
import { readOps } from '../src/model/edit';
import { debugStr } from '../src/model/rust';
import { bool, invalidType, missingField, string, unplaced, unsigned } from '../src/model/serde';
import {
  checkDesign,
  checkLine,
  createDesign,
  editDesign,
  generateCode,
  renderText,
  writeCode,
} from './commands';
import { MAX_SIZE, join, load } from './files';
import * as gen from './gen';
import { TOOLS } from './tools';

declare const __TUISTUDIO_VERSION__: string;
const VERSION = typeof __TUISTUDIO_VERSION__ === 'string' ? __TUISTUDIO_VERSION__ : '0.0.0';

export const INSTRUCTIONS = `TUIStudio designs terminal user interfaces. A design is a .tui file (JSON, version 1) in the project, usually under ui/. The person shapes it in the TUIStudio editor; you read it as the spec for the program's UI and keep code and design in step.

- render: the design as the exact terminal cells, with a legend naming every component and the cells it occupies. Use it to see the design.
- inspect: the component tree, only what differs from each type's defaults.
- check: problems in the design, and with code_dir, event handlers the design names that the code does not define. Run it after changing code or design.
- components: the component types and their props.
- edit: change a design with operations (add, set, move, remove, set_meta). Prefer it to rewriting the JSON: it keeps everything else exactly as it was and refuses edits that would add errors.
- new_design: start a new .tui file.
- generate: the design as source code that draws exactly what render shows: target ratatui (a Rust module with a render function), bubbletea (a Go file with a View function, Lip Gloss v2), textual (a Python module with a Textual widget), ink (a TSX module with an Ink component) or opentui (a TypeScript module with an OpenTUI Renderable, for Bun) or blessed (a JavaScript module with a Blessed box, drawn in 256 colours without italic, dim or strikethrough, which Blessed cannot show), tview (a Go file with a tview primitive on tcell) or notcurses (a C header with a function drawing onto a plane; no dim, and reverse drawn by swapping colours). Write it to a file the program owns and regenerate it when the design changes.

Components are referred to by id or by name; names are what code uses, so keep them unique and meaningful. Event values are handler function names the program must provide.`;

/** Protocol versions answered as asked; any other gets the newest. */
const PROTOCOLS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];

/** A tool's failure, returned to the agent as an error result. */
class ToolError extends Error {}

// ------------------------------------------------------------------ arguments

type Read = (v: JNode) => unknown;
const text: Read = (v) => string(v, unplaced);
const u16: Read = (v) => unsigned(v, 'u16', unplaced);
/** A width or height: a u16, then 1 to MAX_SIZE (a huge render could exhaust memory). */
const size: Read = (v) => {
  const n = u16(v) as number;
  if (n < 1 || n > MAX_SIZE)
    throw new ToolError(`size ${n} is out of range: width and height are 1 to ${MAX_SIZE}`);
  return n;
};
const flag: Read = (v) => bool(v, unplaced);
const ops: Read = (v) => readOps(v, null);

/** A tool's arguments: each field's reader and whether it is required (`Option` fields may be null). */
type Spec = Record<string, [Read, boolean]>;

/** The arguments as serde reads them from a JSON object: unknown keys ignored, a repeated key's last value. */
function args(v: JNode, spec: Spec): Record<string, any> {
  const out: Record<string, any> = {};
  try {
    if (v.t !== 'obj') throw invalidType(v, 'a map', unplaced);
    // Document order with repeated keys at their first place, as an IndexMap keeps them.
    const order: string[] = [];
    for (const e of v.entries) if (!order.includes(e.key)) order.push(e.key);
    const last = new Map(v.entries.map((e) => [e.key, e.value]));
    for (const key of order) {
      const f = spec[key];
      if (!f) continue;
      const value = last.get(key)!;
      out[key] = !f[1] && value.t === 'null' ? undefined : f[0](value);
    }
    for (const [key, [, required]] of Object.entries(spec)) {
      if (required && !last.has(key)) throw missingField(key, v, unplaced);
    }
  } catch (e) {
    if (e instanceof JsonError)
      throw new ToolError(`failed to deserialize parameters: ${e.message}`);
    throw e;
  }
  return out;
}

const VIEW: Spec = {
  file: [text, true],
  width: [size, false],
  height: [size, false],
  responsive: [flag, false],
};

// ---------------------------------------------------------------------- tools

export class Server {
  root: string;

  constructor(root: string) {
    this.root = root;
  }

  path(file: string): string {
    return join(this.root, file);
  }

  load(file: string) {
    const p = this.path(file);
    return load(p, p);
  }

  opts(a: Record<string, any>): RenderOptions {
    // Unset (0): the design's Screen size, as the command line (`sized`).
    return { width: a.width ?? 0, height: a.height ?? 0, responsive: a.responsive ?? false };
  }

  /** The design as terminal cells, followed by a legend of its components. */
  render(v: JNode): string {
    const a = args(v, { ...VIEW, legend: [flag, false] });
    const path = this.path(a.file);
    return renderText(path, this.opts(a), a.legend ?? true);
  }

  /** The design as source code for a framework, drawing exactly what render shows. */
  generate(v: JNode): string {
    const a = args(v, {
      file: [text, true],
      target: [text, true],
      package: [text, false],
      width: [size, false],
      height: [size, false],
      responsive: [flag, false],
      output: [text, false],
    });
    const pkg = a.package ?? 'ui';
    const { code, gaps } = generateCode(a.target, this.path(a.file), this.opts(a), pkg);
    if (a.output === undefined) return code;
    const path = this.path(a.output);
    writeCode(path, code);
    const count = code.split('\n').length - (code.endsWith('\n') ? 1 : 0);
    let msg = `wrote ${path} (${code === '' ? 0 : count} lines)`;
    for (const f of gen.writeSupportFiles(a.target, pkg, dirname(path))) {
      msg += `\nwrote ${f} (the kit the code draws with)`;
    }
    for (const g of gaps) msg += `\n${a.target} cannot draw as designed: ${g}`;
    return msg;
  }

  /** The component tree: names, types, ids, events, and what differs from each type's defaults. */
  inspect(v: JNode): string {
    const a = args(v, { file: [text, true] });
    return inspect.text(this.load(a.file));
  }

  /** Problems in the design, and with code_dir, event handlers missing from the code. */
  check(v: JNode): string {
    const a = args(v, { ...VIEW, code_dir: [text, false] });
    const opts = this.opts(a);
    const dir = a.code_dir === undefined ? undefined : this.path(a.code_dir);
    const code = dir === undefined ? undefined : { path: dir, shown: dir };
    const report = checkDesign(this.path(a.file), opts, code);
    const out = report.issues.map((i) => formatIssue(i) + '\n').join('');
    return out + checkLine(a.file, report, a.code_dir);
  }

  /** The component types, or one type in full. */
  components(v: JNode): string {
    const a = args(v, { type: [text, false] });
    return describe(a.type);
  }

  /** Change a design with structured operations and save it, all or nothing. */
  edit(v: JNode): string {
    const a = args(v, { file: [text, true], ops: [ops, true] });
    const path = this.path(a.file);
    const { done, problems } = editDesign(path, a.ops);
    let out = done.map((d) => d + '\n').join('') + `saved ${path}`;
    if (problems !== undefined) out += `; ${problems}, see check`;
    return out;
  }

  /** Create a new, empty design: a Screen of the given size. */
  new_design(v: JNode): string {
    const a = args(v, {
      file: [text, true],
      name: [text, true],
      width: [size, false],
      height: [size, false],
      theme: [text, false],
    });
    const path = this.path(a.file);
    createDesign(path, a.name, a.width ?? 80, a.height ?? 24, a.theme ?? 'dracula');
    return `created ${path} with a Screen named ${debugStr(a.name)} (id root)`;
  }

  /** One JSON-RPC message (a line); the response line, or undefined for none. */
  handle(line: string): string | undefined {
    const parsed = parse(line);
    const failed = (code: number, message: string) =>
      `{"jsonrpc":"2.0","id":null,"error":${JSON.stringify({ code, message })}}`;
    if (parsed.error || !parsed.root) return failed(-32700, 'parse error');
    if (parsed.root.t !== 'obj') return failed(-32600, 'invalid request');
    const msg = new Map(parsed.root.entries.map((e) => [e.key, e.value]));
    const method = msg.get('method');
    const id = msg.get('id');
    if (method === undefined) return undefined; // a response: nothing to answer
    if (id !== undefined && id.t !== 'null' && id.t !== 'str' && id.t !== 'num') {
      return failed(-32600, 'invalid request: id must be a string or a number');
    }
    if (method.t !== 'str') return id === undefined ? undefined : failed(-32600, 'invalid request');
    if (id === undefined || id.t === 'null') return undefined; // a notification
    // The id as the client wrote it: a number read into a double loses digits.
    const idJson = id.t === 'num' ? id.raw : JSON.stringify(id.v);
    const reply = (body: object) =>
      `{"jsonrpc":"2.0","id":${idJson},${JSON.stringify(body).slice(1)}`;
    const error = (code: number, message: string) => reply({ error: { code, message } });
    const params = msg.get('params');
    switch (method.v) {
      case 'initialize': {
        const asked =
          params?.t === 'obj'
            ? params.entries.find((e) => e.key === 'protocolVersion')?.value
            : undefined;
        const version =
          asked?.t === 'str' && PROTOCOLS.includes(asked.v)
            ? asked.v
            : PROTOCOLS[PROTOCOLS.length - 1];
        return reply({
          result: {
            protocolVersion: version,
            capabilities: { tools: {} },
            serverInfo: { name: 'tuistudio', version: VERSION },
            instructions: INSTRUCTIONS,
          },
        });
      }
      case 'ping':
        return reply({ result: {} });
      case 'tools/list':
        return reply({ result: { tools: TOOLS } });
      case 'tools/call': {
        if (params?.t !== 'obj') return error(-32602, 'invalid params: tools/call needs an object');
        const get = (k: string) => params.entries.find((e) => e.key === k)?.value;
        const name = get('name');
        const argv = get('arguments');
        if (name?.t !== 'str' || (argv !== undefined && argv.t !== 'obj' && argv.t !== 'null')) {
          return error(-32602, 'invalid params: a tool name and an arguments object');
        }
        // Each tool listed in TOOLS is the method of the same name.
        const tool = TOOLS.some((t) => t.name === name.v)
          ? (this as unknown as Record<string, (v: JNode) => string>)[name.v]
          : undefined;
        if (typeof tool !== 'function') return error(-32602, 'tool not found');
        const input: JNode =
          argv && argv.t === 'obj' ? argv : { t: 'obj', entries: [], s: -1, e: -1, done: true };
        let text: string;
        let isError = false;
        try {
          text = tool.call(this, input);
        } catch (e) {
          if (!(e instanceof Error)) throw e;
          text = e.message;
          isError = true;
        }
        return reply({ result: { content: [{ type: 'text', text }], isError } });
      }
      default:
        return error(-32601, method.v);
    }
  }
}

/** Serve on stdin and stdout until stdin closes. */
export function serve(server: Server): void {
  let buffered = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk: string) => {
    buffered += chunk;
    let nl: number;
    while ((nl = buffered.indexOf('\n')) >= 0) {
      const line = buffered.slice(0, nl);
      buffered = buffered.slice(nl + 1);
      const out = server.handle(line);
      if (out !== undefined) process.stdout.write(out + '\n');
    }
  });
  process.stdin.on('end', () => {
    const out = buffered.trim() ? server.handle(buffered) : undefined;
    if (out !== undefined) process.stdout.write(out + '\n');
  });
}

if (typeof __TUISTUDIO_VERSION__ === 'string' && !process.env.TUISTUDIO_NO_MAIN) {
  if (process.argv.slice(2).some((a) => a === '--help' || a === '-h')) {
    process.stdout.write(
      "tuistudio-mcp: TUIStudio's MCP server on stdio.\n\n" +
        'Add it to Claude Code from the project folder:\n  claude mcp add tuistudio -- tuistudio-mcp\n\n' +
        'Paths in tool calls are relative to the folder it starts in.\n'
    );
  } else {
    serve(new Server(process.cwd()));
  }
}
