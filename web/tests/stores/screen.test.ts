// The canvas is the Screen's size: an opened design used to stay at 80x25
// whatever its Screen said, so the editor and `tuistudio render` disagreed.

import { beforeEach, describe, expect, test } from 'vitest';
import { useCanvasStore, useComponentStore } from '../../src/stores';
import type { ComponentNode } from '../../src/types';

const screen = (props: object): ComponentNode =>
  ({
    id: 'root',
    type: 'Screen',
    name: 'root',
    props,
    layout: { type: 'absolute' },
    style: {},
    events: {},
    children: [],
  }) as never;
const size = () => [useCanvasStore.getState().width, useCanvasStore.getState().height];

beforeEach(() => useCanvasStore.getState().setSizeMode('screen'));

describe("the canvas follows the Screen's size", () => {
  test('opening a design, editing its Screen and undoing', () => {
    const c = useComponentStore.getState;
    c().loadRoot(screen({ width: 60, height: 14 }));
    expect(size()).toEqual([60, 14]);
    c().updateProps('root', { width: 100, height: 30 });
    expect(size()).toEqual([100, 30]);
    c().undo();
    expect(size()).toEqual([60, 14]);
  });

  test('a Screen without a size is 80x25', () => {
    useComponentStore.getState().loadRoot(screen({}));
    expect(size()).toEqual([80, 25]);
  });

  test('responsive and custom sizes do not follow it; going back to screen does', () => {
    useComponentStore.getState().loadRoot(screen({ width: 60, height: 14 }));
    useCanvasStore.getState().setSizeMode('responsive');
    useCanvasStore.getState().setCanvasSize(120, 40);
    useComponentStore.getState().updateProps('root', { width: 70 });
    expect(size()).toEqual([120, 40]);
    useCanvasStore.getState().setSizeMode('screen');
    expect(size()).toEqual([70, 14]);
  });
});
