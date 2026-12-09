// The editor's canvas in a real browser: it must paint exactly the renderer's
// cells, and clicking, hovering and dragging on it must keep working.
//
// Usage (needs the dev server, npm run dev; TUISTUDIO_URL overrides the URL):
//   node scripts/check-canvas.mjs [screenshot-dir]
//
// Paint: every 2D call on the canvas (`canvas[data-cell-canvas]`) is recorded
// from its last `setTransform`, which starts each paint. For each sample
// design in tests/layout/designs (in a different theme each, at zoom 1 and at
// zoom 1.5 on a 2x screen), the page renders the design file itself with
// `render()` at the canvas's size, and tests/canvas/check.ts compares the
// recorded calls with those cells: font-independent, see there.
//
// Interaction: clicking a component's cells selects it (the property panel
// shows its name), hovering outlines it, dragging a component in an absolute
// layout moves it with the pointer (the cell it was taken by lands on the cell
// it is dropped on), and the canvas then paints it there. Exits 1 on any failure.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, readdirSync } from 'fs';
import path from 'path';

const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const url = process.env.TUISTUDIO_URL ?? 'http://localhost:5173/';
const designDir = path.join(import.meta.dirname, '..', 'tests', 'layout', 'designs');
const designs = readdirSync(designDir)
  .filter((f) => f.endsWith('.tui'))
  .map((f) => [f, JSON.parse(readFileSync(path.join(designDir, f), 'utf8'))]);
const THEMES = [
  'dracula',
  'solarized-light',
  'nord',
  'gruvbox',
  'default',
  'monokai',
  'tokyo-night',
];

let failures = 0;
const fail = (msg) => {
  failures++;
  console.log(`FAIL ${msg}`);
};
const pass = (msg) => console.log(`ok   ${msg}`);

/** Runs in the page before the app: records the cell canvas's drawing calls. */
function recordCanvas() {
  const P = CanvasRenderingContext2D.prototype;
  const log = (window.__cellCalls = []);
  let paths = [];
  let rects = [];
  let clip;
  const saved = [];
  const mine = (ctx) => ctx.canvas.hasAttribute('data-cell-canvas');
  const wrap = (name, fn) => {
    const orig = P[name];
    P[name] = function (...args) {
      if (mine(this)) fn.call(this, ...args);
      return orig.apply(this, args);
    };
  };
  wrap('setTransform', () => {
    log.length = 0;
    clip = undefined;
  });
  wrap('fillRect', function (x, y, w, h) {
    log.push({ op: 'fillRect', x, y, w, h, fill: this.fillStyle });
  });
  wrap('fillText', function (text, x, y, maxWidth) {
    log.push({
      op: 'fillText',
      text,
      x,
      y,
      maxWidth,
      fill: this.fillStyle,
      font: this.font,
      align: this.textAlign,
      baseline: this.textBaseline,
    });
  });
  wrap('beginPath', () => {
    paths = [];
    rects = [];
  });
  wrap('moveTo', (x, y) => paths.push([[x, y]]));
  wrap('lineTo', (x, y) => paths[paths.length - 1].push([x, y]));
  wrap('rect', (x, y, w, h) => rects.push([x, y, x + w, y + h]));
  wrap('clip', () => {
    clip = rects[rects.length - 1];
  });
  wrap('save', () => saved.push(clip));
  wrap('restore', () => {
    clip = saved.pop();
  });
  wrap('stroke', function () {
    log.push({
      op: 'stroke',
      paths: paths.map((p) => p.slice()),
      width: this.lineWidth,
      stroke: this.strokeStyle,
      clip,
    });
  });
}

/** Load a design into the editor and wait until the canvas has painted it. */
async function load(page, tree, theme, zoom) {
  await page.evaluate(
    async ([tree, theme, zoom]) => {
      const stores = await import('/src/stores/index.ts');
      const canvas = document.querySelector('canvas[data-cell-canvas]');
      const before = canvas?.dataset.paints;
      stores.useThemeStore.getState().setTheme(theme);
      stores.useCanvasStore.getState().setZoom(zoom);
      stores.useSelectionStore.getState().clearSelection();
      stores.useComponentStore.getState().setRoot(tree);
      for (let i = 0; i < 100; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        const c = document.querySelector('canvas[data-cell-canvas]');
        if (c && c.dataset.paints !== before) break;
      }
    },
    [tree, theme, zoom]
  );
  await page.waitForTimeout(150);
}

