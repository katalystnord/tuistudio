// The Formatter the Rust generators use, for Node: rustfmt (edition 2024, run
// from the temporary folder so no project's rustfmt.toml applies) and gofmt,
// each only when installed; otherwise the code is returned as it is.

import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import type { Formatter } from '../../src/gen';

function run(cmd: string, args: string[], code: string): string {
  const out = spawnSync(cmd, args, {
    input: code,
    cwd: tmpdir(),
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });
  return out.status === 0 && out.stdout ? out.stdout : code;
}

export const nodeFormatter: Formatter = (language, code) =>
  language === 'rust' ? run('rustfmt', ['--edition', '2024'], code) : run('gofmt', [], code);

/** Whether rustfmt and gofmt are both installed. */
export function formattersInstalled(): boolean {
  return ['rustfmt', 'gofmt'].every(
    (cmd) => spawnSync(cmd, ['--help'], { encoding: 'utf8' }).error === undefined
  );
}
