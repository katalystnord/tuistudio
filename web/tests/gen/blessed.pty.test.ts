// The Blessed generator, proven like the others: a JavaScript module per
// design (the samples and edge.tui), type-checked by `tsc --checkJs` with
// strict settings and unused names as errors, run under Node in a
// pseudo-terminal and compared, cell by cell, with the core's 256-colour
// export read by the same terminal emulator (Blessed draws 256 colours and
// has no italic or dim), as tests/blessed.rs in tuistudio-rs crates/gen.
//
// Needs Node 22 or newer and npm; Blessed 0.1.81, its typings and TypeScript
// 7.0.2 are installed into node_modules/.cache/tuistudio-gen/blessed-check on
// the first run.

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { generate, pascal } from '../../src/gen';
import { designs, load, type Sample } from './designs';
import { CACHE, checkAllBy, differences256, must, npmInstall, run, write } from './harness';

const DIR = join(CACHE, 'blessed-check');
const PACKAGES = [
  'blessed@0.1.81',
  '@types/blessed@0.1.27',
  '@types/node@24.19.4',
  'typescript@7.0.2',
];

function build(samples: Sample[]): string {
  npmInstall(DIR, 'blessed-check', PACKAGES);
  write(
    join(DIR, 'tsconfig.json'),
    `{
  "compilerOptions": {
    "target": "es2022",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "allowJs": true,
    "checkJs": true,
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["src"]
}
`
  );
  // Only this run's files.
  rmSync(join(DIR, 'src'), { recursive: true, force: true });
  let imports = '';
  let cases = '';
  for (const s of samples) {
    write(
      join(DIR, 'src', 'ui', `${s.name}.js`),
      generate('blessed', load(s.path), s.opts, s.name, 'ui', `${s.name}.tui`)
    );
    const c = pascal(s.name);
    imports += `import {create${c}} from './ui/${s.name}.js';\n`;
    cases += `\t${s.name}: create${c},\n`;
  }
  write(
    join(DIR, 'src', 'main.js'),
    `// @ts-check
// Shows one generated design; prints a marker once it is on screen.
import blessed from 'blessed';
${imports}
/** @type {Record<string, (options?: blessed.Widgets.BoxOptions) => blessed.Widgets.BoxElement>} */
const designs = {
${cases}};

const create = designs[process.argv[2] ?? ''];
if (!create) throw new Error(\`no design \${process.argv[2]}\`);

const screen = blessed.screen({fullUnicode: true});
screen.append(create());
screen.render();
setTimeout(() => process.stdout.write('\\x1b]9999;drawn\\x07'), 500);
screen.on('keypress', () => {
	screen.destroy();
	process.exit(0);
});
`
  );
  must('npx', ['tsc', '-p', '.'], 'tsc', { cwd: DIR });
  return join(DIR, 'src', 'main.js');
}

describe('Blessed', () => {
  const samples = designs();
  let main = '';
  beforeAll(() => {
    main = build(samples);
  }, 900_000);

  test('generated Blessed code draws every design in 256 colours', async () => {
    // Blessed sends the line characters it has ACS codes for through the
    // terminal's line-drawing set when terminfo has no U8 flag (as for
    // xterm-256color); ask for UTF-8 so the screen holds the characters.
    const failures = await checkAllBy(
      samples,
      (name, w, h) => run('env', ['NCURSES_NO_UTF8_ACS=1', 'node', main, name], name, w, h),
      differences256
    );
    expect(failures.join('\n\n')).toBe('');
  });

  test('colours have readable names and lost attributes are listed', () => {
    const s = samples.find((x) => x.name === 'edge')!;
    const code = generate('blessed', load(s.path), s.opts, 'edge', 'ui', 'edge.tui');
    for (const needle of [
      'export function createEdge(',
      'const cyan = 6;',
      'onClick -> openLog',
      'What Blessed cannot draw as designed:',
      'on fill (italic)',
    ]) {
      expect(code).toContain(needle);
    }
  });
});
