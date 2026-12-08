// Reference data for the Rust TUIStudio (its own repository, crates/core).
//
// Builds sample designs from COMPONENT_LIBRARY defaults, writes them as v1 .tui
// files to <rust repo>/examples/designs/, and writes the boxes the TypeScript
// layout engine computes for them to <rust repo>/crates/core/tests/golden/. The
// Rust layout port is tested against those boxes, so the two engines agree on
// every .tui file a user has.
//
// Run from web/:  TUISTUDIO_RUST=<path to the Rust repo> npm run layout-reference
// (the Rust repo's `make layout-reference` does this).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMPONENT_LIBRARY, canHaveChildren } from '../src/constants/components';
import { LayoutEngine } from '../src/utils/layout/engine';
import type { ComponentNode, ComponentType } from '../src/types';

const repo = process.env.TUISTUDIO_RUST;
if (!repo) {
  console.error('Set TUISTUDIO_RUST to the Rust repository (see the comment at the top).');
  process.exit(1);
}
const designsDir = join(repo, 'examples', 'designs');
const goldenDir = join(repo, 'crates', 'core', 'tests', 'golden');

let counter = 0;

/** A node shaped exactly like the editor's addComponent creates one. */
function make(
  type: ComponentType,
  over: {
    name?: string;
    props?: Record<string, unknown>;
    layout?: Record<string, unknown>;
    style?: Record<string, unknown>;
    children?: ComponentNode[];
  } = {}
): ComponentNode {
  const def = COMPONENT_LIBRARY[type];
  counter += 1;
  return {
    id: `comp_${counter}`,
    type,
    name: over.name ?? def.name,
    props: { ...def.defaultProps, ...over.props },
    layout: { ...def.defaultLayout, x: 0, y: 0, ...over.layout } as ComponentNode['layout'],
    style: { ...def.defaultStyle, ...over.style },
    events: { ...def.defaultEvents },
    children: over.children ?? [],
    locked: false,
    hidden: false,
    collapsed: false,
  };
}

/** The root the editor creates on first load (App.tsx). */
function screen(children: ComponentNode[], layout: Record<string, unknown> = { type: 'absolute' }) {
  return {
    id: 'root',
    type: 'Screen' as const,
    name: 'Main Screen',
    props: { width: 80, height: 24, theme: 'dracula' },
    layout: layout as ComponentNode['layout'],
    style: { border: false },
    events: {},
    children,
    locked: false,
    hidden: false,
    collapsed: false,
  };
}

const designs: Record<string, ComponentNode> = {};

// Every component type, placed absolutely on the default screen.
{
  counter = 0;
  const types = Object.keys(COMPONENT_LIBRARY).filter((t) => t !== 'Screen') as ComponentType[];
  const children = types.map((t, i) =>
    make(t, { layout: { x: (i % 3) * 26, y: Math.floor(i / 3) * 4 } })
  );
  designs['gallery'] = screen(children);
}

// Slots: regions the program draws itself, beside ordinary components.
{
  counter = 0;
  const side = make('Box', {
    name: 'side',
    props: { width: 24, height: 'fill' },
    layout: { gap: 0, padding: 0 },
    children: [
      make('Slot', { name: 'cpu_chart', props: { width: 22, height: 8 } }),
      make('Slot', {
        name: 'status',
        props: { width: 22, height: 3 },
        style: { border: true, borderStyle: 'rounded' },
      }),
    ],
  });
  const body = make('Box', {
    name: 'body',
    props: { width: 'fill', height: 'fill' },
    layout: { direction: 'row', gap: 1, padding: 0 },
    style: { border: false },
    children: [make('Slot', { name: 'log_view', props: { width: 'fill', height: 'fill' } }), side],
  });
  designs['slots'] = screen(
    [
      make('Text', { name: 'title', props: { content: 'Deploy log' }, style: { bold: true } }),
      body,
      make('Text', { name: 'keys', props: { content: 'q quit  / search  f follow' } }),
    ],
    { type: 'flexbox', direction: 'column', gap: 0, padding: 0 }
  );
}