/** The recorded paint compared with render() of `tree`, in the page. */
async function checkPaint(page, tree) {
  return page.evaluate(async (tree) => {
    const core = await import('/src/core/index.ts');
    const check = await import('/tests/canvas/check.ts');
    const stores = await import('/src/stores/index.ts');
    const cv = stores.useCanvasStore.getState();
    const theme = stores.useThemeStore.getState().currentTheme;
    const design = { meta: { theme }, tree };
    const opts = { width: cv.width, height: cv.height, responsive: cv.sizeMode === 'responsive' };
    const { buffer } = core.render(design, opts);
    const dpr = window.devicePixelRatio;
    const m = { cellWidth: 8 * cv.zoom * dpr, cellHeight: 16 * cv.zoom * dpr };
    const calls = window.__cellCalls.slice();
    return {
      problems: check.checkPaint(calls, buffer, core.Theme.named(theme), m),
      calls: calls.length,
      texts: calls.filter((c) => c.op === 'fillText').length,
      text: core.toText(buffer),
    };
  }, tree);
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });

// ---------------------------------------------------------------- painting
for (const [zoom, dpr] of [
  [1, 1],
  [1.5, 2],
]) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: dpr,
  });
  await page.addInitScript(recordCanvas);
  await page.goto(url, { waitUntil: 'networkidle' });
  for (const [i, [file, design]] of designs.entries()) {
    const theme = THEMES[i % THEMES.length];
    await load(page, design.tree, theme, zoom);
    const r = await checkPaint(page, design.tree);
    const what = `${file} (${theme}, zoom ${zoom}, ${dpr}x): ${r.calls} calls, ${r.texts} texts`;
    if (r.calls === 0) fail(`${what}: nothing recorded`);
    else if (r.problems.length) fail(`${what}\n  ${r.problems.join('\n  ')}`);
    else pass(what);
    if (shots && dpr === 1)
      await page.screenshot({ path: path.join(shots, file.replace('.tui', '.png')) });
  }

  // Repaint time: a design of about 200 components, measured in the page.
  if (dpr === 1 || process.env.PERF_ALL) {
    const t = await page.evaluate(async () => {
      const core = await import('/src/core/index.ts');
      const { paintCells, CELL_FONT_FAMILY } =
        await import('/src/components/editor/canvas/paintCells.ts');
      const kinds = ['Text', 'Button', 'Checkbox', 'ProgressBar', 'Box'];
      const children = [];
      for (let i = 0; i < 200; i++) {
        const type = kinds[i % kinds.length];
        children.push({
          id: `c${i}`,
          type,
          name: `c${i}`,
          props:
            type === 'Text'
              ? { content: `item ${i}`, width: 9, height: 1 }
              : { label: `b${i}`, value: i % 100, width: 9, height: 3 },
          layout: { type: 'absolute', x: (i % 20) * 10, y: Math.floor(i / 20) * 4 },
          style:
            type === 'Box'
              ? { border: true, borderStyle: 'rounded', backgroundColor: 'blue' }
              : { color: 'cyan', bold: i % 2 === 0 },
          events: {},
          children: [],
        });
      }
      const tree = {
        id: 'root',
        type: 'Screen',
        name: 'perf',
        props: {},
        layout: { type: 'absolute' },
        style: {},
        events: {},
        children,
      };
      const opts = { width: 200, height: 40, responsive: true };
      const theme = core.Theme.named('dracula');
      const canvas = document.createElement('canvas');
      canvas.width = 200 * 8;
      canvas.height = 40 * 16;
      const ctx = canvas.getContext('2d');
      const runs = 30;
      let renderMs = 0;
      let paintMs = 0;
      let buffer;
      for (let i = 0; i < runs + 5; i++) {
        const t0 = performance.now();
        buffer = core.render({ meta: { theme: 'dracula' }, tree }, opts).buffer;
        const t1 = performance.now();
        paintCells(ctx, buffer, theme, {
          cellWidth: 8,
          cellHeight: 16,
          fontFamily: CELL_FONT_FAMILY,
        });
        ctx.getImageData(0, 0, 1, 1); // wait for the drawing to finish
        const t2 = performance.now();
        if (i >= 5) {
          renderMs += t1 - t0;
          paintMs += t2 - t1;
        }
      }
      const filled = buffer.content.filter((c) => c.symbol !== ' ').length;
      return { render: renderMs / runs, paint: paintMs / runs, filled };
    });
    console.log(
      `time 200 components on 200x40 cells (${t.filled} non-blank): render ${t.render.toFixed(2)} ms, paint ${t.paint.toFixed(2)} ms, per repaint ${(t.render + t.paint).toFixed(2)} ms`
    );
  }
  await page.close();
}

