// Reading and writing files for the command line and the MCP server, with
// the messages the Rust rewrite gives (Rust's io::Error text, "only .tui
// files can be written").

import { constants } from 'node:os';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join as joinPath } from 'node:path';
import { loadTui, serializeDesign, type TuiFile } from '../src/model';

/** strerror's text for the errors a file operation meets, as Rust prints them. */
const STRERROR: Record<string, string> = {
  ENOENT: 'No such file or directory',
  EACCES: 'Permission denied',
  EPERM: 'Operation not permitted',
  EISDIR: 'Is a directory',
  ENOTDIR: 'Not a directory',
  EEXIST: 'File exists',
  ENOSPC: 'No space left on device',
  EROFS: 'Read-only file system',
  ELOOP: 'Too many levels of symbolic links',
  ENAMETOOLONG: 'File name too long',
  EBUSY: 'Device or resource busy',
  EXDEV: 'Invalid cross-device link',
  EMFILE: 'Too many open files',
};

/** An error as Rust's `io::Error` displays it: `No such file or directory (os error 2)`. */
export function ioMessage(e: unknown): string {
  const err = e as NodeJS.ErrnoException;
  if (err?.code === 'UTF8') return err.message;
  const errno = err?.code ? (constants.errno as Record<string, number>)[err.code] : undefined;
  if (err?.code && errno !== undefined)
    return `${STRERROR[err.code] ?? err.code} (os error ${errno})`;
  return String(err?.message ?? e);
}

const utf8 = new TextDecoder('utf-8', { fatal: true });

/** `std::fs::read_to_string`: the text, refusing bytes that are not UTF-8. */
export function readText(path: string | number): string {
  const bytes = readFileSync(path);
  try {
    return utf8.decode(bytes);
  } catch {
    throw Object.assign(new Error('stream did not contain valid UTF-8'), { code: 'UTF8' });
  }
}

/** `Path::join` as Rust does it: an absolute `p` replaces `root`. */
export function join(root: string, p: string): string {
  if (isAbsolute(p)) return p;
  return root.endsWith('/') ? root + p : `${root}/${p}`;
}

/** A design from `path`; errors as `path: message`, `shown` naming the file. */
export function load(path: string, shown = path): TuiFile {
  let text: string;
  try {
    text = readText(path);
  } catch (e) {
    throw new Error(`${shown}: ${ioMessage(e)}`);
  }
  return parse(text, shown);
}

/** A design from the text of the file `shown`. */
export function parse(text: string, shown: string): TuiFile {
  const r = loadTui(text);
  if ('error' in r) throw new Error(`${shown}: ${r.error}`);
  return r.design;
}

/** Rust's `Path::extension`: after the last dot of the file name, unless the name starts with it. */
/** The largest width or height a render or a new design takes, in cells. */
export const MAX_SIZE = 1000;

/** Refuse to write generated code over a design. */
export function refuseDesignOutput(path: string): void {
  if (extension(path) === 'tui') {
    throw new Error(`${path}: generated code cannot be written to a .tui file (the design)`);
  }
}

function extension(path: string): string | undefined {
  const name = path.replace(/\/+$/, '').split('/').pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1) : undefined;
}

/**
 * Write a design through a temporary file beside it, so a reader watching the
 * folder (the editor, an agent) never sees half a file. Refuses any other
 * extension than .tui, so a slip cannot overwrite source code. The design is
 * written as it is held: key order and unknown keys kept.
 */
export function save(path: string, design: TuiFile, shown = path): void {
  if (extension(path) !== 'tui') throw new Error(`${shown}: only .tui files can be written`);
  // A folder of its own beside the design: two writers never share a
  // temporary file, and nothing is left behind when a step fails.
  let tmpDir: string;
  try {
    tmpDir = mkdtempSync(joinPath(dirname(path), `.${basename(path)}.`));
  } catch (e) {
    throw new Error(`${shown}: ${ioMessage(e)}`);
  }
  const tmp = joinPath(tmpDir, basename(path));
  try {
    try {
      writeFileSync(tmp, serializeDesign(design) + '\n');
    } catch (e) {
      throw new Error(`${shown}: ${ioMessage(e)}`);
    }
    try {
      renameSync(tmp, path);
    } catch (e) {
      throw new Error(`${shown}: ${ioMessage(e)}`);
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

export const exists = (path: string) => existsSync(path);

export function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
