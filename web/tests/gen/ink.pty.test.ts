// The Ink generator, proven like the others: a TSX module per design (the
// samples and edge.tui), type-checked by `tsc` with strict settings and
// unused names as errors, run in one Ink app in a pseudo-terminal and
// compared with the core's render, cell by cell (tests/ink.rs in
// tuistudio-rs crates/gen).
//
// Needs Node 22 or newer and npm; Ink 8.0.0, React 19.3.1 and TypeScript
// 7.0.2 are installed into node_modules/.cache/tuistudio-gen/ink-check on the
// first run.

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { generate, pascal } from '../../src/gen';
import { designs, load, type Sample } from './designs';
import { CACHE, checkAll, must, npmInstall, run, write } from './harness';

const DIR = join(CACHE, 'ink-check');
const PACKAGES = [
  'ink@8.0.0',
  'react@19.3.1',
  '@types/react@19.3.3',
  'typescript@7.0.2',
  '@types/node@24.19.4',
];

function build(samples: Sample[]): string {
  npmInstall(DIR, 'ink-check', PACKAGES);
  write(
    join(DIR, 'tsconfig.json'),
    `{
  "compilerOptions": {
    "target": "es2022",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "skipLibCheck": true,
    "types": ["node"],
    "rootDir": "src",
    "outDir": "dist"
  },
  "include": ["src"]
}
`
  );
  // Only this run's files.
  rmSync(join(DIR, 'src'), { recursive: true, force: true });
  rmSync(join(DIR, 'dist'), { recursive: true, force: true });
  let imports = '';
  let cases = '';
  for (const s of samples) {
    write(
      join(DIR, 'src', 'ui', `${s.name}.tsx`),
      generate('ink', load(s.path), s.opts, s.name, 'ui', `${s.name}.tui`)
    );
    const c = pascal(s.name);
    imports += `import {${c}} from './ui/${s.name}.js';\n`;
    cases += `\t${s.name}: ${c},\n`;
  }
  write(
    join(DIR, 'src', 'main.tsx'),
    `// Shows one generated design; prints a marker once it is on screen.
import {useEffect} from 'react';
import {render, useApp, useInput} from 'ink';
${imports}
const designs: Record<string, () => React.JSX.Element> = {
${cases}};

const Design = designs[process.argv[2] ?? ''];
if (!Design) throw new Error(\`no design \${process.argv[2]}\`);

function Check() {
	const {exit} = useApp();
	useInput(() => exit());
	useEffect(() => {
		const t = setTimeout(() => process.stdout.write('\\x1b]9999;drawn\\x07'), 500);
		return () => clearTimeout(t);
	}, []);
	return <Design />;
}

render(<Check />, {alternateScreen: true});
`
  );
  must('npx', ['tsc', '-p', '.'], 'tsc', { cwd: DIR });
  return join(DIR, 'dist', 'main.js');
}

describe('Ink', () => {
  const samples = designs();
  let main = '';
  beforeAll(() => {
    main = build(samples);
  }, 900_000);

  test('generated Ink code draws every design exactly', async () => {
    const failures = await checkAll(samples, (name, w, h) => run('node', [main, name], name, w, h));
    expect(failures.join('\n\n')).toBe('');
  });

  test('styles and colours have readable names', () => {
    const s = samples.find((x) => x.name === 'edge')!;
    const code = generate('ink', load(s.path), s.opts, 'edge', 'ui', 'edge.tui');
    for (const needle of [
      'export function Edge() {',
      "const cyan = '#88c0d0';",
      'onClick -> openLog',
      'position="absolute"',
    ]) {
      expect(code).toContain(needle);
    }
  });
});
