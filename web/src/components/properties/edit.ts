// Where the property panel's edits go: the component it shows, or every
// selected component the edit applies to (provided by PropertyPanel). Each
// edit to several components is one undo step.

import { createContext, useContext } from 'react';
import { useComponentStore } from '../../stores';
import type { ComponentNode } from '../../types';

/** The ids an edit applies to; empty means the component being edited only. */
export const EditTargets = createContext<string[]>([]);

type Part = 'props' | 'layout' | 'style';

/** Applies `updates` to `part` of every component in `ids`, as one undo step. */
export function editAll<P extends Part>(
  ids: string[],
  part: P,
  updates: Partial<ComponentNode[P]>
) {
  const store = useComponentStore.getState();
  store.batch(() => {
    for (const id of ids) {
      if (part === 'props') store.updateProps(id, updates as Partial<ComponentNode['props']>);
      else if (part === 'layout')
        store.updateLayout(id, updates as Partial<ComponentNode['layout']>);
      else store.updateStyle(id, updates as Partial<ComponentNode['style']>);
    }
  });
}

export function useEdit(component: ComponentNode) {
  const ids = useContext(EditTargets);
  const targets = ids.length > 0 ? ids : [component.id];
  return {
    props: (u: Partial<ComponentNode['props']>) => editAll(targets, 'props', u),
    layout: (u: Partial<ComponentNode['layout']>) => editAll(targets, 'layout', u),
    style: (u: Partial<ComponentNode['style']>) => editAll(targets, 'style', u),
  };
}
