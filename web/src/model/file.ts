// Loading and saving `.tui` v1 files.
//
// A file is a contract with its users (people, agents, the CLI), so loading is
// lenient and saving is lossless, as in the Rust rewrite's model.rs: what the
// editor does not understand is kept. The tree itself is held by the component
// store as loaded, unknown keys included; this keeps the rest of the file
// (unknown top-level keys and unknown `meta` keys) and the order of its keys.

import type { ComponentNode } from '../types';

type Json = Record<string, unknown>;

/** A `.tui` v1 file as parsed: the known fields, and anything else it holds. */
export interface TuiFile {
  version: string;
  meta?: { name?: string; theme?: string; savedAt?: string; [key: string]: unknown };
  tree: ComponentNode;
  [key: string]: unknown;
}

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Parse a `.tui` file. Like the editor always has, it accepts version "1" with a
 * tree object and nothing else checks the contents: `lint` reports problems.
 */
export function parseDesign(text: string): { design: TuiFile } | { error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { error: `not a valid .tui file: ${(e as Error).message}` };
  }
  if (!isObject(data)) return { error: 'not a valid .tui file: expected an object' };
  if (data.version !== '1') {
    return {
      error: `unsupported .tui version ${JSON.stringify(data.version)} (this editor reads version "1")`,
    };
  }
  if (!isObject(data.tree)) return { error: 'not a valid .tui file: no tree' };
  return { design: data as TuiFile };
}

/**
 * The file to save: the opened file (if any) with its version, meta name,
 * theme and save time and its tree replaced, every other key kept in place.
 * Without an opened file it is `{ version, meta: { name, theme, savedAt }, tree }`,
 * as the editor has always written. The design's name follows the root
 * component's name, as before.
 */
export function designForSave(
  opened: Json | null,
  tree: ComponentNode,
  theme: string,
  savedAt: string = new Date().toISOString()
): TuiFile {
  const base = opened ?? {};
  const meta = isObject(base.meta) ? base.meta : {};
  return { ...base, version: '1', meta: { ...meta, name: tree.name, theme, savedAt }, tree };
}

/** Two-space indented JSON, as the editor writes it. */
export function serializeDesign(file: TuiFile): string {
  return JSON.stringify(file, null, 2);
}
