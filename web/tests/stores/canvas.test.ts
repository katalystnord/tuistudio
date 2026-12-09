// The canvas store. Setting the size it already has must not notify: the
// responsive canvas sets the size from an effect, and a notification that
// changes nothing ran that effect again forever ("Maximum update depth
// exceeded", the editor unmounted).

import { describe, expect, test } from 'vitest';
import { useCanvasStore } from '../../src/stores/canvasStore';

describe('canvas size', () => {
  test('an unchanged size does not notify', () => {
    const s = useCanvasStore;
    s.getState().setCanvasSize(90, 30);
    let calls = 0;
    const off = s.subscribe(() => calls++);
    s.getState().setCanvasSize(90, 30);
    s.getState().setCanvasSize(500, 30); // clamped to 200
    s.getState().setCanvasSize(200, 30);
    off();
    expect(calls).toBe(1);
    expect([s.getState().width, s.getState().height]).toEqual([200, 30]);
  });
});
