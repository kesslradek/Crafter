// The model view (roadmap V1.8, V1.9; FR-54, FR-55, FR-56, FR-60), on the hex pendant imported by
// real FreeCAD into the run's temporary library: a design created and its model attached through
// the real file field and imported; the parts adopted (by the server's `adoptParts` command:
// adopting through the reconcile screen is `reconcile.spec.ts`'s and `slice.spec.ts`'s); then the list and the viewer sharing one
// selection, the panel's record edited and kept across a reload, a refused rough size, the LED
// strip's length from `led_len`, and the identical group of five confirmed and split.
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { phoneViewport, type ProbeWindow, saveScreenshot, waitForViewer } from './support.ts';

const fixture = path.resolve('fixtures/hex-pendant/hex_pendant_test.FCStd');
const designCode = 'MV-001';
const partIds = Array.from({ length: 28 }, (_, i) => `P-${String(i + 1).padStart(3, '0')}`);

// One design, built up step by step: the tests run in order and share it.
test.describe.configure({ mode: 'serial' });

const partNames = (page: Page) =>
  page.evaluate(() => (window as unknown as ProbeWindow).crafterViewerProbe.partNames());
const colourOf = (page: Page, id: string) =>
  page.evaluate(
    (partId) => (window as unknown as ProbeWindow).crafterViewerProbe.materialColourOf(partId),
    id,
  );
const visiblePointOf = (page: Page, id: string) =>
  page.evaluate((partId) => (window as unknown as ProbeWindow).crafterViewerProbe.visiblePointOf(partId), id);

async function tokens(page: Page) {
  return page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    const read = (name: string) => style.getPropertyValue(name).trim().toLowerCase();
    return {
      rest: read('--part'),
      selected: read('--part-selected'),
      dim: read('--part-dim'),
      match: read('--part-match'),
    };
  });
}

const panel = (page: Page) => page.getByRole('complementary');
const listButton = (page: Page, name: string) =>
  page.getByRole('region', { name: /^Parts, / }).getByRole('button', { name, exact: true });

let requested: string[] = [];

test.beforeEach(({ page }) => {
  page.on('request', (request) => requested.push(request.url()));
  page.on('websocket', (socket) => requested.push(socket.url()));
});

test('a design is created, its model attached through the file field and imported', async ({
  page,
}, testInfo) => {
  requested = [];
  await page.goto('/designs/new');
  await page.getByLabel('Code').fill(designCode);
  await page.getByLabel('Name').fill('Hex pendant');
  await page.getByLabel('Intended use (optional)').fill('Pendant over a dining table, indoors');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose FreeCAD file…' }).click();
  await (await chooser).setFiles(fixture);
  await expect(page.getByText('hex_pendant_test.FCStd', { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, 'B-new-design-file-chosen');
  await page.getByRole('button', { name: 'Create design' }).click();

  await expect(page).toHaveURL(`/designs/${designCode}`, { timeout: 60_000 });
  await expect(page.getByText(`${designCode} created and its model imported`)).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText(`designs/${designCode}-hex-pendant/model/model.FCStd`).first()).toBeVisible();
  await waitForViewer(page);
  // Every part is in the scene; none is in the plan until it is adopted.
  expect(await partNames(page)).toEqual(partIds);
  await expect(
    page.getByText(/No parts in the plan yet\. The model has 28 parts with IDs to adopt/),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Reconcile/ })).toContainText('28');
  await saveScreenshot(page, testInfo, 'C0-imported-before-adoption');
});

test('after adoption the 28 parts are in the list and in the scene', async ({ page }, testInfo) => {
  const reconciliation = (await (
    await page.request.get(`/api/designs/${designCode}/reconciliation`)
  ).json()) as {
    reconciliation: { toAdopt: { code: string }[] };
  };
  const codes = reconciliation.reconciliation.toAdopt.map((p) => p.code);
  expect(codes).toEqual(partIds);
  // Adopted through the server's command; the screen's own adoption is tested in reconcile.spec.ts.
  const adopted = await page.request.post('/api/commands/adoptParts', { data: { designCode, codes } });
  expect(adopted.ok()).toBe(true);

  await page.goto(`/designs/${designCode}`);
  await waitForViewer(page);
  const rows = page.getByRole('region', { name: 'Parts, 28' }).getByRole('button');
  await expect(rows).toHaveCount(28);
  expect(await partNames(page)).toEqual(partIds);
  const paint = await tokens(page);
  expect(await colourOf(page, 'P-001')).toBe(paint.rest);
  await expect(page.getByRole('link', { name: 'Reconcile' })).not.toContainText(/\d/);
  await saveScreenshot(page, testInfo, 'C-model-nothing-selected');
});

