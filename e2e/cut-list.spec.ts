// The cut list on screen and on paper (roadmap V1.10, FR-05, FR-04, FR-01), on its development
// routes, against the real FreeCAD behind the test server's temporary library. The hex pendant is
// imported and adopted through the server's commands, its record made by commands.
import { expect, test } from '@playwright/test';
import {
  adoptAll,
  bytesOf,
  chooseCanopyGrainAndStripLength,
  designWithModel,
  fixtures,
  recordHexPendant,
  scrollsSideways,
} from './screens-support.ts';
import { phoneViewport, saveScreenshot } from './support.ts';

test('the hex pendant on screen: groups and rows as the server orders them, incomplete until chosen, then complete', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  await designWithModel(request, 'HX-201', 'Hex pendant', bytesOf(fixtures.hex));
  await adoptAll(request, 'HX-201');
  await recordHexPendant(request, 'HX-201');

  await page.goto('/dev/cut-list/HX-201');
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

  // Selecting a row marks it, keeps it in the address and offers the model view with the same part.
  await five.getByRole('button', { name: 'Ring segment 2' }).click();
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

  // No author yet: Print asks for one, once (D20), then goes to the sheets.
  await page.getByRole('button', { name: 'Print cut list' }).click();
  const author = page.getByRole('dialog', { name: 'Who is the author of these sheets?' });
  await expect(author).toBeVisible();
  await author.getByLabel('Author').fill('Workshop test');
  await author.getByRole('button', { name: 'Save and print' }).click();
  await page.waitForURL('**/designs/HX-201/cut-list/print');
  const settings = (await (await request.get('/api/settings/author')).json()) as { author: string };
  expect(settings.author).toBe('Workshop test');

  // At a phone's width nothing on the screen page scrolls sideways.
  await page.setViewportSize(phoneViewport);
  await page.goto('/dev/cut-list/HX-201');
  await expect(oak45).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  await saveScreenshot(page, testInfo, 'cut-list-phone');
});
