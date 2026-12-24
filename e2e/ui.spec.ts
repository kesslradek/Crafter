// Test 2 (roadmap P0.8, closing what P0.7 could not check): on /dev/ui, each Button and Badge
// specimen drawn by React must compute the same styles as its twin in the design system's own
// preview, which the page shows in an iframe with the master's CSS and script. Computed styles,
// not pixels.
import { expect, test, type Locator } from '@playwright/test';
import { saveScreenshot } from './support.ts';

const properties = [
  'color',
  'background-color',
  'border-top-width',
  'border-top-style',
  'border-top-color',
  'border-right-width',
  'border-right-style',
  'border-right-color',
  'border-bottom-width',
  'border-bottom-style',
  'border-bottom-color',
  'border-left-width',
  'border-left-style',
  'border-left-color',
  'border-radius',
  'font-family',
  'font-size',
  'font-weight',
  'height',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
] as const;

type Styles = { text: string; styles: Record<string, string> };

/** Each direct child of a `.cr-stage`, in document order: its text and the properties above. */
const specimens = (scope: Locator): Promise<Styles[]> =>
  scope.locator('.cr-stage > *').evaluateAll(
    (elements, names) =>
      elements.map((element) => {
        const style = getComputedStyle(element);
        return {
          text: element.textContent.trim(),
          styles: Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name)])),
        };
      }),
    [...properties],
  );

for (const component of ['Button', 'Badge'] as const) {
  test(`${component}: every React specimen computes the same styles as its preview twin`, async ({
    page,
  }, testInfo) => {
    await page.goto('/dev/ui');
    const section = page.locator('section', {
      has: page.getByRole('heading', { name: component, exact: true }),
    });
    const compare = section.locator('.dev-compare').first();
    const frame = compare.locator('iframe').contentFrame();
    // Crafter.mount() has filled the preview's icons once its first icon has an <svg>.
    await expect(frame.locator('[data-icon] svg').first()).toBeAttached();
    await page.evaluate(() => document.fonts.ready);
    await frame.locator('body').evaluate(() => document.fonts.ready);

    const preview = await specimens(frame.locator('body'));
    const react = await specimens(compare.locator(':scope > div').nth(1));
    expect(preview.length).toBeGreaterThan(0);
    expect(react.map((s) => s.text)).toEqual(preview.map((s) => s.text));

    const disagreements: string[] = [];
    preview.forEach((twin, i) => {
      const mine = react[i];
      if (mine === undefined) return;
      for (const name of properties) {
        if (mine.styles[name] !== twin.styles[name]) {
          disagreements.push(
            `${component} "${twin.text}": ${name} is ${mine.styles[name] ?? ''} in React, ${twin.styles[name] ?? ''} in the preview`,
          );
        }
      }
    });
    if (component === 'Button') await saveScreenshot(page, testInfo, 'ui-desktop');
    expect(disagreements, disagreements.join('\n')).toEqual([]);
  });
}
