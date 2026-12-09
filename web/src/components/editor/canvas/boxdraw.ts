// Box drawing (U+2500 to U+257F) and block elements (U+2580 to U+259F) drawn
// as shapes, the way terminal emulators such as kitty and Alacritty draw
// them: font glyphs for these rarely fill the cell exactly, so borders built
// from them show gaps and misaligned corners. A port of the Rust editor's
// boxdraw.rs (tuistudio-rs/crates/editor/src/boxdraw.rs) to a 2D canvas.
//
// Everything here is in device pixels. Lines are rectangles with whole-pixel
// edges, placed from the cell's centre, which depends only on the column (for
// vertical lines) or the row (for horizontal ones), so the pieces of
// neighbouring cells meet exactly.

/** What the shapes need of a canvas 2D context. */
export interface ShapeTarget {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  save(): void;
  restore(): void;
  rect(x: number, y: number, w: number, h: number): void;
  clip(): void;
}

/** A cell (or a wide character's cells) in device pixels, edges on whole pixels. */
export interface CellBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Arms of each box drawing character, one hex digit per arm in the order up,
 * right, down, left: 0 none, 1 light, 2 heavy, 3 double. Generated from the
 * Unicode character names ("BOX DRAWINGS UP HEAVY AND RIGHT DOWN LIGHT").
 * Dashes, arcs and diagonals are 0 here and drawn separately.
 */
// prettier-ignore
const ARMS: readonly number[] = [
  0x0101, 0x0202, 0x1010, 0x2020, 0x0000, 0x0000, 0x0000, 0x0000, // U+2500
  0x0000, 0x0000, 0x0000, 0x0000, 0x0110, 0x0210, 0x0120, 0x0220, // U+2508
  0x0011, 0x0012, 0x0021, 0x0022, 0x1100, 0x1200, 0x2100, 0x2200, // U+2510
  0x1001, 0x1002, 0x2001, 0x2002, 0x1110, 0x1210, 0x2110, 0x1120, // U+2518
  0x2120, 0x2210, 0x1220, 0x2220, 0x1011, 0x1012, 0x2011, 0x1021, // U+2520
  0x2021, 0x2012, 0x1022, 0x2022, 0x0111, 0x0112, 0x0211, 0x0212, // U+2528
  0x0121, 0x0122, 0x0221, 0x0222, 0x1101, 0x1102, 0x1201, 0x1202, // U+2530
  0x2101, 0x2102, 0x2201, 0x2202, 0x1111, 0x1112, 0x1211, 0x1212, // U+2538
  0x2111, 0x1121, 0x2121, 0x2112, 0x2211, 0x1122, 0x1221, 0x2212, // U+2540
  0x1222, 0x2122, 0x2221, 0x2222, 0x0000, 0x0000, 0x0000, 0x0000, // U+2548
  0x0303, 0x3030, 0x0310, 0x0130, 0x0330, 0x0013, 0x0031, 0x0033, // U+2550
  0x1300, 0x3100, 0x3300, 0x1003, 0x3001, 0x3003, 0x1310, 0x3130, // U+2558
  0x3330, 0x1013, 0x3031, 0x3033, 0x0313, 0x0131, 0x0333, 0x1303, // U+2560
  0x3101, 0x3303, 0x1313, 0x3131, 0x3333, 0x0000, 0x0000, 0x0000, // U+2568
  0x0000, 0x0000, 0x0000, 0x0000, 0x0001, 0x1000, 0x0100, 0x0010, // U+2570
  0x0002, 0x2000, 0x0200, 0x0020, 0x0201, 0x1020, 0x0102, 0x2010, // U+2578
];

const NONE = 0;
const HEAVY = 2;
const DOUBLE = 3;

/** Whether `symbol` is one character this module draws. */
export function isShape(symbol: string): boolean {
  if (symbol.length !== 1) return false;
  const cp = symbol.charCodeAt(0);
  return cp >= 0x2500 && cp <= 0x259f;
}

