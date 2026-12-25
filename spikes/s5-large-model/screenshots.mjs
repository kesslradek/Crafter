// Spike S5: pictures of a generated chandelier in the model view, as the bridge meshes it and
// with the coarser GLB, whole and close up, to judge whether the coarser mesh looks worse.
//
//   node spikes/s5-large-model/screenshots.mjs <out folder> <base url> <design code>:<parts> <coarse glb>
import { chromium } from '@playwright/test';

const [, , outDir, baseUrl, spec, coarse] = process.argv;
const [code, n] = spec.split(':');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const [name, file] of [['bridge', null], ['coarse', coarse]]) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  if (file !== null)
    await context.route('**/api/designs/*/parts.glb', (route) => route.fulfill({ path: file, contentType: 'model/gltf-binary' }));
  const page = await context.newPage();
  await page.goto(`${baseUrl}/designs/${code}`);
  await page.waitForFunction((k) => window.crafterViewerProbe?.meshCount() >= k, Number(n), { timeout: 120_000 });
  await page.waitForTimeout(1000);
  const canvas = page.locator('.app-viewer-canvas canvas');
  await canvas.screenshot({ path: `${outDir}/${code}-${name}-whole.png` });
  // Close up: zoom towards a point on one arm's cup and shade with the mouse wheel.
  const point = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.cr-rowbtn')];
    const cup = rows.find((b) => b.textContent.trim() === 'Arm 1 cup')?.closest('tr')?.querySelector('td')?.textContent?.trim();
    return cup === undefined ? null : window.crafterViewerProbe.visiblePointOf(cup);
  });
  if (point !== null) {
    await page.mouse.move(point.x, point.y);
    for (let i = 0; i < 12; i += 1) {
      await page.mouse.wheel(0, -250);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(500);
    await canvas.screenshot({ path: `${outDir}/${code}-${name}-close.png` });
  }
  await context.close();
}
await browser.close();
