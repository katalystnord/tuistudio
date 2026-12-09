// The tview generator, proven like the others: a Go file per design (the
// samples and edge.tui), through gofmt and `go vet`, built into one program
// with tview v0.42.0 on tcell v2.13.10, run in a pseudo-terminal and compared
// with the core's render, cell by cell. Needs Go; built in
// node_modules/.cache/tuistudio-gen/tview-check.

import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { generate, pascal } from '../../src/gen';
import { designs, load, type Sample } from './designs';
import { CACHE, checkAll, must, run, write } from './harness';

const DIR = join(CACHE, 'tview-check');

function build(samples: Sample[]): string {
  // Only this run's files: a file left from an earlier run (the kit, a
  // design since removed) must not make the program build.
  rmSync(join(DIR, 'ui'), { recursive: true, force: true });
  write(
    join(DIR, 'go.mod'),
    'module tview-check\n\ngo 1.24\n\nrequire (\n\tgithub.com/gdamore/tcell/v2 v2.13.10\n\tgithub.com/rivo/tview v0.42.0\n)\n'
  );
  let cases = '';
  for (const s of samples) {
    write(
      join(DIR, 'ui', `${s.name}.go`),
      generate('tview', load(s.path), s.opts, s.name, 'ui', `${s.name}.tui`)
    );
    cases += `\tcase "${s.name}":\n\t\tdesign = ui.New${pascal(s.name)}()\n`;
  }
  write(
    join(DIR, 'main.go'),
    `package main

import (
	"os"
	"time"

	"github.com/gdamore/tcell/v2"
	"github.com/rivo/tview"

	"tview-check/ui"
)

func main() {
	var design tview.Primitive
	switch os.Args[1] {
${cases}	default:
		panic("no design " + os.Args[1])
	}
	app := tview.NewApplication().SetRoot(design, false)
	app.SetInputCapture(func(*tcell.EventKey) *tcell.EventKey {
		app.Stop()
		return nil
	})
	go func() {
		time.Sleep(500 * time.Millisecond)
		app.QueueUpdateDraw(func() {})
		time.Sleep(300 * time.Millisecond)
		os.Stdout.WriteString("\\x1b]9999;drawn\\x07")
	}()
	if err := app.Run(); err != nil {
		panic(err)
	}
}
`
  );
  must('go', ['mod', 'tidy'], 'go mod tidy', { cwd: DIR });
  const fmt = spawnSync('gofmt', ['-l', join(DIR, 'ui')], { encoding: 'utf8' });
  if (fmt.error || fmt.stdout !== '')
    throw new Error(`gofmt would change: ${fmt.stdout}${fmt.error ?? ''}`);
  must('go', ['vet', './...'], 'go vet', { cwd: DIR });
  must('go', ['build', '-o', 'tview-check', '.'], 'go build', { cwd: DIR });
  return join(DIR, 'tview-check');
}

describe('tview', () => {
  const samples = designs();
  let bin = '';
  beforeAll(() => {
    bin = build(samples);
  }, 900_000);

  test('generated tview code draws every design exactly', async () => {
    const failures = await checkAll(samples, (name, w, h) => run(bin, [name], name, w, h));
    expect(failures.join('\n\n')).toBe('');
  });

  test('styles and colours have readable names', () => {
    const s = samples.find((x) => x.name === 'edge')!;
    const code = generate('tview', load(s.path), s.opts, 'edge', 'ui', 'edge.tui');
    for (const needle of [
      'type Edge struct {',
      'cyan := tcell.NewRGBColor(0x88, 0xc0, 0xd0)',
      'onClick -> openLog',
      'func NewEdge() *Edge {',
    ]) {
      expect(code).toContain(needle);
    }
  });
});
