// The command layer the CLI and the MCP server share (cli/commands.ts),
// where a front end's test cannot reach a case.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { defaultOpts, generateCode } from '../../cli/commands';

const dir = mkdtempSync(join(tmpdir(), 'tuistudio-commands-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test('generate --watch generates from the text it compared, not a second read', () => {
  const path = join(dir, 'd.tui');
  const design = (content: string) =>
    JSON.stringify({
      version: '1',
      tree: {
        id: 'root',
        type: 'Screen',
        name: 'Main',
        props: {},
        layout: {},
        style: {},
        events: {},
        children: [
          {
            id: 't',
            type: 'Text',
            name: 'title',
            props: { content },
            layout: {},
            style: {},
            events: {},
            children: [],
          },
        ],
      },
    });
  writeFileSync(path, design('on disk'));
  const read = design('as read');
  const { code } = generateCode('ink', path, defaultOpts(), 'ui', path, read);
  expect(code).toContain('as read');
  expect(code).not.toContain('on disk');
  expect(readFileSync(path, 'utf8')).toContain('on disk');
});
