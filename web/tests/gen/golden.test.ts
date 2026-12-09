// The generators against the Rust ones: for every sample design and edge.tui,
// each target's code must equal, byte for byte, what tuistudio-rs's
// `tuistudio generate` writes (golden/<design>.<target><extension>).
// The Rust generators lay out Ratatui code with rustfmt and Bubble Tea code
// with gofmt, so this runs them too and is skipped where they are missing.
// The other six are written laid out and take no formatter, so their code
// must also equal the golden files unformatted, as the browser writes it.
//
// Refresh the files from the Rust CLI (after `cargo build -p tuistudio-cli`):
//   TUISTUDIO_RS=../../tuistudio-rs npx vitest run tests/gen/golden.test.ts

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { TARGETS, generate, type Target } from '../../src/gen';
import { designs, load } from './designs';
import { formattersInstalled, nodeFormatter } from './format';

const GOLDEN = join(__dirname, 'golden');
const golden = (design: string, target: Target) =>
  join(GOLDEN, `${design}.${target.id}${target.extension}`);
/** The targets the Rust generators pipe through rustfmt or gofmt. */
const FORMATTED = ['ratatui', 'bubbletea'];

const rs = process.env.TUISTUDIO_RS;
if (rs) {
  const bin = join(resolve(rs), 'target', 'debug', 'tuistudio');
  for (const d of designs()) {
    for (const t of TARGETS) {
      const args = ['generate', t.id, d.path, '--size', `${d.opts.width}x${d.opts.height}`];
      writeFileSync(golden(d.name, t), execFileSync(bin, args, { encoding: 'utf8' }));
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
        expect(code).toBe(readFileSync(golden(d.name, t), 'utf8'));
      });
    }
  }
});

describe('generated code equals the Rust generators, unformatted', () => {
  for (const d of designs()) {
    for (const t of TARGETS.filter((t) => !FORMATTED.includes(t.id))) {
      test(`${d.name} ${t.id}`, () => {
        const code = generate(t.id, load(d.path), d.opts, d.name, 'ui', `${d.name}.tui`);
        expect(code).toBe(readFileSync(golden(d.name, t), 'utf8'));
      });
    }
  }
});
