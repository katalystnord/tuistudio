// The design's terminal cells on an HTML canvas: paints the Buffer the core's
// renderer produced (see paintCells.ts) at the editor's zoom, sharp at any
// device pixel ratio. Purely visual; the editor's interaction sits on top.

import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Buffer, Theme } from '../../../core';
import { CELL_FONT_FAMILY, paintCells } from './paintCells';

interface CellCanvasProps {
  buffer: Buffer;
  theme: Theme;
  /** One cell in CSS pixels at zoom 1. */
  cellWidth: number;
  cellHeight: number;
  zoom: number;
}

/** The device pixel ratio, kept current when it changes (browser zoom, another screen). */
function useDevicePixelRatio(): number {
  const [dpr, setDpr] = useState(() => window.devicePixelRatio || 1);
  useEffect(() => {
    const update = () => setDpr(window.devicePixelRatio || 1);
    const mq = window.matchMedia(`(resolution: ${dpr}dppx)`);
    mq.addEventListener('change', update);
    window.addEventListener('resize', update);
    return () => {
      mq.removeEventListener('change', update);
      window.removeEventListener('resize', update);
    };
  }, [dpr]);
  return dpr;
}

export const CellCanvas = forwardRef<HTMLCanvasElement, CellCanvasProps>(function CellCanvas(
  { buffer, theme, cellWidth, cellHeight, zoom },
  ref
) {
  const own = useRef<HTMLCanvasElement | null>(null);
  const dpr = useDevicePixelRatio();
  const [fontsReady, setFontsReady] = useState(0);

  // Text drawn before a font finishes loading uses a fallback: paint again then.
  useEffect(() => {
    let live = true;
    document.fonts?.ready.then(() => live && setFontsReady((n) => n + 1));
    return () => {
      live = false;
    };
  }, []);

  const { width, height } = buffer.area;
  const cw = cellWidth * zoom * dpr;
  const ch = cellHeight * zoom * dpr;
  const pixelWidth = Math.round(width * cw);
  const pixelHeight = Math.round(height * ch);

  useLayoutEffect(() => {
    const canvas = own.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    paintCells(ctx, buffer, theme, { cellWidth: cw, cellHeight: ch, fontFamily: CELL_FONT_FAMILY });
    canvas.dataset.paints = String(Number(canvas.dataset.paints ?? 0) + 1);
  }, [buffer, theme, cw, ch, pixelWidth, pixelHeight, fontsReady]);

  return (
    <canvas
      ref={(el) => {
        own.current = el;
        if (typeof ref === 'function') ref(el);
        else if (ref) ref.current = el;
      }}
      data-cell-canvas=""
      className="absolute left-0 top-0 pointer-events-none"
      style={{ width: pixelWidth / dpr, height: pixelHeight / dpr }}
    />
  );
});
