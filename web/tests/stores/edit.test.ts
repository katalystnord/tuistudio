// The property panel's edits. With several components selected, an edit goes
// to all of them (the panel used to change only the first) and is one undo
// step.

import { beforeEach, describe, expect, test } from 'vitest';
import { useComponentStore } from '../../src/stores/componentStore';
import { editAll } from '../../src/components/properties/edit';
import type { ComponentNode } from '../../src/types';

const node = (id: string, type: string, children: ComponentNode[] = []): ComponentNode =>
  ({ id, type, name: id, props: {}, layout: {}, style: {}, events: {}, children }) as never;
const s = () => useComponentStore.getState();
const widths = () => ['a', 'b', 'c'].map((id) => s().getComponent(id)!.props.width);

beforeEach(() => {
  s().loadRoot(
    node('root', 'Screen', [node('a', 'Button'), node('b', 'Button'), node('c', 'Text')])
  );
});

describe('editing a multi-selection', () => {
  test('an edit reaches every selected component, as one undo step', () => {
    editAll(['a', 'b', 'c'], 'props', { width: 20 });
    expect(widths()).toEqual([20, 20, 20]);
    s().undo();
    expect(widths()).toEqual([undefined, undefined, undefined]);
  });

  test('layout and style edits too, and only to the ids given', () => {
    editAll(['a', 'b'], 'layout', { x: 4 });
    editAll(['a', 'b'], 'style', { bold: true });
    for (const id of ['a', 'b']) {
      expect(s().getComponent(id)!.layout.x).toBe(4);
      expect(s().getComponent(id)!.style.bold).toBe(true);
    }
    expect(s().getComponent('c')!.layout.x).toBeUndefined();
    expect(s().getComponent('c')!.style.bold).toBeUndefined();
  });
});
