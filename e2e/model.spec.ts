// The model view (roadmap V1.8, V1.9; FR-54, FR-55, FR-56, FR-60), on the hex pendant imported by
// real FreeCAD into the run's temporary library: a design created and its model attached through
// the real file field and imported; the parts adopted (by the server's `adoptParts` command:
// adopting through the reconcile screen is `reconcile.spec.ts`'s and `slice.spec.ts`'s); then the list and the viewer sharing one
// selection, the panel's record edited and kept across a reload, a refused rough size, the LED
// strip's length from `led_len`, the identical group of five confirmed and split, and parts and
// layers hidden from the drawing and shown again (FR-38, FR-43), by mouse and by keyboard.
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
/** Every button in the list but the show and hide controls of rows and layer heads. */
const notAToggle = /^(?!(Hide|Show) )/;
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
  // The part rows' own buttons: each row and layer head also has a show or hide control.
  const rows = page.getByRole('region', { name: 'Parts, 28' }).getByRole('button', { name: notAToggle });
  await expect(rows).toHaveCount(28);
  expect(await partNames(page)).toEqual(partIds);
  const paint = await tokens(page);
  expect(await colourOf(page, 'P-001')).toBe(paint.rest);
  await expect(page.getByRole('link', { name: 'Reconcile' })).not.toContainText(/\d/);
  await saveScreenshot(page, testInfo, 'C-model-nothing-selected');

  // A row's show or hide button adds no height of its own, and sits level with the part's name:
  // the row is no taller than its name with the cell's padding, or the button where that is
  // taller, and their centres are within a pixel or two.
  const geometry = await page.getByRole('row', { name: /^P-001 / }).evaluate((row) => {
    const box = (el: Element | null) => el?.getBoundingClientRect() ?? null;
    const name = box(row.querySelector('.cr-rowbtn'));
    const button = box(row.querySelector('.cr-iconbtn'));
    const css = getComputedStyle(document.documentElement);
    const control = parseFloat(css.getPropertyValue('--control-md'));
    const padding = parseFloat(css.getPropertyValue('--space-2'));
    const border = parseFloat(css.getPropertyValue('--border-thin'));
    return {
      rowHeight: row.getBoundingClientRect().height,
      withoutButton: Math.max(control, (name?.height ?? 0) + 2 * padding) + border,
      control,
      buttonHeight: button?.height ?? 0,
      offset:
        name === null || button === null ? 99 : button.top + button.height / 2 - (name.top + name.height / 2),
    };
  });
  expect(geometry.buttonHeight).toBe(geometry.control);
  expect(geometry.rowHeight).toBeLessThanOrEqual(geometry.withoutButton + 0.5);
  expect(Math.abs(geometry.offset)).toBeLessThanOrEqual(2);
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
  await panel(page)
    .getByRole('combobox', { name: /^Parameter/ })
    .selectOption({ label: 'led_len · 2068.1 mm' });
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

const electricalIds = [...partIds.slice(7, 21), 'P-028'];
const woodIds = partIds.slice(0, 7);
const toggle = (page: Page, name: string) =>
  page.getByRole('region', { name: /^Parts, / }).getByRole('button', { name, exact: true });
const groupHead = (page: Page, layer: string) =>
  page.locator('.cr-table-group').filter({ has: page.locator('.cr-layer', { hasText: layer }) });
const viewerFoot = (page: Page) =>
  page.getByRole('region', { name: 'Model', exact: true }).locator('.cr-viewer-foot');
const drawn = async (page: Page) => partNames(page);
const focusedLabel = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return element?.getAttribute('aria-label') ?? element?.textContent ?? '';
  });
/** The focused element shows the focus ring (bundle.css: `box-shadow: var(--focus-ring)`). */
const focusRingShown = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return (
      element !== null && element.matches(':focus-visible') && getComputedStyle(element).boxShadow !== 'none'
    );
  });