/** Line thicknesses for a cell, in whole device pixels. */
interface Pen {
  light: number;
  heavy: number;
  /** Distance from the centre to each line of a double line. */
  gap: number;
}

function pen(cell: CellBox): Pen {
  const w = cell.right - cell.left;
  const h = cell.bottom - cell.top;
  const light = Math.max(1, Math.round(w / 9));
  // The two lines of a double line stay apart, and inside small cells.
  const gap = Math.min(
    Math.max(Math.round(w / 6), light + 1),
    Math.max(light, Math.floor((Math.min(w, h) - light) / 2))
  );
  return { light, heavy: light * 2, gap };
}

/** The centre of a cell on a whole pixel. */
function centre(c: CellBox): [number, number] {
  return [Math.round((c.left + c.right) / 2), Math.round((c.top + c.bottom) / 2)];
}

/** Fill a rectangle given by its edges, rounded to whole pixels. */
function fill(t: ShapeTarget, x0: number, y0: number, x1: number, y1: number): void {
  const l = Math.round(Math.min(x0, x1));
  const r = Math.round(Math.max(x0, x1));
  const tp = Math.round(Math.min(y0, y1));
  const b = Math.round(Math.max(y0, y1));
  if (r > l && b > tp) t.fillRect(l, tp, r - l, b - tp);
}

/**
 * Draw `symbol` into `cell` in `color` if it is one of the characters this
 * module draws; false otherwise. `cell` covers the character's cells;
 * `background` is the cell's, which the shades (░ ▒ ▓) mix with.
 */
export function drawShape(
  t: ShapeTarget,
  cell: CellBox,
  symbol: string,
  color: string,
  background: string
): boolean {
  if (!isShape(symbol)) return false;
  const cp = symbol.charCodeAt(0);
  t.fillStyle = color;
  if (cp >= 0x2580) {
    block(t, cell, cp, color, background);
    return true;
  }
  const p = pen(cell);
  if ((cp >= 0x2504 && cp <= 0x250b) || (cp >= 0x254c && cp <= 0x254f)) dashes(t, cell, cp, p);
  else if (cp >= 0x256d && cp <= 0x2570) arc(t, cell, cp, color, p);
  else if (cp >= 0x2571 && cp <= 0x2573) diagonal(t, cell, cp, color, p);
  else lines(t, cell, ARMS[cp - 0x2500], p);
  return true;
}

/** Straight lines from the centre to the edges, double lines meeting at their corners. */
function lines(t: ShapeTarget, cell: CellBox, arms: number, p: Pen): void {
  const u = (arms >> 12) & 0xf;
  const r = (arms >> 8) & 0xf;
  const d = (arms >> 4) & 0xf;
  const l = arms & 0xf;
  const [cx, cy] = centre(cell);
  const g = p.gap;
  const thickness = (w: number) => (w === HEAVY ? p.heavy : p.light);

  // How far a line toward one side starts behind the centre, so that it meets
  // the lines across it: `a` and `b` are the two perpendicular arms.
  const reach = (a: number, b: number) =>
    Math.max(
      ...[a, b].map((w) => (w === NONE ? 0 : w === DOUBLE ? g + p.light / 2 : thickness(w) / 2))
    );
  // One double line's start, for the line on the side of `same`: short of
  // the perpendicular double arm on that side (to leave the gap), or past the
  // centre to the outer line when there is none on either side.
  const doubleStart = (same: number, other: number) =>
    same === DOUBLE ? g : same === NONE && other === DOUBLE ? -g : 0;

  // Horizontal arms.
  for (const [w, dir] of [
    [r, 1],
    [l, -1],
  ] as const) {
    const edge = dir > 0 ? cell.right : cell.left;
    if (w === NONE) continue;
    if (w === DOUBLE) {
      for (const [s, same, other] of [
        [-1, u, d],
        [1, d, u],
      ] as const) {
        const start = cx + dir * doubleStart(same, other);
        const y = cy + s * g;
        fill(t, start, y - p.light / 2, edge, y + p.light / 2);
      }
    } else {
      const th = thickness(w);
      const start = cx - dir * reach(u, d);
      fill(t, start, cy - th / 2, edge, cy + th / 2);
    }
  }
  // Vertical arms.
  for (const [w, dir] of [
    [d, 1],
    [u, -1],
  ] as const) {
    const edge = dir > 0 ? cell.bottom : cell.top;
    if (w === NONE) continue;
    if (w === DOUBLE) {
      for (const [s, same, other] of [
        [-1, l, r],
        [1, r, l],
      ] as const) {
        const start = cy + dir * doubleStart(same, other);
        const x = cx + s * g;
        fill(t, x - p.light / 2, start, x + p.light / 2, edge);
      }
    } else {
      const th = thickness(w);
      const start = cy - dir * reach(l, r);
      fill(t, cx - th / 2, start, cx + th / 2, edge);
    }
  }
}

