// Checks between a design and the program's source code, ported from the
// Rust rewrite (tuistudio-rs, crates/core/src/code.rs). They work for any
// language because they only look for identifiers.

import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { isIdentifier, type Issue, type TuiFile } from '../src/model';
import { debugStr } from '../src/model/rust';
import { isDir } from './files';

/** Folders that hold dependencies or build output, never the program's own code. */
const SKIP_DIRS = [
  'target',
  'node_modules',
  'dist',
  'build',
  'vendor',
  '__pycache__',
  '.venv',
  'venv',
  'zig-out',
];

/** Files larger than this are not source code. */
const MAX_FILE = 2 * 1024 * 1024;

type Node = { id: string; type: string; name?: unknown; events?: unknown; children?: unknown };

/** Bytewise order of names, as Rust sorts `OsString`s. */
const byBytes = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));

/**
 * One issue per handler that no source file under `dir` mentions as a whole
 * identifier. The issue sits on the first component that uses the handler.
 * `shown` is the folder as messages name it.
 */
export function handlersInCode(file: TuiFile, dir: string, shown: string): Issue[] {
  const handlers = new Map<string, Omit<Issue, 'severity' | 'message'>>();
  const walk = (n: Node) => {
    const events =
      n.events && typeof n.events === 'object' ? (n.events as Record<string, unknown>) : {};
    for (const [event, h] of Object.entries(events)) {
      if (typeof h === 'string' && isIdentifier(h) && !handlers.has(h)) {
        handlers.set(h, {
          id: n.id,
          name: typeof n.name === 'string' ? n.name : '',
          type: n.type,
          field: `events.${event}`,
        });
      }
    }
    for (const c of Array.isArray(n.children) ? (n.children as Node[]) : []) walk(c);
  };
  walk(file.tree as unknown as Node);
  if (handlers.size === 0) return [];
  if (!isDir(dir)) throw new Error(`${shown}: not a folder`);
  let missing = [...handlers.keys()].sort(byBytes);
  for (const f of sourceFiles(dir)) {
    if (missing.length === 0) break;
    let bytes: Buffer;
    try {
      bytes = readFileSync(f);
    } catch {
      continue;
    }
    if (bytes.includes(0)) continue; // binary
    const text = bytes.toString('utf8');
    missing = missing.filter((h) => !containsIdentifier(text, h));
  }
  return missing.map((h) => ({
    severity: 'error',
    ...handlers.get(h)!,
    message: `handler ${debugStr(h)} does not appear in the code under ${shown}`,
  }));
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  entries.sort((a, b) => byBytes(a.name, b.name));
  for (const e of entries) {
    const path = `${dir.endsWith('/') ? dir : dir + '/'}${e.name}`;
    if (e.isDirectory()) {
      if (!e.name.startsWith('.') && !SKIP_DIRS.includes(e.name)) sourceFiles(path, out);
    } else if (e.isFile() && !e.name.endsWith('.tui')) {
      try {
        if (lstatSync(path).size <= MAX_FILE) out.push(path);
      } catch {
        // gone since the listing
      }
    }
  }
  return out;
}

const IDENT = /[\p{Alphabetic}\p{N}_]/u;

/** Whether `word` occurs in `text` with no identifier character on either side. */
export function containsIdentifier(text: string, word: string): boolean {
  let from = 0;
  for (;;) {
    const i = text.indexOf(word, from);
    if (i < 0) return false;
    const before = Array.from(text.slice(Math.max(0, i - 2), i)).pop();
    const after = Array.from(text.slice(i + word.length, i + word.length + 2))[0];
    if (!(before && IDENT.test(before)) && !(after && IDENT.test(after))) return true;
    from = i + word.length;
  }
}
