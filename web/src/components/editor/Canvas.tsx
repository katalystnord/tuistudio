// Main canvas for displaying the TUI design.
//
// What it shows is the core renderer's terminal cells (`render` in
// src/core), painted by CellCanvas: exactly what the exported code draws in a
// terminal. On top of the cells sit transparent hit boxes, one per component
// (canvas/HitBox.tsx), placed from the renderer's regions, for the editor's
// interaction. The design is rendered once per change (canvas/useDesignView.ts).

import { useEffect, useState, useRef } from 'react';
import { useCanvasStore, useComponentStore, useSelectionStore } from '../../stores';
import { dragStore } from '../../hooks/dragStore';
import { addComponent } from '../../utils/commands';
import { ComponentToolbar } from './ComponentToolbar';
import { CellCanvas } from './canvas/CellCanvas';
import { CanvasSizeControl } from './canvas/CanvasSizeControl';
import { ComponentHitBox } from './canvas/HitBox';
import { useDesignView } from './canvas/useDesignView';

export function Canvas() {
  // The design, laid out and rendered once per change and shared with the
  // sidebar; the canvas settings it shows. Selection is read by the hit boxes.
  const { rendered, theme, regions } = useDesignView();
  const root = useComponentStore((s) => s.root);
  const width = useCanvasStore((s) => s.width);
  const height = useCanvasStore((s) => s.height);
  const zoom = useCanvasStore((s) => s.zoom);
  const sizeMode = useCanvasStore((s) => s.sizeMode);
  const showGrid = useCanvasStore((s) => s.showGrid);
  const setCanvasSize = useCanvasStore((s) => s.setCanvasSize);

  const [isDragOver, setIsDragOver] = useState(false);
  const [isToolbarDocked, setIsToolbarDocked] = useState(() =>
    JSON.parse(localStorage.getItem('toolbar-docked') || 'false')
  );
  const viewportRef = useRef<HTMLDivElement>(null);

  // Listen for toolbar dock state changes
  useEffect(() => {
    const handleDockedChange = () => {
      setIsToolbarDocked(JSON.parse(localStorage.getItem('toolbar-docked') || 'false'));
    };
    window.addEventListener('toolbar-docked-changed', handleDockedChange);
    return () => window.removeEventListener('toolbar-docked-changed', handleDockedChange);
  }, []);

  // Responsive canvas sizing: fit the viewport, and follow it when it
  // changes size (window resize, sidebars, zoom).
  useEffect(() => {
    if (sizeMode !== 'responsive') {
      return;
    }

    const updateCanvasSize = () => {
      if (!viewportRef.current) return;

      // Get available space from the viewport container
      // The p-4 class adds 16px padding on each side
      // Also account for the dropdown selector at the bottom (~40px)
      const availableWidth = viewportRef.current.clientWidth - 32; // minus 2*16px padding
      const availableHeight = viewportRef.current.clientHeight - 72; // minus padding + dropdown space

      const cellWidth = 8;
      const cellHeight = 16;

      // Calculate columns and rows that fit
      const cols = Math.floor(availableWidth / (cellWidth * zoom));
      const rows = Math.floor(availableHeight / (cellHeight * zoom));
      setCanvasSize(cols, rows);
    };

    updateCanvasSize();
    const observer = new ResizeObserver(updateCanvasSize);
    if (viewportRef.current) observer.observe(viewportRef.current);
    return () => observer.disconnect();
  }, [sizeMode, zoom, setCanvasSize]);

  // Keyboard navigation for selected components
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const componentStore = useComponentStore.getState();
      const selectedIds = Array.from(useSelectionStore.getState().selectedIds);
      if (selectedIds.length === 0) return;

      // Only handle arrow keys
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;

      // Don't interfere with input fields
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      e.preventDefault();

      // Shift key = move 5 units, otherwise 1 unit
      const step = e.shiftKey ? 5 : 1;

      // One undo step for the whole selection.
      componentStore.batch(() =>
        selectedIds.forEach((id) => {
          const component = componentStore.getComponent(id);
          if (!component || component.locked) return;

          const currentX = component.layout.x || 0;
          const currentY = component.layout.y || 0;

          let newX = currentX;
          let newY = currentY;

          switch (e.key) {
            case 'ArrowUp':
              newY = Math.max(0, currentY - step);
              break;
            case 'ArrowDown':
              newY = currentY + step;
              break;
            case 'ArrowLeft':
              newX = Math.max(0, currentX - step);
              break;
            case 'ArrowRight':
              newX = currentX + step;
              break;
          }

          componentStore.updateLayout(id, { x: newX, y: newY });
        })
      );
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const cellWidth = 8; // pixels per character
  const cellHeight = 16; // pixels per line

  const viewportWidth = width * cellWidth * zoom;
  const viewportHeight = height * cellHeight * zoom;

  const cellCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);

    const dragData = dragStore.dragData;
    if (!dragData) return;

    // Handle repositioning existing components
    if (dragData.type === 'existing-component' && dragData.componentId) {
      const rect = e.currentTarget.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      // Convert pixel position to character coordinates
      const charX = Math.floor(mouseX / (cellWidth * zoom));
      const charY = Math.floor(mouseY / (cellHeight * zoom));

      // Move by as many cells as the pointer moved since it took hold of the
      // component, so the cell under the pointer stays under it (whatever the
      // parent's border and padding, and wherever the component was grabbed).
      const componentStore = useComponentStore.getState();
      const component = componentStore.getComponent(dragData.componentId);
      const grab = dragStore.grab?.id === dragData.componentId ? dragStore.grab : null;
      if (grab && component) {
        componentStore.updateLayout(dragData.componentId, {
          x: Math.max(0, (component.layout.x || 0) + charX - grab.cellX),
          y: Math.max(0, (component.layout.y || 0) + charY - grab.cellY),
        });
      } else {
        componentStore.updateLayout(dragData.componentId, { x: charX, y: charY });
      }
      dragStore.grab = null;
      dragStore.endDrag();
      return;
    }

    if (dragData.type === 'new-component' && dragData.componentType) {
      addComponent(dragData.componentType, { staggered: true });
    }

    dragStore.endDrag();
  };

  return (
    <div
      ref={viewportRef}
      className="flex-1 h-full flex items-center justify-center bg-muted/20 overflow-hidden p-4 relative"
    >
      {/* Figma-style Component Toolbar - Only show if not docked */}
      {!isToolbarDocked && <ComponentToolbar />}

      {/* isolation keeps the handles' and insertion line's z-indexes inside the
          canvas, so they cannot paint over modals (z-50) rendered elsewhere. */}
      <div
        className="relative"
        style={{ width: viewportWidth, height: viewportHeight, isolation: 'isolate' }}
      >
        {/* The frame sits outside the cells, so it covers none of them. */}
        <div
          className={`absolute -inset-[2px] border-2 rounded pointer-events-none transition-colors ${
            isDragOver ? 'border-primary border-dashed' : 'border-border'
          }`}
        />
        {/* Canvas Background */}
        <div
          className="absolute inset-0"
          style={{ backgroundColor: theme.background() }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => useSelectionStore.getState().clearSelection()}
        >
          {/* The cells */}
          {rendered && (
            <CellCanvas
              ref={cellCanvasRef}
              buffer={rendered.buffer}
              theme={theme}
              cellWidth={cellWidth}
              cellHeight={cellHeight}
              zoom={zoom}
            />
          )}

          {/* Grid */}
          {showGrid && (
            <svg
              className="absolute inset-0 pointer-events-none opacity-20"
              width="100%"
              height="100%"
            >
              <defs>
                <pattern
                  id="grid"
                  width={cellWidth * zoom}
                  height={cellHeight * zoom}
                  patternUnits="userSpaceOnUse"
                >
                  <rect
                    width={cellWidth * zoom}
                    height={cellHeight * zoom}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="0.5"
                  />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#grid)" />
            </svg>
          )}

          {/* Empty State */}
          {!root && (
            <div className="absolute inset-0 flex items-center justify-center text-muted-foreground text-sm pointer-events-none">
              <div className="text-center">
                <p className="mb-2">
                  {isDragOver ? 'Drop to add component' : 'Drag components here'}
                </p>
                <p className="text-xs">or click components in the palette</p>
              </div>
            </div>
          )}

          {/* Hit boxes for the interaction, over the cells */}
          {root && (
            <div className="absolute inset-0">
              <ComponentHitBox
                node={root}
                regions={regions}
                cellWidth={cellWidth}
                cellHeight={cellHeight}
                zoom={zoom}
                cellCanvas={cellCanvasRef}
              />
            </div>
          )}
        </div>

        {/* Canvas Size Selector */}
        <CanvasSizeControl />
      </div>
    </div>
  );
}
