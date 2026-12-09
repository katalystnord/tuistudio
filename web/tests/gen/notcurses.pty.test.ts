// The notcurses generator, proven like the others: a C header per design (the
// samples and edge.tui), all included in one program built with `-std=c11
// -Wall -Wextra -Wpedantic -Werror` against the system's notcurses
// (`pkg-config notcurses-core`), run in a pseudo-terminal and compared with
// the core's render cell by cell, without dim, which notcurses does not have.
// It has no reverse either, so reversed cells must show their colours
// swapped; the pseudo-terminal reports its own colours when asked, so the
// swap is checked where a terminal colour is involved too (tests/notcurses.rs
// in tuistudio-rs crates/gen).
//
// Needs a C compiler and libnotcurses-dev; built in
// node_modules/.cache/tuistudio-gen/notcurses-check.

import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { cSnake as snake, generate } from '../../src/gen';
import { designs, load, type Sample } from './designs';
import { CACHE, checkAllBy, differencesWithoutDimAndReverse, must, run, write } from './harness';

const DIR = join(CACHE, 'notcurses-check');

function build(samples: Sample[]): string {
  // Only this run's files.
  rmSync(join(DIR, 'ui'), { recursive: true, force: true });
  let includes = '';
  let cases = '';
  for (const s of samples) {
    write(
      join(DIR, 'ui', `${s.name}.h`),
      generate('notcurses', load(s.path), s.opts, s.name, 'ui', `${s.name}.tui`)
    );
    includes += `#include "ui/${s.name}.h"\n`;
    cases += `\tif (strcmp(argv[1], "${s.name}") == 0) ${snake(s.name)}_draw(plane, 0, 0);\n`;
  }
  write(
    join(DIR, 'main.c'),
    `// Shows one generated design; prints a marker once it is on screen.
#include <stdio.h>
#include <string.h>

#include <notcurses/notcurses.h>

${includes}
int main(int argc, char** argv) {
	if (argc < 2) return 2;
	notcurses_options opts = {.flags = NCOPTION_SUPPRESS_BANNERS};
	struct notcurses* nc = notcurses_core_init(&opts, NULL);
	if (!nc) return 1;
	struct ncplane* plane = notcurses_stdplane(nc);
${cases}	notcurses_render(nc);
	fputs("\\x1b]9999;drawn\\x07", stdout);
	fflush(stdout);
	notcurses_get_blocking(nc, NULL);
	notcurses_stop(nc);
	return 0;
}
`
  );
  const flags = spawnSync('pkg-config', ['--cflags', '--libs', 'notcurses-core'], {
    encoding: 'utf8',
  });
  if (flags.error || flags.status !== 0)
    throw new Error('pkg-config notcurses-core failed: is libnotcurses-dev installed?');
  const bin = join(DIR, 'notcurses-check');
  must(
    'cc',
    [
      '-std=c11',
      '-Wall',
      '-Wextra',
      '-Wpedantic',
      '-Werror',
      '-o',
      bin,
      'main.c',
      ...flags.stdout.split(/\s+/).filter(Boolean),
    ],
    'cc',
    { cwd: DIR }
  );
  return bin;
}

describe('notcurses', () => {
  const samples = designs();
  let bin = '';
  beforeAll(() => {
    bin = build(samples);
  }, 900_000);

  test('generated notcurses code draws every design', async () => {
    const failures = await checkAllBy(
      samples,
      (name, w, h) => run(bin, [name], name, w, h, true),
      differencesWithoutDimAndReverse
    );
    expect(failures.join('\n\n')).toBe('');
  });

  test('names and lost attributes are listed', () => {
    const s = samples.find((x) => x.name === 'edge')!;
    const code = generate('notcurses', load(s.path), s.opts, 'edge', 'ui', 'edge.tui');
    for (const needle of [
      'static inline void edge_draw(struct ncplane* n, int y, int x) {',
      'const long cyan = 0x88c0d0;',
      'onClick -> openLog',
      '#define EDGE_WIDTH 60',
    ]) {
      expect(code).toContain(needle);
    }
  });
});
