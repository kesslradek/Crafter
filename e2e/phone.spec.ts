// Test 3 (roadmap P0.8, guidelines 10.6): both development pages at a phone's width, with no
// horizontal scrolling.
import { expect, test, type Page } from '@playwright/test';
import { phoneViewport, type ProbeWindow, saveScreenshot, waitForViewer } from './support.ts';

test.use({ viewport: phoneViewport, isMobile: true, hasTouch: true });

const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

test('/dev/viewer fits a phone', async ({ page }, testInfo) => {
  await page.goto('/dev/viewer');
  await waitForViewer(page);
  expect(await scrollsSideways(page)).toBe(false);
  await saveScreenshot(page, testInfo, 'viewer-phone-at-rest');
  const point = await page.evaluate(() =>
    (window as unknown as ProbeWindow).crafterViewerProbe.visiblePointOf('P-001'),
  );
  expect(point).not.toBeNull();
  if (point === null) return;
  await page.touchscreen.tap(point.x, point.y);
  await expect(page.getByTestId('selected-id')).toHaveText('P-001');
  expect(await scrollsSideways(page)).toBe(false);
  await saveScreenshot(page, testInfo, 'viewer-phone-selected');
});

test('/dev/ui fits a phone', async ({ page }, testInfo) => {
  await page.goto('/dev/ui');
  await expect(page.getByRole('heading', { name: 'Component test page' })).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await saveScreenshot(page, testInfo, 'ui-phone');
});
