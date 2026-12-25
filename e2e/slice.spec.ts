// The whole usable slice (roadmap V1.11; V1 section 1), through the screens only, as the owner
// would use it: from an empty library, a design created with the pinwheel lamp's file, imported,
// its six solids given IDs in the owner's order on the reconcile screen, a part picked in the 3D
// view and its record made, the cut list completed from the links its rows offer, and the cut
// list printed to an A4 landscape PDF. A second, shorter case takes the hex pendant, whose model
// already carries IDs, through adoption to its row of five ring segments. Real FreeCAD runs
// behind the server, in the run's temporary library. This file runs first (its own project in
// playwright.config.ts), so the library is empty when it starts.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { fixtures } from './screens-support.ts';
import { type ProbeWindow, waitForViewer } from './support.ts';

test.describe.configure({ mode: 'serial' });

/** Where the step-by-step screenshots and the PDF go: `CRAFTER_SCREENSHOT_DIR`, else the test's output. */
const outputFile = (testInfo: TestInfo, name: string) => {
  const dir = process.env['CRAFTER_SCREENSHOT_DIR'];
  return dir === undefined || dir === '' ? testInfo.outputPath(name) : path.join(dir, name);
};
const shot = async (page: Page, testInfo: TestInfo, name: string, fullPage = true) => {
  await page.screenshot({ path: outputFile(testInfo, `slice-${name}.png`), fullPage });
};

/** Everything the page asked for and everything it logged as an error, for the checks at the end. */
function watch(page: Page) {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('websocket', (socket) => requests.push(socket.url()));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  // A console line about a failed load names no address; this does.
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  return {
    requests,
    errors,
    offMachine: () =>
      requests
        .filter((url) => !['data:', 'blob:'].includes(new URL(url).protocol))
        .filter((url) => new URL(url).hostname !== '127.0.0.1'),
  };
}

/**
 * Back, then forward, then a reload, and the page is where it was: `expectHere` is what says so.
 * Back goes to the page before, which must show itself (`expectBefore`).
 */
async function backForwardReload(
  page: Page,
  expectHere: () => Promise<void>,
  expectBefore: () => Promise<void>,
): Promise<void> {
  const here = page.url();
  await page.goBack();
  await expectBefore();
  await page.goForward();
  await expect(page).toHaveURL(here);
  await expectHere();
  await page.reload();
  await expect(page).toHaveURL(here);
  await expectHere();
}

const designBar = (page: Page) => page.getByRole('banner');
const destination = (page: Page, name: 'Model' | 'Reconcile' | 'Cut list') =>
  designBar(page).getByRole('link', { name: name === 'Reconcile' ? /^Reconcile/ : name });
const panel = (page: Page) => page.getByRole('complementary');
/** Every button in the part list but the show and hide controls of its rows and layer heads. */
const notAToggle = /^(?!(Hide|Show) )/;
const listButton = (page: Page, name: string) =>
  page.getByRole('region', { name: /^Parts, / }).getByRole('button', { name, exact: true });
const partNames = (page: Page) =>
  page.evaluate(() => (window as unknown as ProbeWindow).crafterViewerProbe.partNames());
const visiblePointOf = (page: Page, id: string) =>
  page.evaluate((partId) => (window as unknown as ProbeWindow).crafterViewerProbe.visiblePointOf(partId), id);
const colourOf = (page: Page, id: string) =>
  page.evaluate(
    (partId) => (window as unknown as ProbeWindow).crafterViewerProbe.materialColourOf(partId),
    id,
  );
const selectedPaint = (page: Page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--part-selected').trim().toLowerCase(),
  );
const rowOf = (page: Page, objectName: string) => page.locator(`tr[data-rc-row="${objectName}"]`);
const willGet = (page: Page, objectName: string) => rowOf(page, objectName).locator('td').nth(3);
/** The model view's list as it groups the parts: each layer's name with the codes under it, in order. */
const listGroups = (page: Page) =>
  page.getByRole('region', { name: /^Parts, / }).evaluate((list) =>
    [...list.querySelectorAll('.cr-table-group')].map((head) => {
      const table = head.nextElementSibling;
      const codes = [...(table?.querySelectorAll('tbody td.cr-t-code') ?? [])].map((td) => td.textContent);
      return `${head.querySelector('.cr-layer')?.textContent ?? ''}: ${codes.join(' ')}`;
    }),
  );
const cutListRow = (page: Page, codes: RegExp) =>
  page.locator('.rc-anchor tbody tr').filter({ has: page.locator('td.cr-t-code', { hasText: codes }) });