// A typical dashboard: flex rows and columns, gaps, padding, fill and fixed sizes.
{
  counter = 0;
  const sidebar = make('Menu', { name: 'nav' });
  const main = make('Box', {
    name: 'main',
    props: { width: 'fill', height: 18 },
    children: [
      make('Text', { name: 'title', props: { content: 'Build status' }, style: { bold: true } }),
      make('ProgressBar', { name: 'progress', props: { value: 40 } }),
      make('Table', { name: 'jobs', props: { width: 50, height: 6 } }),
      make('Box', {
        name: 'actions',
        layout: { direction: 'row', gap: 2, padding: 0 },
        style: { border: false },
        children: [
          make('Button', { name: 'run', props: { label: 'Run' } }),
          make('Button', { name: 'stop', props: { label: 'Stop' } }),
        ],
      }),
    ],
  });
  const body = make('Box', {
    name: 'body',
    props: { width: 80, height: 'fill' },
    layout: { direction: 'row', gap: 1, padding: 0 },
    style: { border: false },
    children: [sidebar, main],
  });
  const tabs = make('Tabs', { name: 'tabs' });
  const footer = make('Text', {
    name: 'footer',
    props: { content: 'q quit  r run  ? help' },
    style: { color: 'brightBlack' },
  });
  designs['dashboard'] = screen([tabs, body, footer], {
    type: 'flexbox',
    direction: 'column',
    gap: 0,
    padding: 0,
  });
}

// justify and align variants, including the fractional offsets flexbox produces.
{
  counter = 0;
  const row = (justify: string, align: string) =>
    make('Box', {
      name: `row-${justify}-${align}`,
      props: { width: 78, height: 5 },
      layout: { direction: 'row', justify, align, gap: 1, padding: 0 },
      children: [
        make('Button', { props: { label: 'A', width: 7 } }),
        make('Text', { props: { content: 'middle', width: 9, height: 2 } }),
        make('Checkbox', { props: { label: 'check', width: 11, height: 4 } }),
        make('Spacer'),
      ],
    });
  designs['justify'] = screen(
    [
      row('start', 'start'),
      row('center', 'center'),
      row('end', 'end'),
      row('space-between', 'start'),
      row('space-around', 'center'),
    ],
    { type: 'flexbox', direction: 'column', gap: 0, padding: 0 }
  );
}

// Grid, wrap, the 'none' stack layout, margins and a hidden node.
{
  counter = 0;
  const grid = make('Grid', {
    name: 'grid',
    props: { width: 40, height: 12 },
    children: [
      make('Button', { props: { label: 'One' } }),
      make('Toggle'),
      make('Radio', { props: { checked: true } }),
      make('Spinner'),
      make('Text', { props: { content: 'dropped: grid is 2x2' } }),
    ],
  });
  const wrapped = make('Box', {
    name: 'wrapped',
    props: { width: 39, height: 12 },
    layout: { direction: 'row', wrap: true, gap: 1, padding: 1 },
    children: [
      make('Button', { props: { label: 'Alpha', width: 12 } }),
      make('Button', { props: { label: 'Beta', width: 12 } }),
      make('Button', { props: { label: 'Gamma', width: 12 } }),
      make('Select', { props: { width: 14 } }),
    ],
  });
  const stack = make('Box', {
    name: 'stack',
    props: { width: 30, height: 10 },
    layout: { type: 'none', padding: 1, margin: 1 },
    children: [
      make('TextInput'),
      make('Breadcrumb'),
      make('Text', { props: { content: 'hidden' }, layout: { margin: 2 } }),
    ],
  });
  stack.children[2].hidden = true;
  const modal = make('Modal', {
    name: 'confirm',
    layout: { x: 20, y: 6 },
    children: [make('Text', { props: { content: 'Delete 3 files?' } })],
  });
  designs['containers'] = screen(
    [
      { ...grid, layout: { ...grid.layout, x: 0, y: 0 } },
      { ...wrapped, layout: { ...wrapped.layout, x: 42, y: 0 } },
      { ...stack, layout: { ...stack.layout, x: 0, y: 13 } },
      modal,
    ],
    { type: 'absolute', padding: 1 }
  );
}

