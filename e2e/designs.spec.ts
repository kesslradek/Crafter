// The frame and the designs (roadmap V1.1, V1.2; artboards A, B, H1, H2, H5): the list, a new
// design with and without its model, history navigation, each refusal said where it happens, the
// design details dialog, the reconcile and cut-list routes inside the shell, and the model
// view of a model that lost its parts. Real FreeCAD runs behind the server, in the run's
// temporary library.
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { phoneViewport, type ProbeWindow, saveScreenshot } from './support.ts';

test.describe.configure({ mode: 'serial' });

const starter = path.resolve('fixtures/starter/starter_lamp.FCStd');
const pendant = path.resolve('fixtures/hex-pendant/hex_pendant_test.FCStd');
const pinwheel = path.resolve('fixtures/pinwheel-lamp/pinwheel_lamp_test.FCStd');

/** The viewer's probe is there once the canvas has drawn, parts or not. */
const waitForProbe = (page: Page) =>
  page.waitForFunction(
    () => (window as unknown as Partial<ProbeWindow>).crafterViewerProbe !== undefined,
    undefined,
    {
      timeout: 30_000,
    },
  );

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

let requested: string[] = [];
test.beforeEach(({ page }) => {
  page.on('request', (request) => requested.push(request.url()));
});

test('a design is created without a model, and the back button walks the pages back', async ({
  page,
}, testInfo) => {
  requested = [];
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Designs', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Create design' }).click();
  await expect(page).toHaveURL('/designs/new');

  // Refused before anything is written: a code that is not one, and no name.
  await page.getByLabel('Code').fill('DS-1');
  await page.getByRole('button', { name: 'Create design' }).click();
  await expect(page.getByText('DS-1 is not a design code.', { exact: false })).toBeVisible();
  await expect(page.getByText('Type the design’s name.')).toBeVisible();

  await page.getByLabel('Code').fill('DS-001');
  await page.getByLabel('Name').fill('Starter fitting');
  await expect(page.getByText('Crafter keeps its own copy of the file')).toBeVisible();
  await saveScreenshot(page, testInfo, 'B-new-design');
  await page.getByRole('button', { name: 'Create design' }).click();

  await expect(page).toHaveURL('/designs/DS-001');
  await expect(page.getByText('DS-001 created')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No model attached' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('DS-001 Starter fitting');
  await expect(page.getByRole('link', { name: 'Model' })).toHaveAttribute('aria-current', 'page');
  await saveScreenshot(page, testInfo, 'H1-no-model');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'No model attached' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/designs/new');
  await page.goBack();
  await expect(page).toHaveURL('/');
  const row = page.getByRole('row', { name: /DS-001/ });
  await expect(row.getByText('No model')).toBeVisible();
  await expect(row.getByRole('link', { name: 'Attach a model' })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL('/designs/new');

  // The same code again is refused by the server, and said on the field.
  await page.getByLabel('Code').fill('DS-001');
  await page.getByLabel('Name').fill('Another');
  await page.getByRole('button', { name: 'Create design' }).click();
  await expect(
    page.getByText('DS-001 is already the code of another design. Choose another code.'),
  ).toBeVisible();
});