test('the list and the viewer share one selection, and the panel shows the part', async ({
  page,
}, testInfo) => {
  await page.goto(`/designs/${designCode}`);
  await waitForViewer(page);
  const paint = await tokens(page);

  // From the list to the viewer.
  await listButton(page, 'Ring segment 2').click();
  await expect(listButton(page, 'Ring segment 2')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => colourOf(page, 'P-002')).toBe(paint.selected);
  expect(await colourOf(page, 'P-001')).toBe(paint.dim);
  await expect(panel(page).getByRole('heading', { name: 'Ring segment 2' })).toBeVisible();
  await expect(panel(page).getByText('45 × 60 × 473.4 mm').first()).toBeVisible();
  await saveScreenshot(page, testInfo, 'D-part-selected');

  // From the viewer to the list, with a real click where the canopy is visible.
  const point = await visiblePointOf(page, 'P-007');
  expect(point).not.toBeNull();
  if (point === null) return;
  await page.mouse.click(point.x, point.y);
  await expect(listButton(page, 'Canopy')).toHaveAttribute('aria-pressed', 'true');
  await expect(listButton(page, 'Ring segment 2')).toHaveAttribute('aria-pressed', 'false');
  await expect(panel(page).getByRole('heading', { name: 'Canopy' })).toBeVisible();
  expect(await colourOf(page, 'P-007')).toBe(paint.selected);
  expect(await colourOf(page, 'P-002')).toBe(paint.dim);

  // Closing the panel gives focus back to the part's row; clicking empty space clears.
  await panel(page).getByRole('button', { name: 'Close part panel' }).click();
  await expect(listButton(page, 'Canopy')).toBeFocused();
  await expect(panel(page)).toHaveCount(0);
  expect(await colourOf(page, 'P-007')).toBe(paint.rest);

  // The canvas is never a Tab stop.
  const visited: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    visited.push(await page.evaluate(() => document.activeElement?.tagName.toLowerCase() ?? 'none'));
  }
  expect(visited).not.toContain('canvas');
});