function dashes(t: ShapeTarget, cell: CellBox, cp: number, p: Pen): void {
  const table: Record<number, [number, boolean, boolean]> = {
    0x2504: [3, false, false],
    0x2505: [3, true, false],
    0x2506: [3, false, true],
    0x2507: [3, true, true],
    0x2508: [4, false, false],
    0x2509: [4, true, false],
    0x250a: [4, false, true],
    0x250b: [4, true, true],
    0x254c: [2, false, false],
    0x254d: [2, true, false],
    0x254e: [2, false, true],
    0x254f: [2, true, true],
  };
  const [n, heavy, vertical] = table[cp];
  const th = heavy ? p.heavy : p.light;
  const [cx, cy] = centre(cell);
  const len = vertical ? cell.bottom - cell.top : cell.right - cell.left;
  const step = len / n;
  for (let i = 0; i < n; i++) {
    // Each dash is centred in its share of the cell, so dashes repeat evenly
    // across neighbouring cells.
    const a = i * step + step * 0.2;
    const b = (i + 1) * step - step * 0.2;
    if (vertical) fill(t, cx - th / 2, cell.top + a, cx + th / 2, cell.top + b);
    else fill(t, cell.left + a, cy - th / 2, cell.left + b, cy + th / 2);
  }
}

/** Stroke a polyline with flat ends. */
function polyline(t: ShapeTarget, pts: [number, number][], color: string, width: number): void {
  t.strokeStyle = color;
  t.lineWidth = width;
  t.lineCap = 'butt';
  t.lineJoin = 'round';
  t.beginPath();
  // Repeated points would make empty segments, whose joins can stick out.
  const kept = pts.filter(
    ([x, y], i) => i === 0 || Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]) > 1e-6
  );
  kept.forEach(([x, y], i) => (i === 0 ? t.moveTo(x, y) : t.lineTo(x, y)));
  t.stroke();
}

/** A rounded corner: straight in from both edges, a quarter circle between. */
function arc(t: ShapeTarget, cell: CellBox, cp: number, color: string, p: Pen): void {
  const [cx, cy] = centre(cell);
  // Which edges the arc runs to: horizontal side (+1 right, -1 left), vertical (+1 down, -1 up).
  const [hx, vy] =
    cp === 0x256d ? [1, 1] : cp === 0x256e ? [-1, 1] : cp === 0x256f ? [-1, -1] : [1, -1];
  // A line of odd width covers whole pixels when its middle is on a pixel
  // centre: then it covers the same pixels as the straight lines' rectangles.
  const off = (p.light % 2) / 2;
  const lx = cx + off;
  const ly = cy + off;
  const hEdge = hx > 0 ? cell.right : cell.left;
  const vEdge = vy > 0 ? cell.bottom : cell.top;
  // The curve stays inside the cell, between the centre and the two edges.
  const rad = Math.max(0, Math.min(Math.abs(hEdge - lx), Math.abs(vEdge - ly)));
  const ox = lx + hx * rad;
  const oy = ly + vy * rad;
  const pts: [number, number][] = [[hEdge, ly]];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI / 2) * (i / steps);
    // From the point on the horizontal line to the point on the vertical one.
    pts.push([ox - hx * rad * Math.sin(a), oy - vy * rad * Math.cos(a)]);
  }
  pts.push([lx, vEdge]);
  polyline(t, pts, color, p.light);
}

