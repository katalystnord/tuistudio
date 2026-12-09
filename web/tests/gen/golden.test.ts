// The generators against the Rust ones: for every sample design and edge.tui,
// the Ratatui, Bubble Tea and tview code must equal, byte for byte, what
// tuistudio-rs's `tuistudio generate` writes (golden/<design>.<target>.rs|go).
// The Rust generators lay out Ratatui code with rustfmt and Bubble Tea code
// with gofmt, so this runs them too and is skipped where they are missing.
//
// Refresh the files from the Rust CLI (after `cargo build -p tuistudio-cli`):
//   TUISTUDIO_RS=../../tuistudio-rs npx vitest run tests/gen/golden.test.ts

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { TARGETS, generate } from '../../src/gen';
import { designs, load } from './designs';
import { formattersInstalled, nodeFormatter } from './format';

const GOLDEN = join(__dirname, 'golden');
const golden = (design: string, target: string) =>
  join(GOLDEN, `${design}.${target}${target === 'ratatui' ? '.rs' : '.go'}`);

const rs = process.env.TUISTUDIO_RS;
if (rs) {
  const bin = join(resolve(rs), 'target', 'debug', 'tuistudio');
  for (const d of designs()) {
    for (const t of TARGETS) {
      const args = ['generate', t.id, d.path, '--size', `${d.opts.width}x${d.opts.height}`];
      writeFileSync(golden(d.name, t.id), execFileSync(bin, args, { encoding: 'utf8' }));
    }
  }
}

describe.skipIf(!formattersInstalled())('generated code equals the Rust generators', () => {
  for (const d of designs()) {
    for (const t of TARGETS) {
      test(`${d.name} ${t.id}`, () => {
        const code = generate(
          t.id,
          load(d.path),
          d.opts,
          d.name,
          'ui',
          `${d.name}.tui`,
          nodeFormatter
        );
        expect(code).toBe(readFileSync(golden(d.name, t.id), 'utf8'));
      });
    }
  }
});