test('a part and a layer are hidden and shown again from the list, and the viewer says what is hidden', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  const commands: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') commands.push(request.url());
  });
  await page.goto(`/designs/${designCode}`);
  await waitForViewer(page);
  const paint = await tokens(page);
  await expect(viewerFoot(page).getByText(/hidden/)).toHaveCount(0);

  // One ring segment, from its row: gone from the scene, and a real click where it was does not pick it.
  const where = await visiblePointOf(page, 'P-002');
  expect(where).not.toBeNull();
  if (where === null) return;
  await toggle(page, 'Hide P-002 Ring segment 2').click();
  await expect.poll(() => drawn(page)).toEqual(partIds.filter((id) => id !== 'P-002'));
  await expect(toggle(page, 'Show P-002 Ring segment 2')).toBeFocused();
  const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'P-002', exact: true }) });
  await expect(row.getByText('Hidden', { exact: true })).toBeVisible();
  await expect(row).toHaveClass(/cr-muted/);
  await expect(viewerFoot(page).getByText('1 part is hidden, from the wood layer.')).toBeVisible();
  await expect(groupHead(page, 'Wood').getByText('1 of 7 hidden')).toBeVisible();
  await page.mouse.click(where.x, where.y);
  await expect(listButton(page, 'Ring segment 2')).toHaveAttribute('aria-pressed', 'false');
  // Whatever was behind it may be picked instead; never the hidden part.
  const clear = page.getByRole('button', { name: 'Clear selection' });
  if ((await clear.count()) > 0) await clear.click();
  await expect(panel(page)).toHaveCount(0);
  await saveScreenshot(page, testInfo, 'K1-one-part-hidden');

  // The whole electrical layer, from its head: every electrical part gone, counted in the head and the foot.
  await groupHead(page, 'Electrical')
    .getByRole('button', { name: 'Hide the 15 parts of the electrical layer' })
    .click();
  await expect
    .poll(() => drawn(page))
    .toEqual(partIds.filter((id) => id !== 'P-002' && !electricalIds.includes(id)));
  await expect(groupHead(page, 'Electrical').getByText('15 of 15 hidden')).toBeVisible();
  await expect(
    groupHead(page, 'Electrical').getByRole('button', { name: 'Show the 15 parts of the electrical layer' }),
  ).toBeFocused();
  await expect(
    viewerFoot(page).getByText('16 parts are hidden, from the wood and electrical layers.'),
  ).toBeVisible();
  await saveScreenshot(page, testInfo, 'K2-layer-hidden');

  // One of them shown again: the head reports the mix, and its control would show them all.
  await toggle(page, 'Show P-020 LED strip').click();
  await expect.poll(() => drawn(page)).toContain('P-020');
  await expect(groupHead(page, 'Electrical').getByText('14 of 15 hidden')).toBeVisible();
  await expect(
    groupHead(page, 'Electrical').getByRole('button', { name: 'Show all 15 parts of the electrical layer' }),
  ).toBeVisible();
  await saveScreenshot(page, testInfo, 'K3-layer-mixed');

  // A hidden part selected from the list is shown, and selected.
  await listButton(page, 'LED profile 1').click();
  await expect(listButton(page, 'LED profile 1')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => drawn(page)).toContain('P-008');
  await expect.poll(() => colourOf(page, 'P-008')).toBe(paint.selected);
  await expect(panel(page).getByRole('heading', { name: 'LED profile 1' })).toBeVisible();
  await expect(toggle(page, 'Hide P-008 LED profile 1')).toBeVisible();
  await expect(groupHead(page, 'Electrical').getByText('13 of 15 hidden')).toBeVisible();
  // Among the parts shown, the others are dimmed as ever.
  expect(await colourOf(page, 'P-001')).toBe(paint.dim);

  // Hiding the selected part ends the selection and closes the panel; focus stays in its row.
  await toggle(page, 'Hide P-008 LED profile 1').click();
  await expect(panel(page)).toHaveCount(0);
  await expect(listButton(page, 'LED profile 1')).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle(page, 'Show P-008 LED profile 1')).toBeFocused();
  await expect(page).toHaveURL(`/designs/${designCode}`);
  expect(await drawn(page)).not.toContain('P-008');
  expect(await colourOf(page, 'P-001')).toBe(paint.rest);

  // Another tab and back: the same parts are hidden.
  const before = await drawn(page);
  expect(before).toHaveLength(13);
  await page.getByRole('banner').getByRole('link', { name: 'Cut list' }).click();
  await expect(page).toHaveURL(`/designs/${designCode}/cut-list`);
  await page.getByRole('banner').getByRole('link', { name: 'Model' }).click();
  await expect(page).toHaveURL(`/designs/${designCode}`);
  await waitForViewer(page);
  expect(await drawn(page)).toEqual(before);
  await expect(
    viewerFoot(page).getByText('15 parts are hidden, from the wood and electrical layers.'),
  ).toBeVisible();

  // Everything hidden: a mixed head shows its layer first, a second press hides it.
  for (const [layer, count] of [
    ['Wood', 7],
    ['Electrical', 15],
  ] as const) {
    const control = groupHead(page, layer).getByRole('button');
    await expect(control).toHaveAccessibleName(`Show all ${count} parts of the ${layer.toLowerCase()} layer`);
    await control.click();
    await expect(control).toHaveAccessibleName(`Hide the ${count} parts of the ${layer.toLowerCase()} layer`);
    await control.click();
  }
  await groupHead(page, 'Shared base')
    .getByRole('button', { name: 'Hide the 6 parts of the shared base layer' })
    .click();
  await expect.poll(() => drawn(page)).toEqual([]);
  await expect(
    viewerFoot(page).getByText('All 28 parts are hidden, from the wood, electrical and shared base layers.'),
  ).toBeVisible();
  // "Fit model" with nothing shown frames the whole model, and nothing breaks.
  await page.getByRole('button', { name: 'Fit model' }).click();
  await saveScreenshot(page, testInfo, 'K4-everything-hidden');
  await page.setViewportSize(phoneViewport);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth),
  ).toBe(false);
  await saveScreenshot(page, testInfo, 'K4-everything-hidden-phone');
  await page.setViewportSize({ width: 1280, height: 800 });

  // "Show all parts" brings everything back in one action; focus moves to "Fit model" beside it.
  await viewerFoot(page).getByRole('button', { name: 'Show all parts' }).click();
  await expect.poll(() => drawn(page)).toEqual(partIds);
  await expect(viewerFoot(page).getByText(/hidden/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Fit model' })).toBeFocused();
  await expect(page.getByText(/ of \d+ hidden$/)).toHaveCount(0);

  // Hiding is a way of looking: no command was sent, and nothing was logged as an error.
  expect(commands).toEqual([]);
  expect(errors).toEqual([]);
});