function diagonal(t: ShapeTarget, cell: CellBox, cp: number, color: string, p: Pen): void {
  // Corner to corner; the line's width would stick out past the corners, so
  // it is clipped to the cell.
  t.save();
  t.beginPath();
  t.rect(cell.left, cell.top, cell.right - cell.left, cell.bottom - cell.top);
  t.clip();
  if (cp === 0x2571 || cp === 0x2573)
    polyline(
      t,
      [
        [cell.right, cell.top],
        [cell.left, cell.bottom],
      ],
      color,
      p.light
    );
  if (cp === 0x2572 || cp === 0x2573)
    polyline(
      t,
      [
        [cell.left, cell.top],
        [cell.right, cell.bottom],
      ],
      color,
      p.light
    );
  t.restore();
}

/** Mix `a` over `b`: `a` at `share` (0 to 1). Both "#rrggbb". */
export function mix(a: string, b: string, share: number): string {
  const ch = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  let out = '#';
  for (let i = 0; i < 3; i++) {
    const v = Math.round(ch(a, i) * share + ch(b, i) * (1 - share));
    out += v.toString(16).padStart(2, '0');
  }
  return out;
}

/** Block elements; shades are the colour mixed into the cell's background. */
function block(t: ShapeTarget, cell: CellBox, cp: number, color: string, bg: string): void {
  const { left: x0, top: y0 } = cell;
  const w = cell.right - cell.left;
  const h = cell.bottom - cell.top;
  const part = (fx0: number, fy0: number, fx1: number, fy1: number) =>
    fill(t, x0 + w * fx0, y0 + h * fy0, x0 + w * fx1, y0 + h * fy1);
  const quad = (ul: boolean, ur: boolean, ll: boolean, lr: boolean) => {
    if (ul) part(0, 0, 0.5, 0.5);
    if (ur) part(0.5, 0, 1, 0.5);
    if (ll) part(0, 0.5, 0.5, 1);
    if (lr) part(0.5, 0.5, 1, 1);
  };
  if (cp === 0x2580) part(0, 0, 1, 0.5);
  else if (cp >= 0x2581 && cp <= 0x2588) part(0, 1 - (cp - 0x2580) / 8, 1, 1);
  else if (cp >= 0x2589 && cp <= 0x258f) part(0, 0, (0x2590 - cp) / 8, 1);
  else if (cp === 0x2590) part(0.5, 0, 1, 1);
  else if (cp >= 0x2591 && cp <= 0x2593) {
    t.fillStyle = mix(color, bg, (cp - 0x2590) / 4);
    part(0, 0, 1, 1);
  } else if (cp === 0x2594) part(0, 0, 1, 1 / 8);
  else if (cp === 0x2595) part(7 / 8, 0, 1, 1);
  else if (cp === 0x2596) quad(false, false, true, false);
  else if (cp === 0x2597) quad(false, false, false, true);
  else if (cp === 0x2598) quad(true, false, false, false);
  else if (cp === 0x2599) quad(true, false, true, true);
  else if (cp === 0x259a) quad(true, false, false, true);
  else if (cp === 0x259b) quad(true, true, true, false);
  else if (cp === 0x259c) quad(true, true, false, true);
  else if (cp === 0x259d) quad(false, true, false, false);
  else if (cp === 0x259e) quad(false, true, true, false);
  else quad(false, true, true, true);
}
