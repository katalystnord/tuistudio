// The generators' code for every sample design and edge.tui, byte for byte
// (golden/<design>.<target><extension>). The files were first written by the
// Rust rewrite's `tuistudio generate` (2026-12-09), which these generators
// matched exactly; the Rust rewrite is gone and they own the files now.
// Ratatui code is laid out with rustfmt and Bubble Tea code with gofmt, so
// this runs them too and is skipped where they are missing. The other six are
// written laid out and take no formatter, so their code must also equal the
// golden files unformatted, as the browser writes it.
//
// After a deliberate change to a generator, rewrite the files and review the
// diff:   UPDATE_GOLDEN=1 npx vitest run tests/gen/golden.test.ts

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { TARGETS, generate, type Target } from '../../src/gen';
import { designs, load } from './designs';
import { formattersInstalled, nodeFormatter } from './format';

const GOLDEN = join(__dirname, 'golden');
const golden = (design: string, target: Target) =>
  join(GOLDEN, `${design}.${target.id}${target.extension}`);
/** The targets whose code is laid out with rustfmt or gofmt. */
const FORMATTED = ['ratatui', 'bubbletea'];

if (process.env.UPDATE_GOLDEN) {
  for (const d of designs()) {
    for (const t of TARGETS) {
      const format = FORMATTED.includes(t.id) ? nodeFormatter : undefined;
      const code = generate(t.id, load(d.path), d.opts, d.name, 'ui', `${d.name}.tui`, format);
      writeFileSync(golden(d.name, t), code);
    }
  }
}

describe.skipIf(!formattersInstalled())('generated code equals the golden files', () => {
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

describe('generated code equals the golden files, unformatted', () => {
  for (const d of designs()) {
    for (const t of TARGETS.filter((t) => !FORMATTED.includes(t.id))) {
      test(`${d.name} ${t.id}`, () => {
        const code = generate(t.id, load(d.path), d.opts, d.name, 'ui', `${d.name}.tui`);
        expect(code).toBe(readFileSync(golden(d.name, t), 'utf8'));
      });
    }
  }
});
