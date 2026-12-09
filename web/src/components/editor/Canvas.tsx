// Main canvas for displaying the TUI design.
//
// What it shows is the core renderer's terminal cells (`render` in
// src/core), painted by CellCanvas: exactly what the exported code draws in a
// terminal. On top of the cells sit transparent hit boxes, one per component,
// placed from the renderer's regions, for the editor's interaction: selection,
// hover, dragging, resizing, dropping and the layout warning outline.

import { useEffect, useMemo, useState, useRef } from 'react';
import { useCanvasStore, useComponentStore, useSelectionStore, useThemeStore } from '../../stores';
import { layoutEngine } from '../../utils/layout';
import { dragStore } from '../../hooks/useDragAndDrop';
import { COMPONENT_LIBRARY, canHaveChildren } from '../../constants/components';
import { Theme, render, type Region } from '../../core';
import { ComponentToolbar } from './ComponentToolbar';
import { NumericInput } from '../properties/LayoutEditor';
import { CellCanvas } from './canvas/CellCanvas';

// ── Canvas size control ───────────────────────────────────────────────────────

function CanvasSizeControl() {
  const canvasStore = useCanvasStore();
  const [cols, setCols] = useState(canvasStore.width);
  const [rows, setRows] = useState(canvasStore.height);

  // Sync local state when switching away from custom and back
  useEffect(() => {
    if (canvasStore.sizeMode !== 'custom') {
      setCols(canvasStore.width);
      setRows(canvasStore.height);
    }
  }, [canvasStore.sizeMode, canvasStore.width, canvasStore.height]);

  const handleApply = () => {
    canvasStore.setCanvasSize(cols, rows);
  };

  return (
    <div className="absolute -bottom-8 left-0 flex items-center gap-2">
      <select
        value={canvasStore.sizeMode}
        onChange={(e) => canvasStore.setSizeMode(e.target.value as any)}
        className="px-2 py-0.5 text-[11px] bg-card border border-border/50 rounded focus:border-primary focus:outline-none"
      >
        <option value="default">Default (80×25)</option>
        <option value="responsive">Responsive</option>
        <option value="custom">Custom</option>
      </select>

      {canvasStore.sizeMode === 'custom' ? (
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
            className="px-2 py-0.5 text-[11px] bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors"
          >
            Apply
          </button>
        </>
      ) : (
        <span className="text-[10px] text-muted-foreground/60">
          {canvasStore.width}×{canvasStore.height}
        </span>
      )}
    </div>
  );
}

/** The component being dragged on the canvas, and the cell it was taken by. */
let dragGrab: { id: string; cellX: number; cellY: number } | null = null;

