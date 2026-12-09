// The designs the generators are checked with: every sample design at the
// editor's 80x25, and edge.tui (which reaches the cell-by-cell paths) at 60x14,
// as in tuistudio-rs crates/gen/tests/common.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Design, RenderOptions } from '../../src/core';

export const DESIGNS_DIR = join(__dirname, '..', 'layout', 'designs');

export interface Sample {
  name: string;
  path: string;
  opts: RenderOptions;
}

export function designs(): Sample[] {
  const names = readdirSync(DESIGNS_DIR)
    .filter((f) => f.endsWith('.tui') && f !== 'edge.tui')
    .map((f) => f.slice(0, -4))
    .sort();
  const out: Sample[] = names.map((name) => ({
    name,
    path: join(DESIGNS_DIR, `${name}.tui`),
    opts: { width: 80, height: 25, responsive: false },
  }));
  out.push({
    name: 'edge',
    path: join(DESIGNS_DIR, 'edge.tui'),
    opts: { width: 60, height: 14, responsive: false },
  });
  return out;
}

export function load(path: string): Design {
  return JSON.parse(readFileSync(path, 'utf8')) as Design;
}
