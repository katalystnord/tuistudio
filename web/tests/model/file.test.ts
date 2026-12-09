// Loading a .tui file into the editor and saving it again keeps everything the
// editor does not use: unknown keys at every level and the order of all keys.
// Only meta.savedAt changes, and meta.name follows the root component's name
// (as the editor has always written it). This drives the editor's own path:
// fileOps.loadTuiText into the stores, then fileOps.buildTuiData.

import { describe, expect, test } from 'vitest';
import { buildTuiData, loadTuiText } from '../../src/utils/fileOps';
import { useComponentStore } from '../../src/stores/componentStore';
import { designForSave, lint, parseDesign, serializeDesign } from '../../src/model';
import type { ComponentNode } from '../../src/types';
import { sampleDesigns, type Json } from './helpers';

/** A design with unknown keys at every level, in an unusual key order. */
const unusual: Json = {
  $comment: 'kept',
  version: '1',
  generator: { by: 'an agent', at: [1, 2] },
  meta: { theme: 'nord', author: 'someone', name: 'Main', savedAt: 'then' },
  tree: {
    type: 'Screen',
    id: 'root',
    name: 'Main',
    note: 'node key',
    props: { width: 80, height: 24, density: 'high' },
    layout: { type: 'flexbox', direction: 'column', flow: 'dense' },
    style: { border: true, glow: { radius: 2 } },
    events: { onResize: 'handleResize' },
    children: [
      {
        id: 'm',
        type: 'Menu',
        name: 'menu',
        props: {
          items: [{ label: 'Home', hotkey: '^H', tooltip: 'item key' }, 'Plain'],
          selectedIndex: 0,
        },
        layout: { type: 'none' },
        style: {},
        events: {},
        children: [],
        locked: false,
        hidden: false,
        collapsed: true,
        plugin: { data: null },
      },
      {
        id: 'w',
        type: 'Widget',
        name: 'from a newer version',
        props: { anything: [1, { two: 2 }] },
        layout: { type: 'none' },
        style: {},
        events: {},
        children: [],
      },
    ],
    locked: false,
    hidden: false,
    collapsed: false,
  },
  trailer: 'last',
};

/** The saved text with the save time blanked out. */
const withoutTime = (json: string) => json.replace(/"savedAt": "[^"]*"/, '"savedAt": "T"');

describe('load and save', () => {
  test('a load followed by a save keeps unknown keys and key order', () => {
    const text = JSON.stringify(unusual, null, 2);
    loadTuiText(text);
    const saved = buildTuiData()!.json;
    expect(withoutTime(saved)).toBe(withoutTime(text));
    expect(JSON.parse(saved).meta.savedAt).not.toBe('then');
  });

  test('after an edit, only the edit changes', () => {
    loadTuiText(JSON.stringify(unusual, null, 2));
    useComponentStore.getState().updateProps('m', { selectedIndex: 1 });
    const expected = structuredClone(unusual);
    expected.tree.children[0].props.selectedIndex = 1;
    expect(withoutTime(buildTuiData()!.json)).toBe(withoutTime(JSON.stringify(expected, null, 2)));
  });

  test('every sample design survives a load and save unchanged', () => {
    for (const [file, doc] of sampleDesigns()) {
      const text = JSON.stringify(doc, null, 2);
      loadTuiText(text);
      const saved = JSON.parse(buildTuiData()!.json);
      saved.meta.savedAt = doc.meta.savedAt;
      expect(saved, file).toEqual(doc);
      expect(JSON.stringify(saved, null, 2), file).toBe(text);
    }
  });

  test('a design never opened is saved as before', () => {
    const tree = unusual.tree as ComponentNode;
    const file = designForSave(null, tree, 'dracula', 'T');
    expect(Object.keys(file)).toEqual(['version', 'meta', 'tree']);
    expect(file.meta).toEqual({ name: 'Main', theme: 'dracula', savedAt: 'T' });
    expect(serializeDesign(file)).toBe(JSON.stringify(file, null, 2));
  });

  test('the name follows the root, the theme the editor', () => {
    const file = designForSave(
      unusual,
      { ...unusual.tree, name: 'Renamed' } as ComponentNode,
      'gruvbox',
      'T'
    );
    expect(file.meta).toEqual({
      theme: 'gruvbox',
      author: 'someone',
      name: 'Renamed',
      savedAt: 'T',
    });
  });

  test('parseDesign accepts version 1 with a tree and keeps everything', () => {
    const parsed = parseDesign(JSON.stringify(unusual));
    expect(parsed).toEqual({ design: unusual });
    expect(parseDesign('{')).toHaveProperty('error');
    expect(parseDesign('{"version":"2","tree":{}}')).toEqual({
      error: 'unsupported .tui version "2" (this editor reads version "1")',
    });
    expect(parseDesign('{"version":"1"}')).toEqual({ error: 'not a valid .tui file: no tree' });
  });

  test('lint names what the editor keeps but does not know', () => {
    const problems = lint(unusual).map((p) => `${p.severity} ${p.path}: ${p.message}`);
    expect(problems).toEqual([
      'warning $comment: unknown key',
      'warning generator: unknown key',
      'warning trailer: unknown key',
      'warning meta.author: unknown key',
      'warning Main note: unknown key; did you mean "name"?',
      'warning Main props.density: unknown props key',
      'warning Main layout.flow: unknown layout key',
      'warning Main style.glow: unknown style key',
      'warning menu plugin: unknown key',
      'error menu props.items[0].tooltip: unknown key',
      'error from a newer version type: unknown component type "Widget"',
    ]);
  });
});
