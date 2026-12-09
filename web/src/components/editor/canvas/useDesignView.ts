// The design as the editor shows it: laid out and rendered once per change
// of the design, the theme or the canvas size, and shared by everything that
// shows it (the canvas, its hit boxes, the layout warnings in the sidebar).

import { Theme, render, type Region, type Rendered } from '../../../core';
import type { LayoutEngine } from '../../../utils/layout';
import { useCanvasStore, useComponentStore, useThemeStore } from '../../../stores';
import type { ComponentNode } from '../../../types';

export interface DesignView {
  /** The cells and regions; null before there is a design. */
  rendered: Rendered | null;
  theme: Theme;
  /** Where each component landed, in whole cells. */
  regions: Map<string, Region>;
  /** The layout, for its warnings; null before there is a design. */
  layout: LayoutEngine | null;
  /** Components the layout warned about, in the order it laid them out. */
  warnings: string[];
  /** The same, as a set. */
  warned: Set<string>;
}

type Inputs = [ComponentNode | null, string, number, number, boolean];

let last: { inputs: Inputs; view: DesignView } | undefined;

/** The view for these inputs: the last one again when nothing changed. */
export function designView(...inputs: Inputs): DesignView {
  if (last && last.inputs.every((v, i) => v === inputs[i])) return last.view;
  const [root, themeName, width, height, responsive] = inputs;
  const rendered = root
    ? render({ meta: { theme: themeName }, tree: root }, { width, height, responsive })
    : null;
  const view: DesignView = {
    rendered,
    theme: Theme.named(themeName),
    regions: new Map((rendered?.regions ?? []).map((r) => [r.id, r])),
    layout: rendered?.layout ?? null,
    warnings: rendered?.layout.getNodesWithWarnings() ?? [],
    warned: new Set(rendered?.layout.getNodesWithWarnings() ?? []),
  };
  last = { inputs, view };
  return view;
}

/** The design view, following the stores it depends on (and nothing else). */
export function useDesignView(): DesignView {
  const root = useComponentStore((s) => s.root);
  const themeName = useThemeStore((s) => s.currentTheme);
  const width = useCanvasStore((s) => s.width);
  const height = useCanvasStore((s) => s.height);
  const responsive = useCanvasStore((s) => s.sizeMode === 'responsive');
  return designView(root, themeName, width, height, responsive);
}