export function Canvas() {
  // Subscribe to ENTIRE store to avoid stale state
  const componentStore = useComponentStore();
  const canvasStore = useCanvasStore();
  const selectionStore = useSelectionStore();
  const themeStore = useThemeStore();

  const { root } = componentStore;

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
  const sizeMode = canvasStore.sizeMode;
  const zoom = canvasStore.zoom;
  const setCanvasSize = canvasStore.setCanvasSize;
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
      const selectedIds = Array.from(selectionStore.selectedIds);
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
  }, [componentStore, selectionStore]);

  const cellWidth = 8; // pixels per character
  const cellHeight = 16; // pixels per line

  const viewportWidth = canvasStore.width * cellWidth * canvasStore.zoom;
  const viewportHeight = canvasStore.height * cellHeight * canvasStore.zoom;

  // The shared layout engine keeps the layout warnings the sidebar and the
  // hit boxes' red outline read; calculated synchronously, before they render.
  const responsive = canvasStore.sizeMode === 'responsive';
  layoutEngine.calculateLayout(root, canvasStore.width, canvasStore.height, responsive);

  // The cells: the design as a terminal shows it, in the theme the editor uses.
  const themeName = themeStore.currentTheme;
  const theme = useMemo(() => Theme.named(themeName), [themeName]);
  const rendered = useMemo(
    () =>
      root
        ? render(
            { meta: { theme: themeName }, tree: root },
            { width: canvasStore.width, height: canvasStore.height, responsive }
          )
        : null,
    [root, themeName, canvasStore.width, canvasStore.height, responsive]
  );
  const regions = useMemo(
    () => new Map((rendered?.regions ?? []).map((r) => [r.id, r])),
    [rendered]
  );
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
      const charX = Math.floor(mouseX / (cellWidth * canvasStore.zoom));
      const charY = Math.floor(mouseY / (cellHeight * canvasStore.zoom));

      // Move by as many cells as the pointer moved since it took hold of the
      // component, so the cell under the pointer stays under it (whatever the
      // parent's border and padding, and wherever the component was grabbed).
      const component = componentStore.getComponent(dragData.componentId);
      const grab = dragGrab?.id === dragData.componentId ? dragGrab : null;
      if (grab && component) {
        componentStore.updateLayout(dragData.componentId, {
          x: Math.max(0, (component.layout.x || 0) + charX - grab.cellX),
          y: Math.max(0, (component.layout.y || 0) + charY - grab.cellY),
        });
      } else {
        componentStore.updateLayout(dragData.componentId, { x: charX, y: charY });
      }
      dragGrab = null;
      dragStore.endDrag();
      return;
    }

    if (dragData.type === 'new-component' && dragData.componentType) {
      // Add new component to canvas
      let parentId = root?.id;

      if (!parentId) {
        // Create root if it doesn't exist
        const newRoot: import('../../types').ComponentNode = {
          id: 'root',
          type: 'Screen',
          name: 'Main Screen',
          props: { width: 80, height: 24, theme: 'dracula' },
          layout: {
            type: 'absolute',
          },
          style: {
            border: false,
          },
          events: {},
          children: [],
          locked: false,
          hidden: false,
          collapsed: false,
        };
        componentStore.setRoot(newRoot);
        parentId = 'root'; // Now we have a parent to add to
      }

      const def = COMPONENT_LIBRARY[dragData.componentType];
      if (def) {
        // Calculate position with offset so components don't stack on top of each other
        const existingChildren = root?.children.length || 0;
        const offsetX = existingChildren * 2;
        const offsetY = existingChildren * 2;

        const newComponent: Omit<import('../../types').ComponentNode, 'id'> = {
          type: def.type,
          name: def.name,
          props: { ...def.defaultProps },
          layout: {
            ...def.defaultLayout,
            x: offsetX,
            y: offsetY,
          },
          style: { ...def.defaultStyle },
          events: { ...def.defaultEvents },
          children: [],
          locked: false,
          hidden: false,
          collapsed: false,
        };

        const id = componentStore.addComponent(parentId, newComponent);
        if (id) {
          selectionStore.select(id);
        }
      }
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
          onClick={() => selectionStore.clearSelection()}
        >
          {/* The cells */}
          {rendered && (
            <CellCanvas
              ref={cellCanvasRef}
              buffer={rendered.buffer}
              theme={theme}
              cellWidth={cellWidth}
              cellHeight={cellHeight}
              zoom={canvasStore.zoom}
            />
          )}

          {/* Grid */}
          {canvasStore.showGrid && (
            <svg
              className="absolute inset-0 pointer-events-none opacity-20"
              width="100%"
              height="100%"
            >
              <defs>
                <pattern
                  id="grid"
                  width={cellWidth * canvasStore.zoom}
                  height={cellHeight * canvasStore.zoom}
                  patternUnits="userSpaceOnUse"
                >
                  <rect
                    width={cellWidth * canvasStore.zoom}
                    height={cellHeight * canvasStore.zoom}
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
                zoom={canvasStore.zoom}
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

// ── Hit boxes ────────────────────────────────────────────────────────────────

interface ComponentHitBoxProps {
  node: import('../../types').ComponentNode;
  /** Where each component landed, in whole cells (the renderer's regions). */
  regions: Map<string, Region>;
  cellWidth: number;
  cellHeight: number;
  zoom: number;
  /** The painted cells, to show the dragged component under the pointer. */
  cellCanvas: React.RefObject<HTMLCanvasElement | null>;
}

/**
 * A transparent box over one component's cells, and its children's boxes
 * after it (so they stack above it). It draws nothing of the component
 * itself: only the editor's outlines, handles and drop line.
 */
function ComponentHitBox({
  node,
  regions,
  cellWidth,
  cellHeight,
  zoom,
  cellCanvas,
}: ComponentHitBoxProps) {
  const selectionStore = useSelectionStore();
  const componentStore = useComponentStore();

  const isSelected = selectionStore.selectedIds.has(node.id);
  const region = regions.get(node.id);

  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [insertionIndex, setInsertionIndex] = useState<number | null>(null);
  const [resizing, setResizing] = useState<{
    direction: 'e' | 's' | 'se';
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);

  // Global mouse handlers while a resize drag is active. The whole drag is
  // one undo step: the batch closes when the drag ends (or the box unmounts).
  useEffect(() => {
    if (!resizing) return;
    const store = useComponentStore.getState();
    store.beginBatch();

    const handleMouseMove = (e: MouseEvent) => {
      const deltaCharW = Math.round((e.clientX - resizing.startX) / (cellWidth * zoom));
      const deltaCharH = Math.round((e.clientY - resizing.startY) / (cellHeight * zoom));
      const updates: Record<string, number> = {};
      if (resizing.direction !== 's') {
        updates.width = Math.max(4, resizing.startWidth + deltaCharW);
      }
      if (resizing.direction !== 'e') {
        updates.height = Math.max(1, resizing.startHeight + deltaCharH);
      }
      store.updateProps(node.id, updates);
    };

    const handleMouseUp = () => setResizing(null);

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      store.endBatch();
    };
  }, [resizing, cellWidth, cellHeight, zoom, node.id]);

  if (!region) return null;
  // The renderer draws nothing of a hidden component or its children.
  if (region.hidden) return null;

  const cw = cellWidth * zoom;
  const ch = cellHeight * zoom;
  const hasOverflow = layoutEngine.getDebugInfo(node.id)?.overflow === true;

  // Which resize handles to show based on component type
  const getResizeHandles = (): Array<'e' | 's' | 'se'> => {
    if (node.id === 'root') return [];
    // These types have a fixed height: only allow width resize
    const widthOnlyTypes = [
      'Tabs',
      'Button',
      'TextInput',
      'Select',
      'ProgressBar',
      'Spinner',
      'Checkbox',
      'Radio',
      'Toggle',
    ];
    if (widthOnlyTypes.includes(node.type)) return ['e'];
    return ['e', 's', 'se'];
  };

  const handleResizeStart = (e: React.MouseEvent, direction: 'e' | 's' | 'se') => {
    e.preventDefault();
    e.stopPropagation();
    setResizing({
      direction,
      startX: e.clientX,
      startY: e.clientY,
      startWidth: region.width,
      startHeight: region.height,
    });
  };

  const x = region.x * cw;
  const y = region.y * ch;

  /**
   * The component's painted cells as the drag image: the hit box itself is
   * transparent. The copy has to be in the document while the drag starts.
   */
  const setDragImage = (e: React.DragEvent) => {
    const source = cellCanvas.current;
    if (!source || region.width <= 0 || region.height <= 0) return;
    const sx = source.width / Math.max(1, source.clientWidth);
    const copy = document.createElement('canvas');
    copy.width = Math.max(1, Math.round(region.width * cw * sx));
    copy.height = Math.max(1, Math.round(region.height * ch * sx));
    copy.style.cssText = `position:fixed;left:-10000px;top:0;width:${region.width * cw}px;height:${region.height * ch}px`;
    copy
      .getContext('2d')
      ?.drawImage(
        source,
        Math.round(x * sx),
        Math.round(y * sx),
        copy.width,
        copy.height,
        0,
        0,
        copy.width,
        copy.height
      );
    document.body.appendChild(copy);
    e.dataTransfer.setDragImage(copy, 0, 0);
    setTimeout(() => copy.remove(), 0);
  };

  const handleDragStart = (e: React.DragEvent) => {
    e.stopPropagation();
    setDragImage(e);
    const origin = cellCanvas.current?.getBoundingClientRect();
    dragGrab = origin
      ? {
          id: node.id,
          cellX: Math.floor((e.clientX - origin.left) / cw),
          cellY: Math.floor((e.clientY - origin.top) / ch),
        }
      : null;
    setIsDragging(true);
    dragStore.startDrag({
      type: 'existing-component',
      componentId: node.id,
    });
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', node.id);

    // Select the component being dragged
    selectionStore.select(node.id);
  };

  const handleDragEnd = () => {
    setIsDragging(false);
    dragStore.endDrag();
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.stopPropagation();

    // Only containers can accept children
    if (!canHaveChildren(node.type)) {
      e.dataTransfer.dropEffect = 'none';
      return;
    }

    e.preventDefault();

    // Calculate insertion position for flexbox/stack containers
    if (node.children.length > 0 && node.layout.type === 'flexbox') {
      const rect = e.currentTarget.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const isColumn = node.layout.direction === 'column';
      const mousePos = isColumn ? mouseY : mouseX;

      // Find insertion index based on mouse position
      let insertIndex = 0;
      for (let i = 0; i < node.children.length; i++) {
        const child = regions.get(node.children[i].id);
        if (!child) continue;

        const childPos = isColumn ? (child.y - region.y) * ch : (child.x - region.x) * cw;
        const childSize = isColumn ? child.height * ch : child.width * cw;

        if (mousePos < childPos + childSize / 2) {
          insertIndex = i;
          break;
        }
        insertIndex = i + 1;
      }

      setInsertionIndex(insertIndex);
    }
  };

  const handleDragLeave = () => {
    setInsertionIndex(null);
  };

  const handleDrop = (e: React.DragEvent) => {
    // Root Screen should not intercept drops: let canvas handle repositioning
    if (node.id === 'root') {
      return;
    }

    // Only containers can accept children
    if (!canHaveChildren(node.type)) {
      return;
    }

    e.stopPropagation();
    e.preventDefault();

    const dragData = dragStore.dragData;
    if (!dragData) return;

    // Handle new component from palette
    if (dragData.type === 'new-component' && dragData.componentType) {
      const def = COMPONENT_LIBRARY[dragData.componentType];
      if (def) {
        const newComponent: Omit<import('../../types').ComponentNode, 'id'> = {
          type: def.type,
          name: def.name,
          props: { ...def.defaultProps },
          layout: { ...def.defaultLayout, x: 0, y: 0 },
          style: { ...def.defaultStyle },
          events: { ...def.defaultEvents },
          children: [],
          locked: false,
          hidden: false,
          collapsed: false,
        };

        const id = componentStore.addComponent(node.id, newComponent, insertionIndex ?? undefined);
        if (id) {
          selectionStore.select(id);
        }
      }
      setInsertionIndex(null);
      dragStore.endDrag();
      return;
    }

    // Handle existing component reparenting
    if (dragData.type === 'existing-component' && dragData.componentId) {
      // Don't drop on self
      if (dragData.componentId === node.id) return;

      // Move the dragged component to be a child of this component (reparenting)
      componentStore.moveComponent(dragData.componentId, node.id, insertionIndex ?? undefined);
      setInsertionIndex(null);
      dragStore.endDrag();
    }
  };

  const insertionLine = (): React.CSSProperties | null => {
    if (insertionIndex === null || node.layout.type !== 'flexbox') return null;
    const isColumn = node.layout.direction === 'column';
    const padding = typeof node.layout.padding === 'number' ? node.layout.padding : 0;

    let lineX = x;
    let lineY = y;
    let lineWidth = region.width * cw;
    let lineHeight = 2;

    if (insertionIndex === 0) {
      // Insert at beginning (after padding)
      lineX = x + (isColumn ? 0 : padding * cw);
      lineY = y + (isColumn ? padding * ch : 0);
      if (!isColumn) {
        lineWidth = 2;
        lineHeight = region.height * ch;
      }
    } else if (insertionIndex <= node.children.length) {
      // Insert between/after children
      const prev = regions.get(node.children[insertionIndex - 1]?.id);
      if (prev) {
        const gap = typeof node.layout.gap === 'number' ? node.layout.gap : 0;
        if (isColumn) {
          lineY = (prev.y + prev.height + gap / 2) * ch;
        } else {
          lineX = (prev.x + prev.width + gap / 2) * cw;
          lineWidth = 2;
          lineHeight = region.height * ch;
        }
      }
    }
    return { left: lineX, top: lineY, width: lineWidth, height: lineHeight };
  };
  const line = insertionLine();

  return (
    <>
      <div
        data-component-id={node.id}
        draggable={!node.locked && node.id !== 'root'}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onMouseOver={(e) => {
          e.stopPropagation();
          if (node.id !== 'root') setIsHovered(true);
        }}
        onMouseOut={(e) => {
          e.stopPropagation();
          setIsHovered(false);
        }}
        className={`absolute transition-colors ${
          isDragging ? 'bg-primary/20 cursor-grabbing' : 'cursor-grab'
        } ${
          isSelected && node.id !== 'root'
            ? 'ring-2 ring-primary ring-offset-2'
            : isHovered && node.id !== 'root'
              ? 'ring-1 ring-primary/50'
              : hasOverflow
                ? 'ring-1 ring-red-500'
                : ''
        }`}
        style={{
          left: `${x}px`,
          top: `${y}px`,
          width: `${region.width * cw}px`,
          height: `${region.height * ch}px`,
          pointerEvents: node.locked ? 'none' : 'auto',
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (node.id !== 'root') {
            selectionStore.select(node.id, e.shiftKey);
          } else if (!e.shiftKey) {
            selectionStore.clearSelection();
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (node.id !== 'root') {
            if (!selectionStore.isSelected(node.id)) selectionStore.select(node.id);
            window.dispatchEvent(
              new CustomEvent('canvas-context-menu', {
                detail: { id: node.id, x: e.clientX, y: e.clientY },
              })
            );
          }
        }}
      >
        {/* Resize handles: shown when selected (full) or hovered (dimmed preview) */}
        {(isSelected || isHovered) &&
          node.id !== 'root' &&
          !isDragging &&
          getResizeHandles().map((dir) => {
            const handlePositions: Record<string, React.CSSProperties> = {
              e: {
                right: '-4px',
                top: '50%',
                transform: 'translateY(-50%)',
                cursor: 'ew-resize',
              },
              s: {
                bottom: '-4px',
                left: '50%',
                transform: 'translateX(-50%)',
                cursor: 'ns-resize',
              },
              se: { right: '-4px', bottom: '-4px', cursor: 'nwse-resize' },
            };
            return (
              <div
                key={dir}
                data-resize-handle={dir}
                style={{
                  position: 'absolute',
                  width: '8px',
                  height: '8px',
                  backgroundColor: 'hsl(var(--primary))',
                  border: '2px solid white',
                  borderRadius: '2px',
                  zIndex: 50,
                  opacity: isSelected ? 1 : 0.35,
                  pointerEvents: isSelected ? 'auto' : 'none',
                  ...handlePositions[dir],
                }}
                onMouseDown={(e) => handleResizeStart(e, dir)}
              />
            );
          })}
      </div>

      {/* Insertion line indicator */}
      {line && (
        <div
          className="absolute pointer-events-none"
          style={{ ...line, backgroundColor: '#3b82f6', zIndex: 1000 }}
        />
      )}

      {/* Render children */}
      {node.children.map((child) => (
        <ComponentHitBox
          key={child.id}
          node={child}
          regions={regions}
          cellWidth={cellWidth}
          cellHeight={cellHeight}
          zoom={zoom}
          cellCanvas={cellCanvas}
        />
      ))}
    </>
  );
}
