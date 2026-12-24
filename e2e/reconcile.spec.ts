// The reconcile screen (roadmap V1.7, FR-61, FR-58), inside the shell at its real route, against the real
// FreeCAD behind the test server's temporary library (stamping allowed there). Each test sets its
// own design up through the server's commands.
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  adoptAll,
  attach,
  bytesOf,
  designWithModel,
  fixtures,
  importModel,
  reconciliationOf,
  removeVariantFolders,
  scrollsSideways,
  variantOf,
  withIdsCleared,
} from './screens-support.ts';
import { phoneViewport, saveScreenshot } from './support.ts';

test.afterAll(() => {
  removeVariantFolders();
});

/** The window only, for a dialog over the page (a full-page shot cuts the fixed scrim). */
async function saveWindow(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const dir = process.env['CRAFTER_SCREENSHOT_DIR'];
  const file =
    dir === undefined || dir === '' ? testInfo.outputPath(`${name}.png`) : path.join(dir, `${name}.png`);
  await page.screenshot({ path: file });
}

const reconcile = (code: string) => `/designs/${code}/reconcile`;
const willGet = (page: Page, objectName: string) => page.locator(`tr[data-rc-row="${objectName}"] td`).nth(4);

test('pinwheel: six unlinked solids become six parts through the screen, in the order the owner chose', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  await designWithModel(request, 'PW-101', 'Pinwheel floor lamp', bytesOf(fixtures.pinwheel), {
    imported: false,
  });
  await page.goto(reconcile('PW-101'));
  await expect(page.getByRole('heading', { name: 'The model is not imported yet' })).toBeVisible();
  await saveScreenshot(page, testInfo, 'reconcile-not-imported');
  await page.getByRole('button', { name: 'Import the model' }).click();

  // Design D: a first import with no IDs, every solid ticked, codes in list order.
  await expect(page.getByRole('heading', { name: 'Solids with no ID' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('This model has no parts yet')).toBeVisible();
  await expect(willGet(page, 'Globe')).toHaveText('P-001');
  await expect(willGet(page, 'StoneBase')).toHaveText('P-006');
  await saveScreenshot(page, testInfo, 'reconcile-first-import');

  // Reorder by keyboard: StoneBase to the top, five presses of Enter on its "Move up"; focus stays on the row.
  const stoneUp = page.locator('tr[data-rc-row="StoneBase"]').getByRole('button', { name: 'Move up' });
  await stoneUp.focus();
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('Enter');
  await expect(page.locator('tr[data-rc-row]').first()).toHaveAttribute('data-rc-row', 'StoneBase');
  await expect(
    page.locator('tr[data-rc-row="StoneBase"]').getByRole('button', { name: 'Move down' }),
  ).toBeFocused();
  // And Plank1 one place down, below Plank2.
  await page.locator('tr[data-rc-row="Plank1"]').getByRole('button', { name: 'Move down' }).click();
  const order = ['StoneBase', 'Globe', 'Plank2', 'Plank1', 'Plank3', 'Plank4'];
  await expect(page.locator('tr[data-rc-row]')).toHaveCount(6);
  expect(
    await page
      .locator('tr[data-rc-row]')
      .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-rc-row'))),
  ).toEqual(order);
  for (const [i, name] of order.entries()) await expect(willGet(page, name)).toHaveText(`P-00${i + 1}`);
  await saveScreenshot(page, testInfo, 'reconcile-reordered');

  // The write dialog says what is written, how, and what is known about an open file (S6).
  const add = page.getByRole('button', { name: 'Add 6 as new parts…' });
  await add.click();
  const dialog = page.getByRole('dialog', { name: 'Write 6 IDs into the model file' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Close model.FCStd in FreeCAD first')).toBeVisible();
  await expect(dialog.getByText('The current file is kept in model/backup/', { exact: false })).toBeVisible();
  await expect(dialog.locator('tbody tr').first()).toContainText('StoneBase');
  await expect(dialog.locator('tbody tr').first()).toContainText('P-001');
  // Focus is inside the dialog; Escape closes it and gives focus back to the button that opened it.
  await expect(dialog.getByRole('button', { name: 'Close without writing' })).toBeFocused();
  await saveWindow(page, testInfo, 'reconcile-confirm-dialog');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();

  await add.click();
  await dialog.getByRole('button', { name: 'Write 6 IDs' }).click();
  const written = page.getByText('P-001 to P-006 are written into model.FCStd');
  await expect(written).toBeVisible({ timeout: 60_000 });
  await expect(
    page.getByText('close it there without saving and open it again', { exact: false }),
  ).toBeVisible();
  await expect(page.locator('.rc-focus-region')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Unchanged parts' })).toBeVisible();
  await saveScreenshot(page, testInfo, 'reconcile-written');

  const after = await reconciliationOf(request, 'PW-101');
  expect(Object.fromEntries((after.unchanged ?? []).map((p) => [p.objectName, p.code]))).toEqual(
    Object.fromEntries(order.map((name, i) => [name, `P-00${i + 1}`])),
  );
});

test('hex pendant: 28 adopted through the screen, then a changed model shows sizes before and after', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  const hex = bytesOf(fixtures.hex);
  await designWithModel(request, 'HX-101', 'Hex pendant', hex);
  await page.goto(reconcile('HX-101'));
  await expect(page.getByRole('heading', { name: 'IDs the plan does not know' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Adopt 28 parts' })).toBeVisible();
  await saveScreenshot(page, testInfo, 'reconcile-to-adopt');
  await page.getByRole('button', { name: 'Adopt 28 parts' }).click();
  await expect(page.getByText('28 parts adopted into the plan')).toBeVisible();
  await expect(page.getByText('The model and the plan agree. Nothing to do.')).toBeVisible();
  await page.getByRole('button', { name: 'Unchanged parts' }).click();
  await expect(page.locator('#rc-unchanged tbody tr')).toHaveCount(28);
  await saveScreenshot(page, testInfo, 'reconcile-nothing-to-do');

  // "Import again" in the shell, from the model view: the reconcile screen shows that import's
  // result, because it is the same mutation, not a second one.
  await page.goto('/designs/HX-101');
  const designBar = page.getByRole('banner');
  await designBar.getByRole('button', { name: 'Import again' }).click();
  await expect(designBar.getByRole('button', { name: 'Import again' })).toBeEnabled({ timeout: 60_000 });
  await page.getByRole('link', { name: /Reconcile/ }).click();
  await expect(page).toHaveURL('/designs/HX-101/reconcile');
  await expect(page.getByText('model.FCStd has not changed since the import before')).toBeVisible();

  // The ring widened to 800 mm in FreeCAD, saved over the model and imported.
  await attach(
    request,
    'HX-101',
    await variantOf(hex, [{ op: 'set-parameter', alias: 'ring_af', expression: '800 mm' }]),
  );
  expect(await importModel(request, 'HX-101')).toBe(200);
  await page.reload();
  const changed = page.locator('#rc-changed');
  await expect(changed.getByRole('heading', { name: 'Parts whose geometry changed' })).toBeVisible();
  const segment = changed.locator('tbody tr', { hasText: 'Ring segment 2' });
  await expect(segment).toContainText('45 × 60 × 531.2 mm');
  await expect(segment).toContainText('was');
  await expect(segment).toContainText('45 × 60 × 473.4 mm');
  const gripper = changed.locator('tbody tr', { hasText: 'Cable gripper 1' });
  await expect(gripper).toContainText('Position');
  await expect(gripper).toContainText('50.0 mm');
  await expect(segment.getByRole('link', { name: 'Show in model' })).toHaveAttribute(
    'href',
    '/designs/HX-101?part=P-002',
  );
  await saveScreenshot(page, testInfo, 'reconcile-geometry-changed');
});

test('a missing part reassigned to its solid, another deleted', async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const hex = bytesOf(fixtures.hex);
  await designWithModel(request, 'HX-102', 'Hex pendant', hex);
  await adoptAll(request, 'HX-102');
  await attach(request, 'HX-102', await withIdsCleared(hex, ['Gripper3', 'Canopy']));
  expect(await importModel(request, 'HX-102')).toBe(200);

  await page.goto(reconcile('HX-102'));
  const missing = page.locator('#rc-missing');
  await expect(missing.getByRole('heading', { name: 'Parts missing from the model' })).toBeVisible();
  await expect(missing.locator('tbody tr')).toHaveCount(2);
  await saveScreenshot(page, testInfo, 'reconcile-missing');

  await missing.locator('tbody tr', { hasText: 'P-027' }).getByRole('button', { name: 'Reassign…' }).click();
  const reassign = page.getByRole('dialog', { name: 'Reassign P-027, Cable gripper 3' });
  await expect(reassign).toBeVisible();
  // The solid of the same shape is suggested, not forced: any unlinked solid can be chosen (D9).
  await expect(reassign.getByRole('radio', { name: 'Gripper3 takes P-027' })).toBeChecked();
  await expect(reassign.getByRole('radio', { name: 'Canopy takes P-027' })).toBeEnabled();
  await expect(reassign.getByText('Close model.FCStd in FreeCAD first')).toBeVisible();
  await saveWindow(page, testInfo, 'reconcile-reassign-dialog');
  await reassign.getByRole('button', { name: 'Reassign and write P-027' }).click();
  await expect(page.getByText('P-027 is written into Gripper3 in model.FCStd')).toBeVisible({
    timeout: 60_000,
  });

  await missing
    .locator('tbody tr', { hasText: 'P-007' })
    .getByRole('button', { name: 'Delete record…' })
    .click();
  const remove = page.getByRole('dialog', { name: 'Delete the record of P-007, Canopy?' });
  await expect(remove).toBeVisible();
  await expect(remove).toContainText('never given out again');
  await expect(remove).toContainText('The model file is not touched.');
  await saveWindow(page, testInfo, 'reconcile-delete-dialog');
  await remove.getByRole('button', { name: 'Delete P-007' }).click();
  await expect(page.getByText('The record of P-007 is deleted')).toBeVisible();
  await expect(page.locator('#rc-missing')).toHaveCount(0);
  // The canopy's object stays a solid with no ID, listed again at every import (D8).
  await expect(page.locator('tr[data-rc-row="Canopy"]')).toBeVisible();
  await saveScreenshot(page, testInfo, 'reconcile-after-reassign-and-delete');

  const after = await reconciliationOf(request, 'HX-102');
  expect(after.missing).toEqual([]);
  expect((after.unchanged ?? []).find((p) => p.code === 'P-027')?.objectName).toBe('Gripper3');
  expect((after.unchanged ?? []).some((p) => p.code === 'P-007')).toBe(false);
  expect(after.unlinked?.map((u) => u.objectName)).toEqual(['Canopy']);
});

test('a duplicated ID stops the import until the owner says which object keeps it', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  const copy = await variantOf(bytesOf(fixtures.hex), [
    { op: 'set-crafter-id', objectName: 'Segment2', crafterId: 'P-001' },
  ]);
  await designWithModel(request, 'HX-103', 'Hex pendant', copy, { imported: false });
  expect(await importModel(request, 'HX-103')).toBe(422);

  await page.goto(reconcile('HX-103'));
  await expect(page.getByText('P-001 is on 2 objects in the model')).toBeVisible();
  await expect(page.getByText('Import stopped').first()).toBeVisible();
  // Nothing else is shown as reconciled while the stop holds.
  await expect(page.getByRole('heading', { name: 'IDs the plan does not know' })).toHaveCount(0);
  const keep = page.getByRole('button', { name: /^Keep P-001 on/ });
  await expect(keep).toBeDisabled();
  await saveScreenshot(page, testInfo, 'reconcile-import-stopped');
  await page.getByRole('radio', { name: 'Segment1 keeps P-001' }).check();
  await page.getByRole('button', { name: 'Keep P-001 on Segment1…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Keep P-001 on Segment1' });
  await expect(dialog).toContainText('removes the CrafterId property from Segment2');
  await dialog.getByRole('button', { name: 'Keep P-001 on Segment1' }).click();
  await expect(page.getByText('P-001 stays on Segment1')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('tr[data-rc-row="Segment2"]')).toBeVisible();
  await saveScreenshot(page, testInfo, 'reconcile-duplicate-settled');
});

test('"check my model" lists what the conventions fixture breaks, by severity, naming each object', async ({
  page,
  request,
}, testInfo) => {
  await designWithModel(request, 'CV-101', 'Conventions', bytesOf(fixtures.conventions));
  await page.goto(reconcile('CV-101'));
  const check = page.locator('#rc-check');
  await expect(check.getByRole('heading', { name: 'Check my model' })).toBeVisible();
  await expect(check.getByText('Blocking', { exact: true })).toBeVisible();
  await expect(check.getByText('Warning', { exact: true })).toBeVisible();
  await expect(check).toContainText('LooseTwins holds 2 separate solids.');
  await expect(check).toContainText('P-003 is on ShelfPad, a feature inside the body Shelf.');
  await expect(check).toContainText('Drawer sits in Cabinet, which is moved.');
  await expect(check).toContainText(
    'Parameter foot_height (B7) has no comment in column C. Write what it sets.',
  );
  await saveScreenshot(page, testInfo, 'reconcile-check-my-model');

  // At a phone's width nothing on the page scrolls sideways; wide tables scroll inside themselves.
  await page.setViewportSize(phoneViewport);
  await page.reload();
  await expect(check.getByRole('heading', { name: 'Check my model' })).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await saveScreenshot(page, testInfo, 'reconcile-phone');
});