test('a model is attached from the model view, a file that is not one refused, then imported', async ({
  page,
}, testInfo) => {
  await page.goto('/designs/DS-001');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Attach FreeCAD file…' }).click();
  await (await chooser).setFiles(starter);
  await expect(page.getByRole('heading', { name: 'Model attached, not imported yet' })).toBeVisible();
  await expect(page.getByText('designs/DS-001-starter-fitting/model/model.FCStd')).toBeVisible();
  await expect(page.getByText('Not imported', { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, 'H2-not-imported');

  const replace = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Replace file…' }).click();
  await (
    await replace
  ).setFiles({ name: 'notes.FCStd', mimeType: 'application/octet-stream', buffer: Buffer.from('not a zip') });
  await expect(page.locator('.cr-error')).toBeVisible();
  await saveScreenshot(page, testInfo, 'H2-refused-file');

  await page.getByRole('button', { name: 'Import model' }).click();
  await expect(page.getByText('Imported', { exact: true })).toBeVisible({ timeout: 60_000 });
  await waitForProbe(page);
  // The starter has three solids with no ID: drawn as dashed outlines, counted for Reconcile.
  await expect(page.getByRole('link', { name: /Reconcile/ })).toContainText('3');
  await expect(page.getByText(/3 solids have no ID/)).toBeVisible();
  await expect(page.locator('canvas').first()).toBeVisible();
  await saveScreenshot(page, testInfo, 'C-unlinked-solids');

  // The reconcile screen and the cut list are inside the one shell; print has no shell. The
  // destination's count is what the reconcile screen lists.
  await page.getByRole('link', { name: /Reconcile/ }).click();
  await expect(page).toHaveURL('/designs/DS-001/reconcile');
  await expect(page.getByRole('heading', { name: 'Model import', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Solids with no ID/ })).toBeVisible();
  await expect(page.locator('tr[data-rc-row]')).toHaveCount(3);
  await expect(page.getByRole('link', { name: /Reconcile/ })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(1);
  await page.getByRole('link', { name: 'Cut list' }).click();
  await expect(page).toHaveURL('/designs/DS-001/cut-list');
  await expect(page.getByRole('heading', { name: 'Cut list', level: 1 })).toBeVisible();
  await page.goto('/designs/DS-001/cut-list/print');
  await expect(page.getByRole('heading', { name: 'Cut list, to print' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0);
});

test('the design details are edited in their dialog and kept', async ({ page }, testInfo) => {
  await page.goto('/designs/DS-001');
  const opener = page.getByRole('button', { name: 'Edit design details…' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Details of DS-001' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Room conditions').fill('Heated living room, dry in winter');
  await dialog.getByRole('textbox', { name: 'Target moisture content %' }).fill('40');
  await dialog.getByRole('button', { name: 'Save details' }).click();
  // The server refuses a value outside 3 to 30, and the dialog stays.
  await expect(dialog.locator('.cr-error')).toBeVisible();
  await saveScreenshot(page, testInfo, 'details-dialog-refused');
  await dialog.getByRole('textbox', { name: 'Target moisture content %' }).fill('9');
  await dialog.getByRole('button', { name: 'Save details' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await page.reload();
  await page.getByRole('button', { name: 'Edit design details…' }).click();
  await expect(page.getByRole('textbox', { name: 'Target moisture content %' })).toHaveValue('9');
  await expect(page.getByLabel('Room conditions')).toHaveValue('Heated living room, dry in winter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a part whose geometry went missing keeps its record, and the panel says what to do', async ({
  page,
}, testInfo) => {
  // Set-up through the server's commands: the hex pendant imported and adopted, then replaced
  // by another model, so all 28 parts are missing and its six solids have no ID.
  const post = (name: string, data: object) => page.request.post(`/api/commands/${name}`, { data });
  expect((await post('createDesign', { code: 'MS-001', name: 'Missing parts' })).ok()).toBe(true);
  const attach = (file: string) =>
    page.request.post('/api/commands/attachModel', {
      multipart: {
        designCode: 'MS-001',
        file: { name: path.basename(file), mimeType: 'application/octet-stream', buffer: readFileSync(file) },
      },
    });
  expect((await attach(pendant)).ok()).toBe(true);
  expect((await post('importModel', { designCode: 'MS-001' })).ok()).toBe(true);
  const codes = Array.from({ length: 28 }, (_, i) => `P-${String(i + 1).padStart(3, '0')}`);
  expect((await post('adoptParts', { designCode: 'MS-001', codes })).ok()).toBe(true);
  expect((await attach(pinwheel)).ok()).toBe(true);

  await page.goto('/designs/MS-001');
  await page.getByRole('button', { name: 'Import model' }).click();
  await expect(page.getByText(/no longer in the model/)).toBeVisible({ timeout: 60_000 });
  await waitForProbe(page);
  expect(
    await page.evaluate(() => (window as unknown as ProbeWindow).crafterViewerProbe.partNames()),
  ).toEqual([]);
  const region = page.getByRole('region', { name: 'Parts, 28' });
  await region.getByRole('button', { name: 'Cable gripper 3' }).click();
  const panel = page.getByRole('complementary');
  await expect(panel.getByText('Last seen in the model')).toBeVisible();
  await expect(panel.getByText('Not in the model')).toBeVisible();
  await expect(panel.getByText('Your record, kept')).toBeVisible();
  await expect(page.getByText('P-027 is not in the model')).toBeVisible();
  await saveScreenshot(page, testInfo, 'H5-geometry-missing');
  await panel.getByRole('button', { name: 'Open reconcile' }).first().click();
  await expect(page).toHaveURL('/designs/MS-001/reconcile');
});

test('the list and the new design page fit a phone', async ({ page }, testInfo) => {
  await page.setViewportSize(phoneViewport);
  await page.goto('/');
  await expect(page.getByRole('row', { name: /DS-001/ })).toBeVisible();
  expect(await sideways(page)).toBe(false);
  await saveScreenshot(page, testInfo, 'A-designs-phone');
  await page.goto('/designs/new');
  expect(await sideways(page)).toBe(false);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await saveScreenshot(page, testInfo, 'A-designs');

  const network = requested.filter((url) => !['data:', 'blob:'].includes(new URL(url).protocol));
  expect(network.length).toBeGreaterThan(0);
  expect(network.filter((url) => new URL(url).hostname !== '127.0.0.1')).toEqual([]);
});