// Auto sizing of containers from their children, and the Tree and List types.
{
  counter = 0;
  const autoRow = make('Box', {
    name: 'auto-row',
    layout: { direction: 'row', gap: 1, padding: 1 },
    children: [
      make('Button', { props: { label: 'Save', iconLeft: '^S', iconLeftEnabled: true } }),
      make('Button', {
        props: { label: 'Add', iconLeft: '+', iconLeftEnabled: true, separated: true, number: 3 },
      }),
      make('Text', { props: { content: 'two\nlines' } }),
    ],
  });
  const autoCol = make('Box', {
    name: 'auto-col',
    layout: { direction: 'column', gap: 0, padding: 0 },
    children: [make('List'), make('Tree', { props: { height: 7 } })],
  });
  const absBox = make('Box', {
    name: 'auto-absolute',
    layout: { type: 'absolute', padding: 1 },
    children: [
      make('Text', { props: { content: 'at 0,0' } }),
      make('Text', { props: { content: 'at 5,3' }, layout: { x: 5, y: 3 } }),
    ],
  });
  const hmenu = make('Menu', {
    name: 'menubar',
    layout: { direction: 'row', gap: 2 },
    props: {
      items: [
        { label: 'File', icon: '', hotkey: '', separator: true },
        { label: 'Edit', icon: '', hotkey: '' },
        { label: 'View', icon: '', hotkey: 'F3' },
      ],
    },
  });
  designs['autosize'] = screen([hmenu, autoRow, autoCol, absBox], {
    type: 'flexbox',
    direction: 'column',
    gap: 1,
    padding: 1,
  });
}

mkdirSync(designsDir, { recursive: true });
mkdirSync(goldenDir, { recursive: true });

// Canvas sizes: the editor default, a small one that forces overflow, a wide one,
// plus responsive mode (root fills the canvas).
const cases: Array<{ w: number; h: number; responsive: boolean }> = [
  { w: 80, h: 25, responsive: false },
  { w: 40, h: 12, responsive: false },
  { w: 120, h: 40, responsive: true },
];

for (const [name, root] of Object.entries(designs)) {
  const file = {
    version: '1',
    meta: { name: root.name, theme: 'dracula', savedAt: '2026-12-08T00:00:00.000Z' },
    tree: root,
  };
  writeFileSync(join(designsDir, `${name}.tui`), JSON.stringify(file, null, 2) + '\n');

  for (const c of cases) {
    const engine = new LayoutEngine();
    engine.calculateLayout(root, c.w, c.h, c.responsive);
    const boxes: Record<string, { x: number; y: number; width: number; height: number }> = {};
    for (const [id, l] of engine.getAllLayouts()) {
      boxes[id] = { x: l.x, y: l.y, width: l.width, height: l.height };
    }
    const overflow = engine.getNodesWithWarnings().sort();
    const out = {
      design: name,
      width: c.w,
      height: c.h,
      responsive: c.responsive,
      boxes,
      overflow,
    };
    const suffix = `${c.w}x${c.h}${c.responsive ? '-responsive' : ''}`;
    writeFileSync(join(goldenDir, `${name}.${suffix}.json`), JSON.stringify(out, null, 2) + '\n');
  }
}

// The component library itself, for the Rust catalogue's defaults test.
// JSON.stringify drops `undefined` values, as saving a design does.
const library = Object.values(COMPONENT_LIBRARY).map((d) => ({
  type: d.type,
  name: d.name,
  description: d.description,
  category: d.category,
  container: canHaveChildren(d.type),
  props: d.defaultProps,
  layout: d.defaultLayout,
  style: d.defaultStyle,
  events: d.defaultEvents ?? {},
}));
writeFileSync(join(goldenDir, 'components.json'), JSON.stringify(library, null, 2) + '\n');

console.log(
  `wrote ${Object.keys(designs).length} designs, their layouts and the component library`
);