test('the pinwheel lamp, from an empty library to a printed cut list, through the screens', async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  const seen = watch(page);

  // 1. The designs list, empty; a design created with the model file chosen in the file field.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'No designs yet' })).toBeVisible();
  await shot(page, testInfo, '01-designs-empty');
  await page.getByRole('button', { name: 'Create design' }).click();
  await expect(page).toHaveURL('/designs/new');
  await page.getByLabel('Code').fill('PW-001');
  await page.getByLabel('Name').fill('Pinwheel floor lamp');
  await page.getByLabel('Intended use (optional)').fill('Floor lamp for a living room');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose FreeCAD file…' }).click();
  await (await chooser).setFiles(fixtures.pinwheel);
  await expect(page.getByText('pinwheel_lamp_test.FCStd', { exact: true })).toBeVisible();
  await shot(page, testInfo, '02-new-design');
  await page.getByRole('button', { name: 'Create design' }).click();

  // Created, copied and imported: six solids, none with an ID, drawn as dashed outlines.
  await expect(page).toHaveURL('/designs/PW-001', { timeout: 60_000 });
  await expect(page.getByText('PW-001 created and its model imported')).toBeVisible({ timeout: 60_000 });
  await expect(designBar(page).getByText('Imported', { exact: true })).toBeVisible();
  await expect(destination(page, 'Reconcile')).toContainText('6');
  await expect(page.getByText(/6 solids have no ID/)).toBeVisible();
  await waitForViewer(page).catch(() => undefined);
  await shot(page, testInfo, '03-model-imported');
  await backForwardReload(
    page,
    () => expect(page.getByText(/6 solids have no ID/)).toBeVisible(),
    () => expect(page).toHaveURL('/designs/new'),
  );

  // 2. Reconcile: the six solids with no ID, reordered, confirmed; the write dialog read and confirmed.
  await destination(page, 'Reconcile').click();
  await expect(page).toHaveURL('/designs/PW-001/reconcile');
  await expect(page.getByRole('heading', { name: 'Solids with no ID' })).toBeVisible();
  await expect(page.locator('tr[data-rc-row]')).toHaveCount(6);
  await shot(page, testInfo, '04-reconcile-six-solids');
  await backForwardReload(
    page,
    () => expect(page.locator('tr[data-rc-row]')).toHaveCount(6),
    () => expect(page.getByText(/6 solids have no ID/)).toBeVisible(),
  );

  // The owner's order: the stone base first, the four planks, the globe last.
  const startOrder = await page
    .locator('tr[data-rc-row]')
    .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-rc-row') ?? ''));
  expect([...startOrder].sort()).toEqual(['Globe', 'Plank1', 'Plank2', 'Plank3', 'Plank4', 'StoneBase']);
  const order = ['StoneBase', 'Plank1', 'Plank2', 'Plank3', 'Plank4', 'Globe'];
  for (const [target, name] of order.entries()) {
    for (;;) {
      const now = await page
        .locator('tr[data-rc-row]')
        .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-rc-row') ?? ''));
      const at = now.indexOf(name);
      if (at === target) break;
      await rowOf(page, name)
        .getByRole('button', { name: at > target ? 'Move up' : 'Move down' })
        .click();
    }
  }
  for (const [i, name] of order.entries()) await expect(willGet(page, name)).toHaveText(`P-00${i + 1}`);
  // Each new part's layer (FR-31, FR-37): every row starts on Wood; the base and the globe are not wood.
  for (const name of order) await expect(page.getByLabel(`Layer of ${name}`)).toHaveValue('wood');
  await page.getByLabel('Layer of StoneBase').selectOption({ label: 'Stone and metal' });
  await page.getByLabel('Layer of Globe').selectOption({ label: 'Electrical' });
  await shot(page, testInfo, '05-reconcile-reordered');

  await page.getByRole('button', { name: 'Add 6 as new parts…' }).click();
  const write = page.getByRole('dialog', { name: 'Write 6 IDs into the model file' });
  await expect(write).toBeVisible();
  await expect(write.getByText('Close model.FCStd in FreeCAD first')).toBeVisible();
  await expect(write.locator('tbody tr').first()).toContainText('StoneBase');
  await expect(write.locator('tbody tr').first()).toContainText('Stone and metal');
  await expect(write.locator('tbody tr').nth(1)).toContainText('Wood');
  await expect(write.locator('tbody tr').last()).toContainText('Globe');
  await expect(write.locator('tbody tr').last()).toContainText('Electrical');
  await shot(page, testInfo, '06-reconcile-write-dialog', false);
  await write.getByRole('button', { name: 'Write 6 IDs' }).click();
  await expect(page.getByText('P-001 to P-006 are written into model.FCStd')).toBeVisible({
    timeout: 60_000,
  });
  await expect(
    page.getByText('close it there without saving and open it again', { exact: false }),
  ).toBeVisible();
  // Six parts in the plan, nothing left to settle: the destination's count is gone.
  await expect(page.getByText('The model and the plan agree. Nothing to do.')).toBeVisible();
  await expect(destination(page, 'Reconcile')).not.toContainText(/\d/);
  await page.getByRole('button', { name: 'Unchanged parts' }).click();
  await expect(page.locator('#rc-unchanged tbody tr')).toHaveCount(6);
  const unchanged = await page
    .locator('#rc-unchanged tbody tr')
    .evaluateAll((rows) => rows.map((r) => r.textContent));
  for (const [i, name] of order.entries())
    expect(unchanged.find((text) => text.includes(`P-00${i + 1}`))).toContain(name);
  await shot(page, testInfo, '07-reconcile-written');
  await page.reload();
  await expect(page.getByText('The model and the plan agree. Nothing to do.')).toBeVisible();

  // 3. Model: six parts in the list and the scene; a plank picked with a real click.
  await destination(page, 'Model').click();
  await expect(page).toHaveURL('/designs/PW-001');
  await waitForViewer(page);
  await expect(
    page.getByRole('region', { name: 'Parts, 6' }).getByRole('button', { name: notAToggle }),
  ).toHaveCount(6);
  expect(await partNames(page)).toEqual(['P-001', 'P-002', 'P-003', 'P-004', 'P-005', 'P-006']);
  // The list groups them by the layers chosen on the reconcile screen.
  expect(await listGroups(page)).toEqual([
    'Stone and metal: P-001',
    'Wood: P-002 P-003 P-004 P-005',
    'Electrical: P-006',
  ]);
  await shot(page, testInfo, '08-model-six-parts');
  const point = await visiblePointOf(page, 'P-002');
  expect(point).not.toBeNull();
  if (point === null) return;
  await page.mouse.click(point.x, point.y);
  await expect(page).toHaveURL('/designs/PW-001?part=P-002');
  await expect.poll(() => colourOf(page, 'P-002')).toBe(await selectedPaint(page));
  await expect(panel(page).getByRole('heading', { name: /Plank 1|Oak plank 1/ })).toBeVisible();
  await shot(page, testInfo, '09-model-plank-selected');
  // A reload keeps the selection (it is in the address), and the panel's preview draws the part
  // once the drawing has been read, though the panel opened before it.
  await page.reload();
  await waitForViewer(page);
  await expect(panel(page).getByRole('heading', { name: /Plank 1|Oak plank 1/ })).toBeVisible();
  await expect(panel(page).getByRole('figure', { name: 'Oak plank 1 on its own' })).toBeVisible();
  await expect(panel(page).getByText('No solid to draw')).toHaveCount(0);

  // Its record: material, kind, grain.
  await panel(page).getByRole('button', { name: 'Edit record' }).click();
  await panel(page)
    .getByRole('button', { name: /^Material/ })
    .click();
  await page
    .getByRole('dialog', { name: 'Choose a material' })
    .getByLabel(/Oak, European/)
    .click();
  await expect(panel(page).getByRole('button', { name: /^Material Oak, European/ })).toBeVisible();
  await panel(page).getByRole('radio', { name: /^Made/ }).click();
  // The longest side is Crafter's choice until the owner makes one: across, then along the length.
  await panel(page)
    .getByRole('radio', { name: /^140 mm/ })
    .click();
  await expect(panel(page).getByText('Cut list: 22 × 1400 × 140 mm')).toBeVisible();
  await panel(page)
    .getByRole('radio', { name: /^1400 mm/ })
    .click();
  await expect(panel(page).getByText('Cut list: 22 × 140 × 1400 mm')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Clear the choice' })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Done' }).click();
  await shot(page, testInfo, '10-model-plank-record');

  // The four planks share a shape: shown together, confirmed as one group.
  await panel(page).getByRole('button', { name: 'Review the group…' }).click();
  await expect(panel(page).getByText('A mirror image has the same shape')).toBeVisible();
  await shot(page, testInfo, '11-model-group-proposed');
  await panel(page).getByRole('button', { name: 'Confirm group of 4' }).click();
  await expect(
    panel(page).getByText('4 parts, counted as one row with quantity 4 in the cut list.'),
  ).toBeVisible();
  await shot(page, testInfo, '12-model-group-confirmed');

  // The panel sets a layer, at once: the leader takes its group with it, its row stays selected
  // and the panel open; then back to wood.
  await panel(page).getByRole('button', { name: 'Edit record' }).click();
  const layerSelect = panel(page).getByRole('combobox', { name: 'Layer', exact: true });
  await expect(layerSelect).toHaveValue('wood');
  await expect(panel(page).getByText('Its 3 identical parts move with it.', { exact: false })).toBeVisible();
  await layerSelect.focus();
  await layerSelect.selectOption({ label: 'Shared base' });
  await expect
    .poll(() => listGroups(page))
    .toEqual(['Stone and metal: P-001', 'Shared base: P-002 P-003 P-004 P-005', 'Electrical: P-006']);
  await expect(listButton(page, 'Oak plank 1').or(listButton(page, 'Plank 1'))).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page).toHaveURL('/designs/PW-001?part=P-002');
  await expect(layerSelect).toHaveValue('base');
  await expect(layerSelect).toBeFocused();
  await shot(page, testInfo, '12b-model-layer-changed');
  await page.reload();
  await expect(panel(page)).toBeVisible();
  expect(await listGroups(page)).toEqual([
    'Stone and metal: P-001',
    'Shared base: P-002 P-003 P-004 P-005',
    'Electrical: P-006',
  ]);
  await panel(page).getByRole('button', { name: 'Edit record' }).click();
  await panel(page).getByRole('combobox', { name: 'Layer', exact: true }).selectOption({ label: 'Wood' });
  await expect
    .poll(() => listGroups(page))
    .toEqual(['Stone and metal: P-001', 'Wood: P-002 P-003 P-004 P-005', 'Electrical: P-006']);
  await panel(page).getByRole('button', { name: 'Done' }).click();
  await expect(panel(page).locator('.cr-layer', { hasText: 'Wood' })).toBeVisible();

  // 4. The cut list, reached from the panel with the same part selected (FR-55).
  await panel(page).getByRole('button', { name: 'Show in cut list' }).click();
  await expect(page).toHaveURL('/designs/PW-001/cut-list?part=P-002');
  const planks = cutListRow(page, /^P-002 to P-005$/);
  await expect(planks.locator('td').first()).toHaveText('4');
  await expect(planks).toHaveClass(/cr-row-selected/);
  // What is incomplete says so: the stone base and the globe have no material, the moisture content is not set.
  const base = cutListRow(page, /^P-001$/);
  const globe = cutListRow(page, /^P-006$/);
  await expect(base.getByRole('link', { name: 'Choose its material' })).toBeVisible();
  await expect(globe.getByRole('link', { name: 'Choose its material' })).toBeVisible();
  await expect(page.getByText('2 rows are incomplete')).toBeVisible();
  await expect(page.locator('.rc-fact', { hasText: 'Target moisture content' })).toContainText('Not set');
  await shot(page, testInfo, '13-cut-list-incomplete');
  await backForwardReload(
    page,
    () => expect(cutListRow(page, /^P-002 to P-005$/)).toHaveClass(/cr-row-selected/),
    () =>
      expect(panel(page).getByText('Identical to P-002').or(panel(page).getByText('Leads'))).toBeVisible(),
  );

  // The stone base: its row's link opens its record in the model view; a material is added for it.
  await base.getByRole('link', { name: 'Choose its material' }).click();
  await expect(page).toHaveURL('/designs/PW-001?part=P-001');
  await expect(panel(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Edit record' }).click();
  await panel(page)
    .getByRole('button', { name: /^Material/ })
    .click();
  await page
    .getByRole('dialog', { name: 'Choose a material' })
    .getByRole('button', { name: 'Add a material…' })
    .click();
  const add = page.getByRole('dialog', { name: 'Add a material?' });
  await add.getByLabel('Name').fill('Limestone');
  await add.getByLabel('Density in kg/m³ (optional)').fill('2600');
  await shot(page, testInfo, '14-model-add-material', false);
  await add.getByRole('button', { name: 'Add material' }).click();
  await expect(add).toBeHidden();
  await expect(panel(page).getByRole('button', { name: /^Material Limestone/ })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Done' }).click();
  await shot(page, testInfo, '15-model-base-record');

  // Back to the cut list by the browser's back button: the base's row is complete now.
  await page.goBack();
  await expect(page).toHaveURL(/\/designs\/PW-001\/cut-list/);
  await expect(cutListRow(page, /^P-001$/).getByRole('link', { name: 'Choose its material' })).toHaveCount(0);
  await expect(page.getByText('1 row is incomplete')).toBeVisible();

  // The globe is bought, not cut: its row's link, then its kind.
  await cutListRow(page, /^P-006$/)
    .getByRole('link', { name: 'Choose its material' })
    .click();
  await expect(page).toHaveURL('/designs/PW-001?part=P-006');
  await panel(page).getByRole('button', { name: 'Edit record' }).click();
  await panel(page)
    .getByRole('radio', { name: /^Bought/ })
    .click();
  await expect(panel(page).getByText('A bought part is not cut.', { exact: false })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Done' }).click();
  await shot(page, testInfo, '16-model-globe-bought');

  // The cut list by its destination: the selection travels with it.
  await destination(page, 'Cut list').click();
  await expect(page).toHaveURL('/designs/PW-001/cut-list?part=P-006');
  await expect(page.getByText('Every row has what it needs')).toBeVisible();
  const notOnList = page.locator('#cl-not-on-list');
  await expect(notOnList).toContainText('The 5 parts on the list and this one make the 6 in the model.');

  // The design's target moisture content, from the cut list.
  await page.getByRole('button', { name: 'Set it for the design…' }).click();
  const moisture = page.getByRole('dialog', { name: 'Set the target moisture content' });
  await moisture.getByLabel('Target moisture content of the wood').fill('9');
  await shot(page, testInfo, '17-cut-list-moisture', false);
  await moisture.getByRole('button', { name: 'Save moisture content' }).click();
  await expect(moisture).toBeHidden();
  await expect(page.locator('.rc-fact', { hasText: 'Target moisture content' })).toContainText('9 %');
  await expect(page.getByText('An incomplete list can be printed')).toHaveCount(0);
  await shot(page, testInfo, '18-cut-list-complete');
  await page.reload();
  await expect(page.locator('.rc-fact', { hasText: 'Target moisture content' })).toContainText('9 %');

  // 5. Print: the author asked for once, then the sheets.
  await page.getByRole('button', { name: 'Print cut list' }).click();
  const author = page.getByRole('dialog', { name: 'Who is the author of these sheets?' });
  await expect(author).toBeVisible();
  await author.getByLabel('Author').fill('Workshop test');
  await shot(page, testInfo, '19-cut-list-author', false);
  await author.getByRole('button', { name: 'Save and print' }).click();
  await expect(page).toHaveURL('/designs/PW-001/cut-list/print');
  const sheets = page.locator('.clp-sheets .cr-sheet');
  await expect(sheets.first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0);
  const sheetCount = await sheets.count();
  expect(sheetCount).toBeGreaterThanOrEqual(1);
  for (const [i, sheet] of (await sheets.all()).entries()) {
    const label = `${i + 1} of ${sheetCount}`;
    await expect(sheet.locator('.cr-sheet-head')).toContainText(`sheet ${label}`);
    const block = sheet.getByRole('group', { name: 'Title block' });
    for (const field of [
      'Pinwheel floor lamp',
      'PW-001',
      'R01',
      label,
      'Cut list',
      'Draft',
      'Workshop test',
      'mm',
      'Not stated yet',
    ])
      await expect(block).toContainText(field);
    await expect(block).toContainText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    await expect(block).not.toContainText('Incomplete');
    await expect(sheet.locator('.cr-draftmark')).toContainText('Draft');
    await expect(sheet.locator('.cr-legend')).toContainText(
      /Sizes from model\.FCStd as imported on \d{4}-\d{2}-\d{2} \d{2}:\d{2}/,
    );
    expect(await sheet.locator('.cr-sheet-body').evaluate((b) => b.scrollHeight <= b.clientHeight)).toBe(
      true,
    );
  }
  // The totals add up to the six parts: 5 on the sheets, 1 not on the list.
  const quantities = await page
    .locator('.clp-sheets .cr-ptable tbody tr td.cr-num')
    .evaluateAll((cells) => cells.map((c) => Number(c.textContent)));
  expect(quantities.reduce((sum, n) => sum + n, 0)).toBe(5);
  await expect(sheets.last().locator('.clp-closing')).toContainText('make the 6 in the model.');
  await shot(page, testInfo, '20-print-sheets');
  await page.reload();
  await expect(sheets.first()).toBeVisible();

  const pdfPath = outputFile(testInfo, 'slice-cut-list.pdf');
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: pdfPath, format: 'A4', landscape: true, preferCSSPageSize: true });
  await page.emulateMedia({ media: 'screen' });
  const pdf = readFileSync(pdfPath, 'latin1');
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(sheetCount);

  // Back from the sheets is the cut list, with its selection.
  await page.goBack();
  await expect(page).toHaveURL('/designs/PW-001/cut-list?part=P-006');
  await expect(page.getByText('Every row has what it needs')).toBeVisible();

  // The list of designs: the design with its model state, its import time and its parts.
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Designs' }).click();
  await expect(page).toHaveURL('/designs');
  const row = page.getByRole('row', { name: /PW-001/ });
  await expect(row.getByText('Imported', { exact: true })).toBeVisible();
  await expect(row).toContainText(/\d{1,2} \w+ \d{4}, \d{2}:\d{2}/);
  await expect(row.locator('td.cr-t-dimension, td').filter({ hasText: /^6$/ })).toHaveCount(1);
  await shot(page, testInfo, '21-designs-list');

  // 6. Throughout: nothing left this machine, nothing went wrong in the page.
  expect(seen.requests.length).toBeGreaterThan(0);
  expect(seen.offMachine()).toEqual([]);
  expect(seen.errors).toEqual([]);
});

