// The application as `pnpm start` runs it (roadmap V1): the built web app served by the Crafter
// server alone, on its one port, no Vite. The run's server is started by `start.ts`, which builds
// the app first (playwright.config.ts), so this costs one build of about a second and no second
// server. The designs are the slice test's (this file runs after it). A page opened directly by
// its address and reloaded works, its scripts and fonts come from that server, nothing is
// fetched from anywhere else, and no page logs an error.
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const origin = 'http://127.0.0.1:47310';

const shot = async (page: Page, testInfo: TestInfo, name: string) => {
  const dir = process.env['CRAFTER_SCREENSHOT_DIR'];
  const file = `built-${name}.png`;
  await page.screenshot({
    path: dir === undefined || dir === '' ? testInfo.outputPath(file) : path.join(dir, file),
    fullPage: true,
  });
};

function watch(page: Page) {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  return {
    errors,
    notFromServer: () =>
      requests.filter(
        (url) => !['data:', 'blob:'].includes(new URL(url).protocol) && new URL(url).origin !== origin,
      ),
    requests,
  };
}

test('the built app, served by the server alone: a design page opened directly and reloaded', async ({
  page,
}, testInfo) => {
  const seen = watch(page);

  // The model view of the hex pendant, by its address, with a part selected.
  await page.goto(`${origin}/designs/HX-001?part=P-002`);
  const parts = page.getByRole('region', { name: 'Parts, 28' });
  await expect(parts).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('banner')).toContainText('Hex pendant');
  await expect(page.getByRole('complementary', { name: 'Part P-002' })).toBeVisible();
  // The 3D view is drawn by its own chunk, loaded with the page.
  await expect(page.locator('.app-model-view canvas')).toBeVisible({ timeout: 30_000 });
  await shot(page, testInfo, 'model');
  await page.reload();
  await expect(parts).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('complementary', { name: 'Part P-002' })).toBeVisible();
  await expect(page.locator('.app-model-view canvas')).toBeVisible();

  // The other pages of a design, each opened directly.
  await page.goto(`${origin}/designs/PW-001/reconcile`);
  await expect(page.getByRole('heading', { name: 'Model import' })).toBeVisible();
  await page.goto(`${origin}/designs/PW-001/cut-list`);
  await expect(page.getByText('Every row has what it needs')).toBeVisible();
  await page.goto(`${origin}/designs/PW-001/cut-list/print`);
  await expect(page.locator('.clp-sheets .cr-sheet').first()).toBeVisible();
  await page.reload();
  await expect(page.locator('.clp-sheets .cr-sheet').first()).toBeVisible();
  await page.goto(`${origin}/designs`);
  await expect(page.getByRole('row', { name: /PW-001/ })).toBeVisible();
  await shot(page, testInfo, 'designs');

  // Scripts, styles and fonts all came from this server, built: no Vite module was asked for.
  expect(seen.requests.some((url) => /\/assets\/index-[\w-]+\.js$/.test(url))).toBe(true);
  expect(seen.requests.some((url) => url.endsWith('.woff2'))).toBe(true);
  expect(seen.requests.filter((url) => url.includes('/@vite/') || url.includes('/src/'))).toEqual([]);
  expect(seen.notFromServer()).toEqual([]);
  expect(seen.errors).toEqual([]);
});
