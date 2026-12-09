// Absolute placement: each child at its layout x and y, measured from inside
// the container's border and padding.

import type { ComponentNode } from '../../types';
import { autoWidth, naturalHeight } from './autosize';
import { inset, layoutNumOr, sizeProp } from './node';
import type { LayoutBox } from './types';

export function calculateAbsoluteLayout(
  container: ComponentNode,
  availableWidth: number,
  availableHeight: number
): Map<string, LayoutBox> {
  const ins = inset(container);
  const out = new Map<string, LayoutBox>();
  for (const child of container.children) {
    const x = layoutNumOr(child, 'x', 0) + ins.left;
    const y = layoutNumOr(child, 'y', 0) + ins.top;
    const w = sizeProp(child, 'width');
    const width =
      typeof w === 'object'
        ? w.cells
        : w === 'fill'
          ? availableWidth - x - ins.right
          : autoWidth(child);
    const h = sizeProp(child, 'height');
    const height =
      typeof h === 'object'
        ? h.cells
        : h === 'fill'
          ? availableHeight - y - ins.bottom
          : naturalHeight(child, width);
    out.set(child.id, { x, y, width, height });
  }
  return out;
}
