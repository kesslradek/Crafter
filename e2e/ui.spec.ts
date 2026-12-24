// On /dev/ui, every ported component's React specimens must compute the same styles as their
// twins in the design system's own preview, which the page shows in an iframe with the master's
// CSS and script. Computed styles, not pixels; every element of each specimen, not only its root.
// Also: the Dialog's behaviour over the page (focus trap, Escape, focus returned).
import { expect, test, type Frame, type Page } from '@playwright/test';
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

type ElementStyles = {
  /** Tag and classes, to name the element in a message. */
  name: string;
  styles: Record<string, string>;
  /** Properties the preview sets inline on this element (layout or a faked state); not compared. */
  inline: string[];
};
type Specimen = { text: string; elements: ElementStyles[] };

/**
 * The specimens under a container, as packages/ui/scripts/compare.ts selects them: each
 * `.cr-stage`'s element children, and each element outside a stage (in the React column, the
 * children of `.dev-bare`); a `<div>` with no attribute but `style` is unwrapped. For each: its
 * text, and the computed styles of it and every element inside it, in document order.
 */
function collect(container: Element, names: readonly string[]): Specimen[] {
  const unwrap = (el: Element): Element[] =>
    el.tagName === 'DIV' && [...el.attributes].every((a) => a.name === 'style')
      ? [...el.children].flatMap(unwrap)
      : [el];
  const roots = [...container.children].flatMap((child) => {
    if (child.tagName === 'SCRIPT') return [];
    if (child.classList.contains('cr-stage') || child.classList.contains('dev-bare')) {
      return [...child.children].flatMap(unwrap);
    }
    return unwrap(child);
  });
  return roots.map((root) => ({
    // White space is left out: the previews indent their markup. The unit test compares text exactly.
    text: root.textContent.replace(/\s+/g, ''),
    elements: [root, ...root.querySelectorAll('*')].map((el) => {
      const style = getComputedStyle(el);
      const inline = el instanceof HTMLElement || el instanceof SVGElement ? [...el.style] : [];
      const classes = el.getAttribute('class') ?? '';
      return {
        name: `${el.tagName.toLowerCase()}${classes === '' ? '' : `.${classes.split(' ').join('.')}`}`,
        styles: Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name)])),
        inline,
      };
    }),
  }));
}

async function ready(page: Page, frame: Frame) {
  await page.evaluate(() => document.fonts.ready);
  await frame.evaluate(() => document.fonts.ready);
  // Crafter.mount() has run once every [data-icon], [data-grain] and [data-mark] is filled.
  await frame.waitForFunction(() =>
    [...document.querySelectorAll('[data-icon], [data-grain], [data-mark]')].every(
      (el) => el.firstElementChild,
    ),
  );
}

test('every ported component: each React specimen computes the same styles as its preview twin', async ({
  page,
}, testInfo) => {
  await page.goto('/dev/ui');
  const components = await page
    .locator('[data-specimens]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-specimens') ?? ''));
  expect(components.length).toBeGreaterThanOrEqual(33);

  const disagreements: string[] = [];
  const counts: string[] = [];
  for (const component of components) {
    const section = page.locator('section', { has: page.locator(`[data-specimens="${component}"]`) });
    const iframe = section.locator('iframe').first();
    const frame = await (await iframe.elementHandle()).contentFrame();
    if (frame == null) throw new Error(`${component}: the preview frame has no document`);
    await ready(page, frame);

    const preview = await frame.locator('body').evaluate(collect, [...properties]);
    const react = await section.locator(`[data-specimens="${component}"]`).evaluate(collect, [...properties]);
    expect(
      react.map((s) => s.text),
      `${component}: specimen texts`,
    ).toEqual(preview.map((s) => s.text));

    let compared = 0;
    preview.forEach((twin, i) => {
      const mine = react[i];
      if (mine === undefined) return;
      if (mine.elements.length !== twin.elements.length) {
        disagreements.push(
          `${component} "${twin.text.slice(0, 40)}": ${mine.elements.length} elements in React, ${twin.elements.length} in the preview`,
        );
        return;
      }
      twin.elements.forEach((theirs, e) => {
        const ours = mine.elements[e];
        if (ours === undefined) return;
        compared += 1;
        for (const name of properties) {
          if (theirs.inline.includes(name)) continue;
          // A border colour with no border draws nothing (and follows `color`, which a preview may fake inline).
          const side = /^border-(top|right|bottom|left)-color$/.exec(name)?.[1];
          if (
            side !== undefined &&
            ours.styles[`border-${side}-style`] === 'none' &&
            theirs.styles[`border-${side}-style`] === 'none'
          ) {
            continue;
          }
          if (ours.styles[name] !== theirs.styles[name]) {
            disagreements.push(
              `${component} "${twin.text.slice(0, 40)}", ${theirs.name}: ${name} is ${ours.styles[name] ?? ''} in React, ${theirs.styles[name] ?? ''} in the preview`,
            );
          }
        }
      });
    });
    counts.push(`${component} ${preview.length}/${compared}`);
  }
  console.log(`Compared, specimens/elements: ${counts.join(', ')}`);
  await saveScreenshot(page, testInfo, 'ui-desktop');
  expect(disagreements, disagreements.join('\n')).toEqual([]);
});

test('the dialog over the page traps focus, closes on Escape and returns focus to its opener', async ({
  page,
}) => {
  await page.goto('/dev/ui');
  const opener = page.getByRole('button', { name: 'Open the dialog' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Write the trial IDs?' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription('Nothing is written: this is the test page.');

  // Focus starts on the first control: the close button.
  await expect(page.getByRole('button', { name: 'Close the trial' })).toBeFocused();
  // Tab goes through the three controls and wraps; Shift+Tab wraps back.
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Write trial IDs' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Close the trial' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Write trial IDs' })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('dialog-result')).toHaveText('Closed without writing.');
  await expect(opener).toBeFocused();

  // The confirming action closes it too, and focus still comes back.
  await opener.click();
  await dialog.getByRole('button', { name: 'Write trial IDs' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('dialog-result')).toHaveText('Confirmed.');
  await expect(opener).toBeFocused();
});

test('the material picker opens, moves between woods with the arrow keys and closes on Escape', async ({
  page,
}) => {
  await page.goto('/dev/ui');
  const button = page.getByRole('button', { name: 'Material of the trial part None' });
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  const popover = page
    .getByRole('dialog', { name: 'Choose a material' })
    .filter({ has: page.locator('input[name="trial-mp"]') });
  await popover.getByRole('radio', { name: /Oak, European/ }).check();
  await expect(page.getByRole('button', { name: 'Material of the trial part Oak, European' })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(popover.getByRole('radio', { name: /Ash, European/ })).toBeChecked();
  await expect(popover.getByRole('radio', { name: /Ash, European/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(popover).toHaveCount(0);
  const chosen = page.getByRole('button', { name: 'Material of the trial part Ash, European' });
  await expect(chosen).toBeFocused();
  await expect(chosen).toHaveAttribute('aria-expanded', 'false');
});