// ------------------------------------------------------------- interaction
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(recordCanvas);
  await page.goto(url, { waitUntil: 'networkidle' });
  const dashboard = designs.find(([f]) => f === 'dashboard.tui')[1];
  await load(page, dashboard.tree, 'dracula', 1);

  // The screen position of a cell's middle.
  const cellAt = async (x, y) => {
    const box = await page.locator('canvas[data-cell-canvas]').boundingBox();
    return [box.x + (x + 0.5) * 8, box.y + (y + 0.5) * 16];
  };
  const region = (id) =>
    page.evaluate(async (id) => {
      const core = await import('/src/core/index.ts');
      const stores = await import('/src/stores/index.ts');
      const cv = stores.useCanvasStore.getState();
      const root = stores.useComponentStore.getState().root;
      const { regions } = core.render(
        { tree: root },
        { width: cv.width, height: cv.height, responsive: false }
      );
      return regions.find((r) => r.id === id);
    }, id);
  const selected = () =>
    page.evaluate(async () => {
      const stores = await import('/src/stores/index.ts');
      return [...stores.useSelectionStore.getState().selectedIds];
    });

  // Click: select the title (a Text) by its cells.
  const title = dashboard.tree.children[1].children[1].children[0];
  const tr = await region(title.id);
  await page.mouse.click(...(await cellAt(tr.x + 1, tr.y)));
  await page.waitForTimeout(150);
  const sel = await selected();
  const panel = await page
    .locator('.text-\\[11px\\].font-semibold.truncate')
    .first()
    .textContent()
    .catch(() => null);
  if (sel.length === 1 && sel[0] === title.id && panel === title.name)
    pass(`click selects "${title.name}" and the property panel shows it`);
  else
    fail(
      `click: selected ${JSON.stringify(sel)}, panel shows ${JSON.stringify(panel)}, want ${title.id} / ${title.name}`
    );
  if (shots) await page.screenshot({ path: path.join(shots, 'interaction-selected.png') });

  // Hover: another component gets the hover outline.
  const nav = dashboard.tree.children[1].children[0];
  const nr = await region(nav.id);
  await page.mouse.move(...(await cellAt(nr.x + 2, nr.y + 1)));
  await page.waitForTimeout(150);
  const hoverClass = await page.locator(`[data-component-id="${nav.id}"]`).getAttribute('class');
  if (/\bring-1\b/.test(hoverClass ?? '')) pass(`hover outlines "${nav.name}"`);
  else fail(`hover: "${nav.name}" has classes ${hoverClass}`);
  if (shots) await page.screenshot({ path: path.join(shots, 'interaction-hover.png') });

  // Drag: a Button in an absolute layout moves to the cell it is dropped on.
  const absolute = {
    id: 'root',
    type: 'Screen',
    name: 'Main Screen',
    props: { width: 80, height: 25 },
    layout: { type: 'absolute' },
    style: { border: true },
    events: {},
    children: [
      {
        id: 'btn',
        type: 'Button',
        name: 'go',
        props: { label: 'Go', width: 8, height: 3 },
        layout: { type: 'absolute', x: 4, y: 3 },
        style: { border: true, borderStyle: 'rounded', color: 'green' },
        events: {},
        children: [],
      },
    ],
  };
  await load(page, absolute, 'dracula', 1);
  const br = await region('btn');
  const [fromX, fromY] = await cellAt(br.x + 1, br.y + 1);
  const [toX, toY] = await cellAt(30, 12);
  const canvasBox = await page.locator('canvas[data-cell-canvas]').boundingBox();
  await page.dragAndDrop('[data-component-id="btn"]', '[data-component-id="root"]', {
    sourcePosition: { x: fromX - (canvasBox.x + br.x * 8), y: fromY - (canvasBox.y + br.y * 16) },
    targetPosition: { x: toX - canvasBox.x, y: toY - canvasBox.y },
  });
  await page.waitForTimeout(300);
  const moved = await region('btn');
  const layout = await page.evaluate(async () => {
    const stores = await import('/src/stores/index.ts');
    return stores.useComponentStore.getState().root.children[0].layout;
  });
  const after = await checkPaint(
    page,
    await page.evaluate(
      async () => (await import('/src/stores/index.ts')).useComponentStore.getState().root
    )
  );
  const painted = after.text.split('\n')[moved.y].slice(moved.x, moved.x + moved.width);
  // Taken by its cell (1, 1) and dropped on (30, 12): its corner lands on (29, 11).
  if (moved.x === 29 && moved.y === 11 && after.problems.length === 0 && painted.startsWith('╭'))
    pass(
      `drag moves "go" from (${br.x}, ${br.y}) to (29, 11) and the canvas paints it there ("${painted}")`
    );
  else
    fail(
      `drag: layout ${JSON.stringify(layout)}, region (${moved.x}, ${moved.y}), row there "${painted}", paint problems ${after.problems.length}`
    );
  await page.mouse.move(...(await cellAt(31, 13)));
  await page.mouse.click(...(await cellAt(31, 13)));
  await page.waitForTimeout(150);
  if (shots) await page.screenshot({ path: path.join(shots, 'interaction-dragged.png') });
  await page.close();
}

await browser.close();
console.log(failures ? `${failures} check(s) failed` : 'all canvas checks passed');
process.exit(failures ? 1 : 0);
