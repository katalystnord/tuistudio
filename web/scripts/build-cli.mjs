// Builds the command line and the MCP server into dist-cli/: one file each,
// every dependency bundled, so `node dist-cli/tuistudio.mjs` runs anywhere
// Node 20+ does, without node_modules. Run by `npm run build:cli`; the tests
// in tests/cli build their own copy with `buildCli`.

import { build } from 'esbuild';
import { chmodSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// The generators import their kits as text (`kit.rs?raw`, a Vite feature).
const raw = {
  name: 'raw',
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: resolve(args.resolveDir, args.path.replace(/\?raw$/, '')),
      namespace: 'raw',
    }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, (args) => ({
      contents: readFileSync(args.path, 'utf8'),
      loader: 'text',
    }));
  },
};

/** Builds `tuistudio.mjs` and `tuistudio-mcp.mjs` into `outdir`; returns their paths. */
export async function buildCli(outdir = resolve(web, 'dist-cli')) {
  const pkg = JSON.parse(readFileSync(resolve(web, 'package.json'), 'utf8'));
  const out = {};
  for (const [entry, name] of [
    ['tuistudio', 'tuistudio'],
    ['mcp', 'tuistudio-mcp'],
  ]) {
    const outfile = resolve(outdir, `${name}.mjs`);
    await build({
      entryPoints: [resolve(web, 'cli', `${entry}.ts`)],
      outfile,
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node20',
      banner: { js: '#!/usr/bin/env node' },
      define: { __TUISTUDIO_VERSION__: JSON.stringify(pkg.version) },
      plugins: [raw],
      logLevel: 'warning',
    });
    chmodSync(outfile, 0o755);
    out[name] = outfile;
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildCli(process.argv[2] ? resolve(process.argv[2]) : undefined);
}