test('the record is edited field by field and kept across a reload', async ({ page }, testInfo) => {
  await page.goto(`/designs/${designCode}`);
  await waitForViewer(page);
  await listButton(page, 'Ring segment 2').click();
  await panel(page).getByRole('button', { name: 'Edit record' }).click();

  // Material: the picker, then walnut.
  await panel(page)
    .getByRole('button', { name: /^Material/ })
    .click();
  await page
    .getByRole('dialog', { name: 'Choose a material' })
    .getByLabel(/Walnut, European/)
    .click();
  await expect(panel(page).getByRole('button', { name: /^Material Walnut, European/ })).toBeVisible();

  // Grain: Crafter's choice is the longest; choose the width, see the cut list follow, then
  // choose the longest explicitly.
  await panel(page)
    .getByRole('radio', { name: /^60 mm/ })
    .click();
  await expect(panel(page).getByText('Cut list: 45 × 473.4 × 60 mm')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Clear the choice' })).toBeVisible();
  await panel(page)
    .getByRole('radio', { name: /^473\.4 mm/ })
    .click();
  await expect(panel(page).getByText('Cut list: 45 × 60 × 473.4 mm')).toBeVisible();

  // A rough size smaller than the finished width: the server's refusal, naming the part.
  await panel(page).getByRole('textbox', { name: 'Thickness mm' }).fill('50');
  await panel(page).getByRole('textbox', { name: 'Width mm' }).fill('55');
  await panel(page).getByRole('textbox', { name: 'Length mm' }).fill('500');
  await panel(page).getByRole('button', { name: 'Save rough size' }).click();
  await expect(
    panel(page).getByText('P-002: the rough width, 55 mm, is less than the finished width, 60 mm.'),
  ).toBeVisible();
  await saveScreenshot(page, testInfo, 'E-editing-record-refused');

  await page.reload();
  await waitForViewer(page);
  await listButton(page, 'Ring segment 2').click();
  await expect(panel(page).getByText('Walnut, European').first()).toBeVisible();
  // Chosen, so no longer "the longest size, until you choose".
  await expect(panel(page).getByText('The longest size, until you choose')).toHaveCount(0);
  await expect(panel(page).getByText('473.4 mm', { exact: true }).first()).toBeVisible();
  await expect(panel(page).getByText('Not set').first()).toBeVisible();
});

test('the LED strip takes its length from led_len', async ({ page }, testInfo) => {
  await page.goto(`/designs/${designCode}`);
  await waitForViewer(page);
  await listButton(page, 'LED strip').click();
  await expect(panel(page).getByText('This box is right, and it is not a length')).toBeVisible();
  await panel(page).getByRole('button', { name: 'Edit record' }).click();
  await panel(page)
    .getByRole('radio', { name: /From a parameter of the model/ })
    .click();
  await panel(page).getByRole('combobox').selectOption({ label: 'led_len · 2068.1 mm' });
  await expect(panel(page).getByText('Length only, from parameter').first()).toBeVisible();
  await expect(panel(page).getByText('2068.1 mm', { exact: true }).first()).toBeVisible();
  await saveScreenshot(page, testInfo, 'F-led-strip');
  await page.reload();
  await waitForViewer(page);
  await listButton(page, 'LED strip').click();
  await expect(panel(page).getByText('2068.1 mm', { exact: true }).first()).toBeVisible();
});

test('the identical group of five is confirmed, and one part split out of it', async ({ page }, testInfo) => {
  await page.goto(`/designs/${designCode}`);
  await waitForViewer(page);
  const paint = await tokens(page);
  await listButton(page, 'Ring segment 2').click();
  await panel(page).getByRole('button', { name: 'Review the group…' }).click();
  await expect.poll(() => colourOf(page, 'P-003')).toBe(paint.match);
  expect(await colourOf(page, 'P-007')).toBe(paint.dim);
  await expect(panel(page).getByText('A mirror image has the same shape')).toBeVisible();
  await saveScreenshot(page, testInfo, 'G1-identical-proposed');
  await panel(page).getByRole('button', { name: 'Confirm group of 5' }).click();
  await expect(panel(page).getByText('Confirmed', { exact: true })).toBeVisible();
  await expect(
    panel(page).getByText('5 parts, counted as one row with quantity 5 in the cut list.'),
  ).toBeVisible();

  await listButton(page, 'Ring segment 4').click();
  await expect(panel(page).getByText('Identical to P-002')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Parts, 28' }).getByText('Same as P-002').first(),
  ).toBeVisible();
  const splitRow = panel(page).getByRole('row', { name: /P-004/ });
  await splitRow.getByRole('button', { name: 'Split out…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Split P-004 out of the group?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close without splitting' })).toBeFocused();
  await saveScreenshot(page, testInfo, 'G2-identical-split');
  await dialog.getByRole('button', { name: 'Split P-004 out' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(panel(page).getByText('Stands alone')).toBeVisible();
  await expect(panel(page).getByText('Identical to P-002')).toHaveCount(0);
  await listButton(page, 'Ring segment 2').click();
  await expect(
    panel(page).getByText('4 parts, counted as one row with quantity 4 in the cut list.'),
  ).toBeVisible();
});

test('nothing left this machine, and nothing overflows at phone width', async ({ page }, testInfo) => {
  await page.setViewportSize(phoneViewport);
  await page.goto(`/designs/${designCode}`);
  await waitForViewer(page);
  const sideways = () =>
    page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(await sideways()).toBe(false);
  await saveScreenshot(page, testInfo, 'C-model-phone');
  await listButton(page, 'Ring segment 2').click();
  await expect(panel(page).getByRole('heading', { name: 'Ring segment 2' })).toBeVisible();
  expect(await sideways()).toBe(false);
  await saveScreenshot(page, testInfo, 'D-part-selected-phone');

  // Every request of every test in this file went to the loopback address.
  expect(requested.length).toBeGreaterThan(0);
  const network = requested.filter((url) => !['data:', 'blob:'].includes(new URL(url).protocol));
  expect(network.filter((url) => new URL(url).hostname !== '127.0.0.1')).toEqual([]);
});
