// Canvas/viewport state management

import { create } from 'zustand';

/**
 * `screen`: the design's Screen size (screenSync.ts keeps it so); `responsive`:
 * the window's; `custom`: being typed in, applied to the Screen.
 */
export type CanvasSizeMode = 'screen' | 'responsive' | 'custom';

interface CanvasState {
  // Dimensions (in terminal columns/rows)
  width: number;
  height: number;
  sizeMode: CanvasSizeMode;

  // View
  zoom: number; // 1.0 = 100%
  panX: number;
  panY: number;

  // Grid
  showGrid: boolean;
  snapToGrid: boolean;
  gridSize: number; // Cell size

  // Actions
  setCanvasSize: (width: number, height: number) => void;
  setSizeMode: (mode: CanvasSizeMode) => void;
  setZoom: (zoom: number) => void;
  setPan: (x: number, y: number) => void;
  resetView: () => void;
  toggleGrid: () => void;
  toggleSnapToGrid: () => void;
  setGridSize: (size: number) => void;
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
  // Initial state - default terminal size
  width: 80,
  height: 25,
  sizeMode: 'screen',
  zoom: 1.0,
  panX: 0,
  panY: 0,
  showGrid: true,
  snapToGrid: false,
  gridSize: 1,

  // Set canvas size
  // Unchanged sizes do not notify: the responsive canvas sets the size from an
  // effect, and a notification that changes nothing would run it again.
  setCanvasSize: (width, height) => {
    const w = Math.max(10, Math.min(200, width));
    const h = Math.max(10, Math.min(100, height));
    if (w !== get().width || h !== get().height) set({ width: w, height: h });
  },

  // Set size mode
  setSizeMode: (mode) => {
    if (mode !== get().sizeMode) set({ sizeMode: mode });
  },

  // Set zoom
  setZoom: (zoom) => {
    set({
      zoom: Math.max(0.25, Math.min(4, zoom)),
    });
  },

  // Set pan
  setPan: (x, y) => {
    set({ panX: x, panY: y });
  },

  // Reset view
  resetView: () => {
    set({ zoom: 1.0, panX: 0, panY: 0 });
  },

  // Toggle grid
  toggleGrid: () => {
    set((state) => ({ showGrid: !state.showGrid }));
  },

  // Toggle snap to grid
  toggleSnapToGrid: () => {
    set((state) => ({ snapToGrid: !state.snapToGrid }));
  },

  // Set grid size
  setGridSize: (size) => {
    set({ gridSize: Math.max(1, size) });
  },
}));
