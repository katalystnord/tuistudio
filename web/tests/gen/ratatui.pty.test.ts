// The Ratatui generator, proven: a module is generated for every sample
// design (and edge.tui, which reaches the cell-by-cell paths), compiled into
// one Ratatui program with #![deny(warnings)], run in a pseudo-terminal, and
// the screen is compared cell by cell with the core's render: symbol, colours,
// and bold, dim, italic, underline and reverse.
//
// The program also changes the generated structs' fields, as a program using
// a design does, and the screen must equal the core's render of the design
// edited the same way (CASES). Needs cargo; built in
// node_modules/.cache/tuistudio-gen/ratatui-check (the first run fetches and
// compiles Ratatui, later ones only the modules).

import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { generate, structName } from '../../src/gen';
import { designs, load, type Sample } from './designs';
import { nodeFormatter } from './format';
import { CACHE, CASES, changedDesigns, checkAll, must, run, write } from './harness';

const DIR = join(CACHE, 'ratatui-check');

/** Write the program and build it; returns the binary. */
function build(samples: Sample[]): string {
  // A program working with a design's struct: one arm per case.
  let cases = '';
  for (const c of CASES) {
    const s = samples.find((x) => x.name === c.design)!;
    const ty = structName(load(s.path).tree.name);
    cases +=
      `            "${c.name}" => {\n` +
      `                let mut s = designs::${c.design}::${ty}::default();\n` +
      `                ${c.rust.trim()}\n` +
      `                ratatui::widgets::Widget::render(&s, area, buf);\n` +
      `            }\n`;
  }
  write(
    join(DIR, 'Cargo.toml'),
    '[package]\nname = "ratatui-check"\nversion = "0.0.0"\nedition = "2024"\npublish = false\n\n' +
      '[dependencies]\nratatui = "0.30"\nunicode-width = "0.2"\n\n[workspace]\n'
  );
  let mods = '';
  let arms = '';
  for (const s of samples) {
    const code = generate(
      'ratatui',
      load(s.path),
      s.opts,
      s.name,
      'ui',
      `${s.name}.tui`,
      nodeFormatter
    );
    write(join(DIR, 'src', 'designs', `${s.name}.rs`), code);
    mods += `pub mod ${s.name};\n`;
    arms +=
      `            "${s.name}" => {\n` +
      `                use designs::${s.name}::{HEIGHT, WIDTH, render};\n` +
      `                assert!(area.width >= WIDTH && area.height >= HEIGHT, "terminal too small");\n` +
      `                render(area, buf)\n` +
      `            }\n`;
  }
  write(join(DIR, 'src', 'designs.rs'), mods);
  write(
    join(DIR, 'src', 'main.rs'),
    '#![deny(warnings)]\n\nmod designs;\n\n' +
      'fn main() -> std::io::Result<()> {\n' +
      '    let name = std::env::args().nth(1).expect("a design name");\n' +
      '    let mut terminal = ratatui::init();\n' +
      '    terminal.draw(|frame| {\n' +
      '        let area = frame.area();\n' +
      '        let buf = frame.buffer_mut();\n' +
      '        match name.as_str() {\n' +
      arms +
      cases +
      '            other => panic!("no design {other}"),\n' +
      '        }\n' +
      '    })?;\n' +
      '    // Tell the test the frame is out, then wait for a key.\n' +
      '    use std::io::Write;\n' +
      '    print!("\\x1b]9999;drawn\\x07");\n' +
      '    std::io::stdout().flush()?;\n' +
      '    ratatui::crossterm::event::read()?;\n' +
      '    ratatui::restore();\n' +
      '    Ok(())\n' +
      '}\n'
  );
  const env = { ...process.env, CARGO_TARGET_DIR: join(DIR, 'target') };
  delete env.RUSTFLAGS;
  must(
    'cargo',
    ['build', '--quiet', '--manifest-path', join(DIR, 'Cargo.toml')],
    'the generated program does not build: cargo build',
    { env }
  );
  return join(DIR, 'target', 'debug', 'ratatui-check');
}

describe('Ratatui', () => {
  const samples = designs();
  let bin = '';
  beforeAll(() => {
    bin = build(samples);
  }, 900_000);

  test('generated Ratatui code draws every design exactly', async () => {
    const failures = await checkAll(samples, (name, w, h) => run(bin, [name], name, w, h));
    expect(failures.join('\n\n')).toBe('');
  });

  test('changing the generated fields draws what the edited design does', async () => {
    const failures = await checkAll(changedDesigns(samples), (name, w, h) =>
      run(bin, [name], name, w, h)
    );
    expect(failures.join('\n\n')).toBe('');
  });

  test('edge design reaches every drawing path', () => {
    const s = samples.find((x) => x.name === 'edge')!;
    const code = generate('ratatui', load(s.path), s.opts, 'edge', 'ui', 'edge.tui');
    for (const needle of [
      'Clear.render(', // a background
      'border_set(DASHED)', // a Slot
      'border_type(BorderType::Rounded)', // a plain border
      'Partly off the 60x14 canvas', // clipping
      'Color::Rgb(', // gradient cells, by colour
      'onClick -> openLog', // events named for the agent
    ]) {
      expect(code).toContain(needle);
    }
  });
});
