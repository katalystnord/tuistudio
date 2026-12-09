// The OpenTUI generator, proven like the others: a TypeScript module per
// design (the samples and edge.tui), type-checked by `tsc` with strict
// settings and unused names as errors, run under Bun in a pseudo-terminal and
// compared with the core's render, cell by cell (tests/opentui.rs in
// tuistudio-rs crates/gen).
//
// Needs Bun 1.3.14 or newer; OpenTUI 0.9.17 and TypeScript 7.0.2 are
// installed into node_modules/.cache/tuistudio-gen/opentui-check on the first
// run.

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { generate, pascal } from '../../src/gen';
import { designs, load, type Sample } from './designs';
import { CACHE, checkAll, must, npmInstall, run, write } from './harness';

const DIR = join(CACHE, 'opentui-check');
const PACKAGES = [
  '@opentui/core@0.9.17',
  'web-tree-sitter@0.25.10',
  'typescript@7.0.2',
  '@types/bun@1.4.5',
];

function build(samples: Sample[]): string {
  npmInstall(DIR, 'opentui-check', PACKAGES, true);
  write(
    join(DIR, 'tsconfig.json'),
    `{
  "compilerOptions": {
    "target": "esnext",
    "module": "preserve",
    "moduleResolution": "bundler",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noImplicitOverride": true,
    "skipLibCheck": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "types": ["bun"]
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
      join(DIR, 'src', 'ui', `${s.name}.ts`),
      generate('opentui', load(s.path), s.opts, s.name, 'ui', `${s.name}.tui`)
    );
    const c = pascal(s.name);
    imports += `import {${c}} from './ui/${s.name}.ts';\n`;
    cases += `\t${s.name}: ${c},\n`;
  }
  write(
    join(DIR, 'src', 'main.ts'),
    `// Shows one generated design; prints a marker once it is on screen.
import {createCliRenderer, type RenderContext, type Renderable} from '@opentui/core';
${imports}
const designs: Record<string, new (ctx: RenderContext) => Renderable> = {
${cases}};

const Design = designs[process.argv[2] ?? ''];
if (!Design) throw new Error(\`no design \${process.argv[2]}\`);

const renderer = await createCliRenderer({exitOnCtrlC: true, useMouse: false});
renderer.root.add(new Design(renderer));
renderer.requestRender();
setTimeout(() => process.stdout.write('\\x1b]9999;drawn\\x07'), 1000);
renderer.keyInput.once('keypress', () => {
	renderer.destroy();
	process.exit(0);
});
`
  );
  must('bunx', ['tsc', '-p', '.'], 'tsc', { cwd: DIR });
  return join(DIR, 'src', 'main.ts');
}

describe('OpenTUI', () => {
  const samples = designs();
  let main = '';
  beforeAll(() => {
    main = build(samples);
  }, 900_000);

  test('generated OpenTUI code draws every design exactly', async () => {
    const failures = await checkAll(samples, (name, w, h) => run('bun', [main, name], name, w, h));
    expect(failures.join('\n\n')).toBe('');
  });

  test('styles and colours have readable names', () => {
    const s = samples.find((x) => x.name === 'edge')!;
    const code = generate('opentui', load(s.path), s.opts, 'edge', 'ui', 'edge.tui');
    for (const needle of [
      'export class Edge extends Renderable {',
      "const cyan = RGBA.fromHex('#88c0d0');",
      'onClick -> openLog',
      'buffer.drawText(',
    ]) {
      expect(code).toContain(needle);
    }
  });
});
