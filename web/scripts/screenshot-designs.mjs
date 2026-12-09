// Screenshots of .tui designs in the editor: loads each into the running dev
// server (npm run dev) through the component store and saves a PNG.
//
// Usage: node scripts/screenshot-designs.mjs <out-dir> <design.tui>...
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'fs';
import path from 'path';

const [outDir, ...files] = process.argv.slice(2);
if (!outDir || files.length === 0) {
  console.error('usage: node scripts/screenshot-designs.mjs <out-dir> <design.tui>...');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const url = process.env.TUISTUDIO_URL ?? 'http://localhost:5173/';

// The system Chrome by default (no Playwright browser download needed).
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(url, { waitUntil: 'networkidle' });
for (const file of files) {
  const design = JSON.parse(readFileSync(file, 'utf8'));
  await page.evaluate(async (tree) => {
    const { useComponentStore } = await import('/src/stores/componentStore.ts');
    useComponentStore.getState().setRoot(tree);
  }, design.tree);
  await page.waitForTimeout(400);
  const out = path.join(outDir, `${path.basename(file, '.tui')}.png`);
  await page.screenshot({ path: out });
  console.log(out);
}
await browser.close();
