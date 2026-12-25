// The cut list on screen and on paper (roadmap V1.10, FR-05, FR-04, FR-01), at its real routes
// inside the shell, against the real FreeCAD behind the test server's temporary library. The hex pendant is
// imported and adopted through the server's commands, its record made by commands.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  adoptAll,
  bytesOf,
  chooseCanopyGrainAndStripLength,
  command,
  designWithModel,
  fixtures,
  recordHexPendant,
  scrollsSideways,
} from './screens-support.ts';
import { phoneViewport, saveScreenshot } from './support.ts';

const outputFile = (name: string, testInfo: { outputPath: (name: string) => string }) => {
  const dir = process.env['CRAFTER_SCREENSHOT_DIR'];
  return dir === undefined || dir === '' ? testInfo.outputPath(name) : path.join(dir, name);
};

test('the hex pendant on screen: groups and rows as the server orders them, incomplete until chosen, then complete', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  await designWithModel(request, 'HX-201', 'Hex pendant', bytesOf(fixtures.hex));
  await adoptAll(request, 'HX-201');
  await recordHexPendant(request, 'HX-201');

  await page.goto('/designs/HX-201/cut-list');
  const oak45 = page.locator('.rc-anchor', { hasText: 'Oak, European, 45 mm thick' });
  await expect(oak45).toBeVisible();
  // The five segments are one row of 5; the sixth, with its cable hole, apart (D25).
  const five = oak45
    .locator('tbody tr')
    .filter({ has: page.locator('td.cr-t-code', { hasText: /^P-002 to P-006$/ }) });
  await expect(five.locator('td').first()).toHaveText('5');
  await expect(five).toContainText('45 × 60 × 473.4 mm');
  const first = oak45
    .locator('tbody tr')
    .filter({ has: page.locator('td.cr-t-code', { hasText: /^P-001$/ }) });
  await expect(first).toContainText('Same blank as P-002 to P-006, other shape.');
  await expect(first).toContainText('473.4 mm');

  // Incomplete: the canopy's grain (D17), the LED strip's length (D14), the moisture content (D21).
  const canopy = page.locator('tbody tr', { hasText: 'Canopy' });
  await expect(canopy).toContainText('Not chosen');
  await expect(canopy.getByRole('link', { name: 'Choose its grain' })).toHaveAttribute(
    'href',
    '/designs/HX-201?part=P-007',
  );
  const strip = page.locator('tbody tr', { hasText: 'LED strip' });
  await expect(strip).toContainText('No length');
  await expect(strip.getByRole('link', { name: 'Take its length from a parameter' })).toBeVisible();
  await expect(page.getByText('2 rows are incomplete')).toBeVisible();
  await expect(page.getByText('An incomplete list can be printed')).toBeVisible();
  await saveScreenshot(page, testInfo, 'cut-list-incomplete');

  // A group's row is named by what its members share (FR-05): not "Ring segment 2", not "LED profile 1".
  await expect(five.getByRole('button', { name: 'Ring segment', exact: true })).toBeVisible();
  await expect(first.getByRole('button', { name: 'Ring segment 1', exact: true })).toBeVisible();
  const profiles = page
    .locator('tbody tr')
    .filter({ has: page.locator('td.cr-t-code', { hasText: /^P-008 to P-013$/ }) });
  await expect(profiles.getByRole('button', { name: 'LED profile', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'LED profile 1', exact: true })).toHaveCount(0);

  // Selecting a row marks it, keeps it in the address and offers the model view with the same part.
  await five.getByRole('button', { name: 'Ring segment', exact: true }).click();
  await expect(five).toHaveClass(/cr-row-selected/);
  await expect(page).toHaveURL(/\?part=P-002$/);
  await expect(five.getByRole('link', { name: 'Show in model' })).toHaveAttribute(
    'href',
    '/designs/HX-201?part=P-002',
  );
  await saveScreenshot(page, testInfo, 'cut-list-row-selected');
  await page.reload();
  await expect(five).toHaveClass(/cr-row-selected/);

  // What is not on the list, collapsed, with why; the totals add up to the 28 parts.
  const notOnList = page.locator('#cl-not-on-list');
  await expect(notOnList).toContainText('The 24 parts on the list and these 4 make the 28 in the model.');
  await notOnList.getByRole('button', { name: 'Not on the cut list' }).click();
  await expect(notOnList.locator('tbody tr')).toHaveCount(2);
  await expect(notOnList.locator('tbody tr', { hasText: 'P-025 to P-027' })).toContainText('Bought');
  await saveScreenshot(page, testInfo, 'cut-list-not-on-list');

  // The moisture content, set from the screen (the other details are kept).
  await page.getByRole('button', { name: 'Set it for the design…' }).click();
  const moisture = page.getByRole('dialog', { name: 'Set the target moisture content' });
  await moisture.getByLabel('Target moisture content of the wood').fill('9');
  await moisture.getByRole('button', { name: 'Save moisture content' }).click();
  await expect(moisture).toBeHidden();
  await expect(page.locator('.rc-fact', { hasText: 'Target moisture content' })).toContainText('9 %');

  // The grain and the length, by commands; then every row has what it needs.
  await chooseCanopyGrainAndStripLength(request, 'HX-201');
  await page.reload();
  await expect(page.getByText('Every row has what it needs')).toBeVisible();
  await expect(page.locator('tbody tr', { hasText: 'Canopy' })).toContainText('30 × 200 × 230.9 mm');
  await expect(page.locator('tbody tr', { hasText: 'Canopy' })).toContainText('230.9 mm');
  const lengthOnly = page.locator('tbody tr', { hasText: 'LED strip' });
  await expect(lengthOnly).toContainText('2068.1 mm long');
  await expect(lengthOnly).toContainText('Length only, from parameter led_len');
  await expect(page.getByText('An incomplete list can be printed')).toHaveCount(0);
  await saveScreenshot(page, testInfo, 'cut-list-complete');

  // The author is asked for once per library (D20). The whole-slice test runs first in the same
  // library and answers it there; run alone (`--no-deps`), this test is the first to print.
  const known = (await (await request.get('/api/settings/author')).json()) as { author: string | null };
  await page.getByRole('button', { name: 'Print cut list' }).click();
  const author = page.getByRole('dialog', { name: 'Who is the author of these sheets?' });
  if (known.author === null) {
    await expect(author).toBeVisible();
    await author.getByLabel('Author').fill('Workshop test');
    await author.getByRole('button', { name: 'Save and print' }).click();
  }
  // Once known, Print goes straight to the sheets.
  await page.waitForURL('**/designs/HX-201/cut-list/print');
  await expect(author).toHaveCount(0);
  const settings = (await (await request.get('/api/settings/author')).json()) as { author: string };
  expect(settings.author).toBe('Workshop test');

  // At a phone's width nothing on the screen page scrolls sideways.
  await page.setViewportSize(phoneViewport);
  await page.goto('/designs/HX-201/cut-list');
  await expect(oak45).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await saveScreenshot(page, testInfo, 'cut-list-phone');
});

