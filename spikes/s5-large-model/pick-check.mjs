// Spike S5: does a click on the canvas select the part the viewer's probe says is under the
// pointer? Checked on a fresh page, then after the part panel opened and closed (the canvas gets
// narrower and wider again), and records the canvas's and its container's sizes at each stage.
//
//   node spikes/s5-large-model/pick-check.mjs <out.json> <base url> <design code>:<part count> ...
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [, , outPath, baseUrl, ...specs] = process.argv;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const results = [];

const geometry = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector('.app-viewer-canvas canvas');
    const r = (el) => {
      const b = el.getBoundingClientRect();
      return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)];
    };
    return { canvas: r(canvas), wrapper: r(canvas.parentElement), buffer: [canvas.width, canvas.height], scrollY: window.scrollY };
  });

async function tryPicks(page, codes) {
  const out = [];
  for (const code of codes) {
    const point = await page.evaluate((c) => window.crafterViewerProbe.visiblePointOf(c), code);
    if (point === null) continue;
    const onCanvas = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', point);
    if (!onCanvas) continue;
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(400);
    const selected = await page.evaluate(() => new URLSearchParams(location.search).get('part'));
    out.push({ code, point: [Math.round(point.x), Math.round(point.y)], selected, hit: selected === code });
    // Clear without the panel's button, which would change the canvas size: click empty space.
    const empty = await page.evaluate(() => window.crafterViewerProbe.emptyPoint());
    if (selected !== null && empty !== null) {
      await page.mouse.click(empty.x, empty.y);
      await page.waitForTimeout(400);
    }
    if (out.length >= 6) break;
  }
  return out;
}

for (const spec of specs) {
  const [code, n] = spec.split(':');
  const page = await context.newPage();
  await page.goto(`${baseUrl}/designs/${code}`);
  await page.waitForFunction((count) => window.crafterViewerProbe?.meshCount() >= count, Number(n), { timeout: 300_000 });
  await page.waitForTimeout(1000);
  const names = await page.evaluate(() => window.crafterViewerProbe.partNames());
  const candidates = names.filter((_, i) => i % Math.max(1, Math.floor(names.length / 40)) === 0);
  const record = { code };
  record.freshGeometry = await geometry(page);
  record.fresh = await tryPicks(page, candidates);
  // Open the panel from the list and close it again.
  await page.evaluate(() => document.querySelectorAll('.cr-rowbtn')[3].click());
  await page.waitForSelector('aside.app-model-panel');
  await page.waitForTimeout(800);
  record.panelOpenGeometry = await geometry(page);
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await page.waitForTimeout(800);
  record.afterPanelGeometry = await geometry(page);
  record.afterPanel = await tryPicks(page, candidates);
  // Turn the view with the mouse, as a person does, then click again.
  const box = await page.locator('.app-viewer-canvas canvas').boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6, { steps: 30 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  record.afterOrbitGeometry = await geometry(page);
  record.afterOrbit = await tryPicks(page, candidates);
  // And the probe's own check: is the point it returns still on the part after a fresh render?
  record.afterOrbitAgain = await tryPicks(page, candidates);
  // As browser-model.mjs does: select the middle part from the list, turn the view while its
  // panel is open, close the panel, then click.
  await page.evaluate(() => {
    const rows = document.querySelectorAll('.cr-rowbtn');
    rows[Math.floor(rows.length / 2)].click();
  });
  await page.waitForSelector('aside.app-model-panel');
  await page.waitForTimeout(800);
  record.middleSelectedGeometry = await geometry(page);
  const box2 = await page.locator('.app-viewer-canvas canvas').boundingBox();
  await page.mouse.move(box2.x + box2.width * 0.3, box2.y + box2.height / 2);
  await page.mouse.down();
  await page.mouse.move(box2.x + box2.width * 0.7, box2.y + box2.height * 0.6, { steps: 30 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await page.waitForTimeout(800);
  record.afterOrbitWithPanelGeometry = await geometry(page);
  record.afterOrbitWithPanel = await tryPicks(page, candidates);
  const hits = (list) => `${list.filter((p) => p.hit).length} of ${list.length}`;
  console.log(code, 'fresh', hits(record.fresh), JSON.stringify(record.freshGeometry), '| after panel', hits(record.afterPanel), JSON.stringify(record.afterPanelGeometry), '| after orbit', hits(record.afterOrbit), hits(record.afterOrbitAgain), '| after orbit with panel open', hits(record.afterOrbitWithPanel), JSON.stringify(record.middleSelectedGeometry), JSON.stringify(record.afterOrbitWithPanelGeometry));
  results.push(record);
  writeFileSync(outPath, JSON.stringify(results, null, 1));
  await page.close();
}
await browser.close();
