// The Textual generator, proven like the others: a Python module per design
// (the samples and edge.tui), which must pass `ruff check` and `ruff format
// --check`, run in one Textual app in a pseudo-terminal and compared with the
// core's render, cell by cell (tests/textual.rs in tuistudio-rs crates/gen).
//
// Needs uv; the virtual environment (Textual 8.2.8, ruff) is made in
// node_modules/.cache/tuistudio-gen/textual-check on the first run.

import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { generate, pascal } from '../../src/gen';
import { designs, load, type Sample } from './designs';
import { CACHE, checkAll, must, run, write } from './harness';

const DIR = join(CACHE, 'textual-check');
const TEXTUAL = 'textual==8.2.8';

function build(samples: Sample[]): string {
  const python = join(DIR, '.venv', 'bin', 'python');
  const marker = join(DIR, '.venv', 'installed');
  let installed = '';
  try {
    installed = readFileSync(marker, 'utf8');
  } catch {
    installed = '';
  }
  if (installed !== TEXTUAL) {
    write(join(DIR, '.keep'), '');
    must('uv', ['venv', '--quiet', '.venv'], 'uv venv', { cwd: DIR });
    must(
      'uv',
      ['pip', 'install', '--quiet', '--python', '.venv/bin/python', TEXTUAL, 'ruff'],
      'uv pip install',
      { cwd: DIR }
    );
    writeFileSync(marker, TEXTUAL);
  }
  // Only this run's files.
  rmSync(join(DIR, 'ui'), { recursive: true, force: true });
  write(join(DIR, 'ui', '__init__.py'), '');
  let classes = '';
  for (const s of samples) {
    write(
      join(DIR, 'ui', `${s.name}.py`),
      generate('textual', load(s.path), s.opts, s.name, 'ui', `${s.name}.tui`)
    );
    classes += `    "${s.name}": "${pascal(s.name)}",\n`;
  }
  write(
    join(DIR, 'check.py'),
    `"""Shows one generated design; prints a marker once it is on screen."""

import importlib
import sys

from textual.app import App, ComposeResult

CLASSES = {
${classes}}


class Check(App):
    CSS = "Screen { background: ansi_default; }"

    def __init__(self, name: str) -> None:
        super().__init__(ansi_color=True)
        self.design = getattr(importlib.import_module(f"ui.{name}"), CLASSES[name])

    def compose(self) -> ComposeResult:
        yield self.design()

    def on_mount(self) -> None:
        self.set_timer(1.0, self.drawn)

    def drawn(self) -> None:
        sys.__stdout__.write("\\x1b]9999;drawn\\x07")
        sys.__stdout__.flush()

    def on_key(self) -> None:
        self.exit()


if __name__ == "__main__":
    Check(sys.argv[1]).run()
`
  );
  const ruff = join(DIR, '.venv', 'bin', 'ruff');
  must(ruff, ['check', '--quiet', 'ui'], 'ruff check', { cwd: DIR });
  must(ruff, ['format', '--check', '--quiet', 'ui'], 'ruff format --check', { cwd: DIR });
  return python;
}

describe('Textual', () => {
  const samples = designs();
  let python = '';
  beforeAll(() => {
    python = build(samples);
  }, 900_000);

  test('generated Textual code draws every design exactly', async () => {
    const script = join(DIR, 'check.py');
    const failures = await checkAll(samples, (name, w, h) =>
      run(python, [script, name], name, w, h)
    );
    expect(failures.join('\n\n')).toBe('');
  });

  test('styles and colours have readable names', () => {
    const s = samples.find((x) => x.name === 'edge')!;
    const code = generate('textual', load(s.path), s.opts, 'edge', 'ui', 'edge.tui');
    for (const needle of [
      'class Edge(Widget):',
      'CYAN = "#88c0d0"',
      'onClick -> openLog',
      'def render_line(self, y: int)',
    ]) {
      expect(code).toContain(needle);
    }
  });
});
