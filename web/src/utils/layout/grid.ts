// Grid placement: equal cells inside the container's border and padding, in
// reading order. A child fills its cell unless it has a size; `auto` is its
// natural size, clamped to the cell.

import type { ComponentNode } from '../../types';
import { autoWidth, naturalHeight } from './autosize';
import { horizontal, inset, layoutNumOr, sizeProp, vertical } from './node';
import type { LayoutBox } from './types';

export function calculateGridLayout(
  container: ComponentNode,
  availableWidth: number,
  availableHeight: number
): Map<string, LayoutBox> {
  const columns = layoutNumOr(container, 'columns', 2);
  const rows = layoutNumOr(container, 'rows', 2);
  const columnGap = layoutNumOr(container, 'columnGap', 0);
  const rowGap = layoutNumOr(container, 'rowGap', 0);
  const ins = inset(container);

  const contentW = availableWidth - horizontal(ins);
  const contentH = availableHeight - vertical(ins);
  const colW = Math.floor((contentW - (columns - 1) * columnGap) / columns);
  const rowH = Math.floor((contentH - (rows - 1) * rowGap) / rows);

  const out = new Map<string, LayoutBox>();
  container.children.forEach((child, i) => {
    const column = i % columns;
    const row = Math.floor(i / columns);
    if (row >= rows) return;
    const w = sizeProp(child, 'width');
    const width =
      typeof w === 'object'
        ? Math.min(w.cells, colW)
        : w === 'auto'
          ? Math.min(autoWidth(child), colW)
          : colW;
    const h = sizeProp(child, 'height');
    const height =
      typeof h === 'object'
        ? Math.min(h.cells, rowH)
        : h === 'auto'
          ? Math.min(naturalHeight(child, width), rowH)
          : rowH;
    out.set(child.id, {
      x: ins.left + column * (colW + columnGap),
      y: ins.top + row * (rowH + rowGap),
      width,
      height,
    });
  });
  return out;
}
