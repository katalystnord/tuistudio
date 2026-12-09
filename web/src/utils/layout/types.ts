// Layout calculation types

export interface LayoutBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ComputedLayout extends LayoutBox {
  contentBox: LayoutBox;
  paddingBox: LayoutBox;
  marginBox: LayoutBox;
}

export interface LayoutDebugInfo {
  nodeId: string;
  warnings: LayoutWarning[];
  overflow?: boolean;
  clipped?: boolean;
}

export type LayoutWarning =
  | { type: 'overflow'; axis: 'x' | 'y'; amount: number }
  | { type: 'constraint-violation'; constraint: string }
  | { type: 'negative-space'; dimension: 'width' | 'height' }
  | { type: 'circular-dependency' };
