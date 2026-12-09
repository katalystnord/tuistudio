// In `screen` mode the canvas is the size the design's Screen gives itself
// (its width and height; 80x25 without them), as the command line draws it.
// It follows the Screen as it changes: an opened design, an edit, undo.

import { screenSize, type Design } from '../core';
import { useCanvasStore } from './canvasStore';
import { useComponentStore } from './componentStore';

function follow() {
  const canvas = useCanvasStore.getState();
  if (canvas.sizeMode !== 'screen') return;
  const root = useComponentStore.getState().root;
  const [w, h] = (root && screenSize({ version: '1', tree: root } as Design)) ?? [80, 25];
  canvas.setCanvasSize(w, h);
}

useComponentStore.subscribe((s, prev) => {
  if (s.root !== prev.root) follow();
});
useCanvasStore.subscribe((s, prev) => {
  if (s.sizeMode !== prev.sizeMode) follow();
});
follow();
