// "Same markup" as the previews, as defined in packages/ui/README.md.

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { readText, snapshotDir } from '../scripts/generate.ts';
import { previewRows, reactSpecimens } from '../scripts/compare.ts';
import { attr, canonical, isElement, parseMarkup } from '../scripts/markup.ts';
import { loadReference } from '../scripts/reference.ts';
import { Badge } from './Badge.tsx';
import { Button } from './Button.tsx';
import { controlPreviews, notPorted } from './previews.tsx';
import { everyButton } from './specimens.ts';

const componentsDir = join(snapshotDir, 'components');
const reference = loadReference(readText(join(componentsDir, 'bundle.js')));

/** Every specimen list, by component, in the order the test page shows them. */
const allPreviews = [...controlPreviews];

describe('every ported preview', () => {
  test.each(allPreviews.map((p) => [p.component, p] as const))(
    '%s: each specimen in the preview is the same markup as its React twin',
    (component, specimen) => {
      const preview = previewRows(reference, readText(join(componentsDir, component, 'preview.html')));
      const react = specimen.rows.map((row) =>
        (row.kind === 'stage' ? row.items : [row.item]).flatMap((item) =>
          reactSpecimens(renderToStaticMarkup(item)),
        ),
      );
      expect(
        react.map((row) => row.length),
        'specimens per row',
      ).toEqual(preview.map((row) => row.length));
      preview.forEach((row, r) => {
        row.forEach((el, i) => {
          expect(
            canonical(react[r]?.[i] === undefined ? [] : [react[r][i]]),
            `row ${r + 1}, specimen ${i + 1}`,
          ).toBe(canonical([el]));
        });
      });
    },
  );

  test('every component folder in the snapshot is either ported or named as not ported', () => {
    const ported = new Set(allPreviews.map((p) => p.component));
    const folders = readdirSync(componentsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .filter((name) => !ported.has(name))
      .sort();
    expect(folders).toEqual([...notPorted].sort());
  });
});

describe('Button', () => {
  test('every variant, size, icon and disabled state carries the right classes and attributes', () => {
    for (const { name, props } of everyButton()) {
      const [el] = parseMarkup(renderToStaticMarkup(<Button {...props} />));
      if (el === undefined || !isElement(el)) throw new Error(name);
      expect(el.tag, name).toBe('button');
      expect(attr(el, 'type'), name).toBe('button');
      expect(attr(el, 'class'), name).toBe(
        ['cr-btn', `cr-btn-${props.variant}`, ...(props.touch === true ? ['cr-btn-touch'] : [])].join(' '),
      );
      expect(attr(el, 'disabled'), name).toBe(props.disabled === true ? '' : undefined);
      const icons = el.children.filter(isElement);
      expect(
        icons.map((i) => attr(i, 'data-icon')),
        name,
      ).toEqual(props.icon === undefined ? [] : [props.icon]);
      expect(el.children.at(-1), name).toEqual({ kind: 'text', text: props.label });
    }
  });

  test('a submit button says so', () => {
    expect(renderToStaticMarkup(<Button variant="primary" label="Save design" type="submit" />)).toContain(
      'type="submit"',
    );
  });

  test('the focus ring for Button comes from bundle.css and is not removed', () => {
    const css = readText(join(componentsDir, 'bundle.css'));
    const rule = /([^{}]*)\{([^}]*)\}/g;
    const focusRules = [...css.matchAll(rule)].filter(([, selectors]) =>
      (selectors ?? '').split(',').some((s) => s.trim() === '.cr-btn:focus-visible'),
    );
    expect(focusRules).toHaveLength(1);
    expect(focusRules[0]?.[2]).toContain('box-shadow: var(--focus-ring)');
    // Nothing in bundle.css turns it off again for a button.
    const offending = [...css.matchAll(rule)].filter(
      ([, selectors, body]) =>
        /\.cr-btn[\w-]*:focus/.test(selectors ?? '') && /box-shadow:\s*none/.test(body ?? ''),
    );
    expect(offending).toEqual([]);
  });
});

describe('Badge', () => {
  test('a status may carry only its own icons', () => {
    // pnpm typecheck fails if these lines stop being errors.
    // @ts-expect-error A failure is not shown with a check mark.
    const wrong = <Badge status="danger" label="Failed" icon="check" />;
    // @ts-expect-error Every status but neutral needs its icon.
    const bare = <Badge status="good" label="Passed" />;
    expect([wrong, bare]).toHaveLength(2);
  });
});
