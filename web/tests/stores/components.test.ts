// The component store's undo history and tree moves. One user action is one
// undo step: a resize drag or arrow nudge (many updates), a multi-delete, a
// paste. History holds 50 steps, so one drag used to wipe it out.

import { beforeEach, describe, expect, test } from 'vitest';
import { useComponentStore } from '../../src/stores/componentStore';
import type { ComponentNode } from '../../src/types';

const node = (
  id: string,
  type: string,
  children: ComponentNode[] = [],
  props = {}
): ComponentNode =>
  ({ id, type, name: id, props, layout: {}, style: {}, events: {}, children }) as never;

const s = () => useComponentStore.getState();
const order = (id: string) =>
  s()
    .getComponent(id)!
    .children.map((c) => c.id);

beforeEach(() => {
  s().loadRoot(
    node('root', 'Screen', [
      node('a', 'Text'),
      node('b', 'Text'),
      node('c', 'Text'),
      node('box', 'Box', [node('inner', 'Text')], { width: 30, height: 8 }),
    ])
  );
});

describe('undo steps', () => {
  test('a batch of changes is one undo step', () => {
    s().batch(() => {
      for (let w = 31; w < 120; w++) s().updateProps('box', { width: w });
    });
    expect(s().getComponent('box')!.props.width).toBe(119);
    s().undo();
    expect(s().getComponent('box')!.props.width).toBe(30);
  });

  test('a gesture is one undo step, and batches nest', () => {
    s().beginBatch();
    s().updateProps('box', { width: 40 });
    s().batch(() => s().updateProps('box', { width: 50 }));
    s().updateProps('box', { width: 60 });
    s().endBatch();
    s().undo();
    expect(s().getComponent('box')!.props.width).toBe(30);
  });

  test('deleting several components is one undo step', () => {
    s().removeComponents(['a', 'b', 'root']);
    expect(order('root')).toEqual(['c', 'box']);
    s().undo();
    expect(order('root')).toEqual(['a', 'b', 'c', 'box']);
  });
});

describe('paste', () => {
  test('a pasted Box keeps its size and children, under new ids', () => {
    const id = s().insertSubtree('root', s().getComponent('box')!);
    const copy = s().getComponent(id)!;
    expect(id).not.toBe('box');
    expect([copy.props.width, copy.props.height]).toEqual([30, 8]);
    expect(copy.children).toHaveLength(1);
    expect(copy.children[0].id).not.toBe('inner');
    s().undo();
    expect(s().getComponent(id)).toBeUndefined();
  });
});

describe('moving within the same parent', () => {
  test('down: the index counts the component itself', () => {
    // Drop a before c: index 2 in the list as it is, a still in it.
    s().moveComponent('a', 'root', 2);
    expect(order('root')).toEqual(['b', 'a', 'c', 'box']);
  });

  test('up', () => {
    s().moveComponent('c', 'root', 0);
    expect(order('root')).toEqual(['c', 'a', 'b', 'box']);
  });

  test('to the end', () => {
    s().moveComponent('a', 'root', 4);
    expect(order('root')).toEqual(['b', 'c', 'box', 'a']);
  });
});
