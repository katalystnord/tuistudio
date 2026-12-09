// The editor's hit boxes: a transparent box over each component's cells, for
// selection, hover, dragging, resizing, dropping and the layout warning
// outline. They draw nothing of the components themselves: the cells under
// them are the core renderer's.

import { memo, useEffect, useState } from 'react';
import { canHaveChildren } from '../../../constants/components';
import type { Region } from '../../../core';
import { dragStore } from '../../../hooks/dragStore';
import { useComponentStore, useSelectionStore } from '../../../stores';
import type { ComponentNode } from '../../../types';
import { addComponent } from '../../../utils/commands';

interface ComponentHitBoxProps {
  node: ComponentNode;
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
export const ComponentHitBox = memo(function ComponentHitBox({
  node,
  regions,
  cellWidth,
  cellHeight,
  zoom,
  cellCanvas,
}: ComponentHitBoxProps) {
  // Only whether this component is selected: a change elsewhere in the
  // selection does not re-render it.
  const isSelected = useSelectionStore((s) => s.selectedIds.has(node.id));
  const selectionStore = useSelectionStore.getState;
  const componentStore = useComponentStore.getState;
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
  const hasOverflow = region.overflow;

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
    dragStore.grab = origin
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
    selectionStore().select(node.id);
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
      addComponent(dragData.componentType, {
        parent: node.id,
        index: insertionIndex ?? undefined,
        layout: { x: 0, y: 0 },
      });
      setInsertionIndex(null);
      dragStore.endDrag();
      return;
    }

    // Handle existing component reparenting
    if (dragData.type === 'existing-component' && dragData.componentId) {
      // Don't drop on self
      if (dragData.componentId === node.id) return;

      // Move the dragged component to be a child of this component (reparenting)
      componentStore().moveComponent(dragData.componentId, node.id, insertionIndex ?? undefined);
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
            selectionStore().select(node.id, e.shiftKey);
          } else if (!e.shiftKey) {
            selectionStore().clearSelection();
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (node.id !== 'root') {
            if (!selectionStore().isSelected(node.id)) selectionStore().select(node.id);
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
});