test('on paper: A4 landscape sheets, "1 of 2" and "2 of 2", the title block, Draft, the totals adding up to 28', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  await designWithModel(request, 'HX-202', 'Hex pendant', bytesOf(fixtures.hex));
  await adoptAll(request, 'HX-202');
  await recordHexPendant(request, 'HX-202');
  expect((await command(request, 'setAuthor', { name: 'Workshop test' })).status).toBe(200);

  // An incomplete list prints (D18): its rows crossed out, the sheet and the title block saying so.
  await page.goto('/designs/HX-202/cut-list/print');
  const sheets = page.locator('.clp-sheets .cr-sheet');
  await expect(sheets.first()).toBeVisible();
  await expect(page.locator('.clp-sheets .cr-titleblock').first()).toContainText('Incomplete');
  await expect(page.locator('.clp-sheets .cr-draftmark').first()).toContainText(
    'Incomplete: 2 rows are crossed out',
  );
  await expect(
    page.locator('.clp-sheets [role="img"][aria-label="Crossed out: incomplete, do not cut"]'),
  ).toHaveCount(2);
  await saveScreenshot(page, testInfo, 'cut-list-print-incomplete');

  await chooseCanopyGrainAndStripLength(request, 'HX-202');
  await command(request, 'updateDesignDetails', {
    designCode: 'HX-202',
    intendedUse: null,
    roomConditions: null,
    targetMoistureContentPct: 9,
  });
  await page.reload();
  await expect(sheets).toHaveCount(2);
  for (const [i, sheet] of (await sheets.all()).entries()) {
    const label = `${i + 1} of 2`;
    await expect(sheet.locator('.cr-sheet-head')).toContainText(`sheet ${label}`);
    const block = sheet.getByRole('group', { name: 'Title block' });
    for (const field of [
      'Hex pendant',
      'HX-202',
      'R01',
      label,
      'Cut list',
      'Draft',
      'Workshop test',
      'mm',
      'Not stated yet',
    ])
      await expect(block).toContainText(field);
    await expect(block).not.toContainText('Incomplete');
    await expect(block).toContainText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    await expect(sheet.locator('.cr-draftmark')).toContainText('Draft');
    await expect(sheet.locator('.cr-legend')).toContainText(
      /Sizes from model\.FCStd as imported on \d{4}-\d{2}-\d{2} \d{2}:\d{2}/,
    );
    // One visible header row per sheet, and nothing overflowing the sheet's body.
    await expect(sheet.locator('.cr-ptable[aria-hidden="true"]')).toHaveCount(1);
    expect(await sheet.locator('.cr-sheet-body').evaluate((b) => b.scrollHeight <= b.clientHeight)).toBe(
      true,
    );
  }
  // On paper too, a group's row is named by what its members share.
  const paperRows = await page
    .locator('.clp-sheets .cr-ptable tbody tr')
    .evaluateAll((rows) => rows.map((r) => r.textContent));
  expect(paperRows.some((text) => text.includes('LED profile') && !text.includes('LED profile 1'))).toBe(
    true,
  );
  expect(paperRows.filter((text) => text.includes('Ring segment 2'))).toEqual([]);
  // Every row whole on one sheet; the quantities on the sheets and the closing line make 28.
  const quantities = await page
    .locator('.clp-sheets .cr-ptable tbody tr td.cr-num')
    .evaluateAll((cells) => cells.map((c) => Number(c.textContent)));
  expect(quantities.reduce((sum, n) => sum + n, 0)).toBe(24);
  await expect(sheets.nth(1).locator('.clp-closing')).toContainText(
    'The 24 parts on these 2 sheets and these 4 make the 28 in the model.',
  );
  await expect(sheets.nth(0).locator('.clp-closing')).toHaveCount(0);
  await saveScreenshot(page, testInfo, 'cut-list-print');

  // The browser's own print: A4 landscape, exactly one page per sheet, nothing on a ground.
  const pdfPath = outputFile('cut-list-print.pdf', testInfo);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: pdfPath, format: 'A4', landscape: true, preferCSSPageSize: true });
  const pdf = readFileSync(pdfPath, 'latin1');
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(2);
});