test('showing and hiding work by keyboard alone, and focus stays where it was', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(`/designs/${designCode}`);
  await waitForViewer(page);

  // Tab from the finder: the list's region, then the wood layer's head, then each row's name and control.
  await page.getByLabel('Find a part').focus();
  const tabs: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press('Tab');
    tabs.push(await focusedLabel(page));
  }
  expect(tabs.slice(1)).toEqual([
    'Hide the 7 parts of the wood layer',
    'Ring segment 1',
    'Hide P-001 Ring segment 1',
    'Ring segment 2',
    'Hide P-002 Ring segment 2',
  ]);
  expect(await focusRingShown(page)).toBe(true);

  // Space hides, Enter shows; the focus stays on the control just used.
  await page.keyboard.press('Space');
  await expect.poll(() => drawn(page)).not.toContain('P-002');
  expect(await focusedLabel(page)).toBe('Show P-002 Ring segment 2');
  expect(await focusRingShown(page)).toBe(true);
  await page.keyboard.press('Enter');
  await expect.poll(() => drawn(page)).toContain('P-002');
  expect(await focusedLabel(page)).toBe('Hide P-002 Ring segment 2');
  await page.keyboard.press('Space');
  await expect.poll(() => drawn(page)).not.toContain('P-002');

  // Back to its name: Enter selects the hidden part, which is shown.
  await page.keyboard.press('Shift+Tab');
  expect(await focusedLabel(page)).toBe('Ring segment 2');
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('heading', { name: 'Ring segment 2' })).toBeVisible();
  await expect.poll(() => drawn(page)).toContain('P-002');
  expect(await focusedLabel(page)).toBe('Ring segment 2');

  // Its control hides it again: the selection ends, the panel closes, focus stays in the row.
  await page.keyboard.press('Tab');
  expect(await focusedLabel(page)).toBe('Hide P-002 Ring segment 2');
  await page.keyboard.press('Enter');
  await expect(panel(page)).toHaveCount(0);
  expect(await focusedLabel(page)).toBe('Show P-002 Ring segment 2');
  expect(await focusRingShown(page)).toBe(true);

  // The wood layer's head, by Shift+Tab: one press shows the mixed layer, the next hides it all.
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('Shift+Tab');
  expect(await focusedLabel(page)).toBe('Show all 7 parts of the wood layer');
  await page.keyboard.press('Enter');
  expect(await focusedLabel(page)).toBe('Hide the 7 parts of the wood layer');
  await page.keyboard.press('Space');
  expect(await focusedLabel(page)).toBe('Show the 7 parts of the wood layer');
  await expect.poll(() => drawn(page)).toEqual(partIds.filter((id) => !woodIds.includes(id)));
  await expect(groupHead(page, 'Wood').getByText('7 of 7 hidden')).toBeVisible();
  await saveScreenshot(page, testInfo, 'K5-keyboard-wood-hidden');

  // On to "Show all parts" in the viewer's foot, by Tab alone, past the list and the viewer's tools.
  let reached = false;
  for (let i = 0; i < 120 && !reached; i += 1) {
    await page.keyboard.press('Tab');
    reached = (await focusedLabel(page)) === 'Show all parts';
  }
  expect(reached).toBe(true);
  expect(await focusRingShown(page)).toBe(true);
  await page.keyboard.press('Enter');
  await expect.poll(() => drawn(page)).toEqual(partIds);
  expect(await focusedLabel(page)).toBe('Fit model');
  expect(errors).toEqual([]);
});

test('hidden parts at desktop and phone width', async ({ page }, testInfo) => {
  await page.goto(`/designs/${designCode}`);
  await waitForViewer(page);
  await toggle(page, 'Hide P-002 Ring segment 2').click();
  await groupHead(page, 'Electrical')
    .getByRole('button', { name: 'Hide the 15 parts of the electrical layer' })
    .click();
  await toggle(page, 'Show P-020 LED strip').click();
  await expect.poll(() => drawn(page)).toHaveLength(13);
  await page.setViewportSize(phoneViewport);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth),
  ).toBe(false);
  await saveScreenshot(page, testInfo, 'K3-layer-mixed-phone');
  await viewerFoot(page).getByRole('button', { name: 'Show all parts' }).click();
  await expect.poll(() => drawn(page)).toEqual(partIds);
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
