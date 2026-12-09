// Editor commands the shortcuts, the command palette and the menus share, so
// each is one function rather than a window event someone has to listen for.

import { useComponentStore } from '../stores/componentStore';
import { useSelectionStore } from '../stores/selectionStore';
import { cloneNode } from './treeUtils';
import { saveToCurrentFile } from './fileOps';
import type { ComponentNode } from '../types';

/** Components copied in the editor (not the system clipboard). */
let clipboard: ComponentNode[] = [];

/** Copy the selected components, except the root. Returns how many. */
export function copySelection(): number {
  const store = useComponentStore.getState();
  clipboard = [...useSelectionStore.getState().selectedIds]
    .map((id) => store.getComponent(id))
    .filter((c): c is ComponentNode => !!c && c.id !== 'root')
    .map((c) => cloneNode(c));
  return clipboard.length;
}

/**
 * Paste the copied components into the root, each a little down and right of
 * its original, as one undo step with sizes and children as they were.
 * Returns how many.
 */
export function paste(): number {
  const store = useComponentStore.getState();
  const parentId = store.root?.id;
  if (!parentId || clipboard.length === 0) return 0;
  const ids: string[] = [];
  store.batch(() => {
    for (const original of clipboard) {
      const copy = cloneNode(original);
      copy.layout = {
        ...copy.layout,
        x: ((copy.layout.x as number) ?? 0) + 2,
        y: ((copy.layout.y as number) ?? 0) + 2,
      };
      const id = store.insertSubtree(parentId, copy);
      if (id) ids.push(id);
    }
  });
  if (ids.length === 1) useSelectionStore.getState().select(ids[0]);
  else if (ids.length > 1) useSelectionStore.getState().selectMultiple(ids);
  return ids.length;
}

/** Ask where to save (the toolbar's save dialog). */
export function saveAs(): void {
  window.dispatchEvent(new Event('open-save-dialog'));
}

/** Save to the open file, or ask where when there is none. */
export function save(): void {
  void saveToCurrentFile().then((done) => {
    if (!done) saveAs();
  });
}
