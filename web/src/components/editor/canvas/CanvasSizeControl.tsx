// The canvas size under the canvas: the Screen's (the design's own size),
// responsive (fits the window), or a custom size, which becomes the Screen's.

import { useEffect, useState } from 'react';
import { useCanvasStore, useComponentStore } from '../../../stores';
import type { CanvasSizeMode } from '../../../stores/canvasStore';
import { NumericInput } from '../../properties/LayoutEditor';

export function CanvasSizeControl() {
  const width = useCanvasStore((s) => s.width);
  const height = useCanvasStore((s) => s.height);
  const sizeMode = useCanvasStore((s) => s.sizeMode);
  const [cols, setCols] = useState(width);
  const [rows, setRows] = useState(height);

  // Sync local state when switching away from custom and back
  useEffect(() => {
    if (sizeMode !== 'custom') {
      setCols(width);
      setRows(height);
    }
  }, [sizeMode, width, height]);

  // The size is the design's: it goes into the Screen (one undo step, saved
  // with the design), and the canvas follows the Screen again.
  const handleApply = () => {
    const root = useComponentStore.getState().root;
    if (!root) {
      useCanvasStore.getState().setCanvasSize(cols, rows);
      return;
    }
    useComponentStore.getState().updateProps(root.id, { width: cols, height: rows });
    useCanvasStore.getState().setSizeMode('screen');
  };

  return (
    <div className="absolute -bottom-8 left-0 flex items-center gap-2">
      <select
        value={sizeMode}
        onChange={(e) => useCanvasStore.getState().setSizeMode(e.target.value as CanvasSizeMode)}
        className="px-2 py-0.5 text-[11px] bg-card border border-border/50 rounded focus:border-primary focus:outline-none"
      >
        <option value="screen">Screen</option>
        <option value="responsive">Responsive</option>
        <option value="custom">Custom</option>
      </select>

      {sizeMode === 'custom' ? (
        <>
          <NumericInput
            value={cols}
            onChange={setCols}
            min={10}
            max={200}
            className="w-14 px-1.5 py-0.5 text-[11px] bg-card border border-border/50 rounded focus:border-primary focus:outline-none text-center"
          />
          <span className="text-[10px] text-muted-foreground/60">×</span>
          <NumericInput
            value={rows}
            onChange={setRows}
            min={10}
            max={100}
            className="w-14 px-1.5 py-0.5 text-[11px] bg-card border border-border/50 rounded focus:border-primary focus:outline-none text-center"
          />
          <button
            onClick={handleApply}
            title="Make this the Screen's size"
            className="px-2 py-0.5 text-[11px] bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors"
          >
            Apply
          </button>
        </>
      ) : (
        <span className="text-[10px] text-muted-foreground/60">
          {width}×{height}
        </span>
      )}
    </div>
  );
}
