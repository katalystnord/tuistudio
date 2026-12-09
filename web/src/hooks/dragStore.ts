// Drag state shared by the palette, toolbar, tree and canvas.

import type { ComponentType } from '../types';

export interface DragData {
  type: 'new-component' | 'existing-component';
  componentType?: ComponentType;
  componentId?: string;
  sourceIndex?: number;
}

// Drag store for global drag state
class DragStore {
  private listeners: Set<() => void> = new Set();
  private _dragData: DragData | null = null;
  private _isDragging = false;
  /** The component being moved on the canvas, and the cell it was taken by. */
  grab: { id: string; cellX: number; cellY: number } | null = null;

  get dragData() {
    return this._dragData;
  }

  get isDragging() {
    return this._isDragging;
  }

  startDrag(data: DragData) {
    this._dragData = data;
    this._isDragging = true;
    this.notify();
  }

  endDrag() {
    this._dragData = null;
    this._isDragging = false;
    this.notify();
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((listener) => listener());
  }
}

export const dragStore = new DragStore();