test('the hex pendant: IDs already in the model adopted on the reconcile screen, five segments on one row', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const seen = watch(page);

  await page.goto('/designs/new');
  await page.getByLabel('Code').fill('HX-001');
  await page.getByLabel('Name').fill('Hex pendant');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose FreeCAD file…' }).click();
  await (await chooser).setFiles(fixtures.hex);
  await page.getByRole('button', { name: 'Create design' }).click();
  await expect(page).toHaveURL('/designs/HX-001', { timeout: 60_000 });
  await expect(destination(page, 'Reconcile')).toContainText('28');

  await destination(page, 'Reconcile').click();
  await expect(page.getByRole('heading', { name: 'IDs the plan does not know' })).toBeVisible();
  await shot(page, testInfo, '30-hex-to-adopt');
  await page.getByRole('button', { name: 'Adopt 28 parts' }).click();
  await expect(page.getByText('28 parts adopted into the plan')).toBeVisible();
  await expect(destination(page, 'Reconcile')).not.toContainText(/\d/);
  await shot(page, testInfo, '31-hex-adopted');

  // The group of five ring segments, confirmed from the panel.
  await destination(page, 'Model').click();
  await waitForViewer(page);
  await expect(
    page.getByRole('region', { name: 'Parts, 28' }).getByRole('button', { name: notAToggle }),
  ).toHaveCount(28);
  await listButton(page, 'Ring segment 2').click();
  await panel(page).getByRole('button', { name: 'Review the group…' }).click();
  await panel(page).getByRole('button', { name: 'Confirm group of 5' }).click();
  await expect(
    panel(page).getByText('5 parts, counted as one row with quantity 5 in the cut list.'),
  ).toBeVisible();
  await shot(page, testInfo, '32-hex-group-confirmed');

  await destination(page, 'Cut list').click();
  await expect(page).toHaveURL('/designs/HX-001/cut-list?part=P-002');
  const five = cutListRow(page, /^P-002 to P-006$/);
  await expect(five.locator('td').first()).toHaveText('5');
  await expect(five).toContainText('45 × 60 × 473.4 mm');
  await expect(five).toHaveClass(/cr-row-selected/);
  const sixth = cutListRow(page, /^P-001$/);
  await expect(sixth).toContainText('Same blank as P-002 to P-006, other shape.');
  await shot(page, testInfo, '33-hex-cut-list');

  // "Show in model" selects the same part there.
  await five.getByRole('link', { name: 'Show in model' }).click();
  await expect(page).toHaveURL('/designs/HX-001?part=P-002');
  await expect(listButton(page, 'Ring segment 2')).toHaveAttribute('aria-pressed', 'true');
  // The row's other four are shown with it, in the paint for the same shape.
  await waitForViewer(page);
  const matchPaint = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--part-match').trim().toLowerCase(),
  );
  await expect.poll(() => colourOf(page, 'P-004')).toBe(matchPaint);
  expect(await colourOf(page, 'P-002')).toBe(await selectedPaint(page));
  await shot(page, testInfo, '34-hex-shown-in-model');

  expect(seen.offMachine()).toEqual([]);
  expect(seen.errors).toEqual([]);
});
