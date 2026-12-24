// "Same markup" as the previews, as defined in packages/ui/README.md.

import { join } from 'node:path';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { readText, snapshotDir } from '../scripts/generate.ts';
import {
  attr,
  canonical,
  isElement,
  parseMarkup,
  walk,
  type MarkupElement,
  type MarkupNode,
} from '../scripts/markup.ts';
import { loadReference } from '../scripts/reference.ts';
import { Badge } from './Badge.tsx';
import { Button } from './Button.tsx';
import { badgePreviewRows, buttonPreviewRows, everyButton } from './specimens.ts';

const componentsDir = join(snapshotDir, 'components');
const reference = loadReference(readText(join(componentsDir, 'bundle.js')));

/** What Crafter.mount() does to an element: an empty [data-icon] gets Crafter.icon(name). */
function mount(node: MarkupNode): MarkupNode {
  if (!isElement(node)) return node;
  const icon = attr(node, 'data-icon');
  if (icon !== undefined && node.children.length === 0) {
    const svg = reference.icon(icon);
    if (svg === '') throw new Error(`The preview names an icon bundle.js does not have: ${icon}`);
    return { ...node, children: parseMarkup(svg) };
  }
  return { ...node, children: node.children.map(mount) };
}

/** The one permitted difference: React's Button always says type="button". */
function withButtonType(node: MarkupNode): MarkupNode {
  if (!isElement(node)) return node;
  const attrs =
    node.tag === 'button' && attr(node, 'type') === undefined
      ? [...node.attrs, ['type', 'button'] as const]
      : node.attrs;
  return { ...node, attrs, children: node.children.map(withButtonType) };
}

/** The preview's `.cr-stage` rows, each a list of its element children, mounted and normalised. */
function previewRows(component: string): MarkupElement[][] {
  const doc = parseMarkup(readText(join(componentsDir, component, 'preview.html')));
  return [...walk(doc)]
    .filter((el) => (attr(el, 'class') ?? '').split(' ').includes('cr-stage'))
    .map((stage) =>
      stage.children
        .filter(isElement)
        .map((el) => withButtonType(mount(el)))
        .filter(isElement),
    );
}

const markupOf = (element: ReactElement) => canonical(parseMarkup(renderToStaticMarkup(element)));

describe('Button', () => {
  test('each Button in the preview is the same markup as the React Button', () => {
    const preview = previewRows('Button');
    expect(preview.map((row) => row.length)).toEqual(buttonPreviewRows.map((row) => row.length));
    buttonPreviewRows.forEach((row, r) => {
      row.forEach((props, i) => {
        const expected = canonical([preview[r]![i]!]);
        expect(markupOf(<Button {...props} />), `row ${r + 1}, button ${i + 1}`).toBe(expected);
      });
    });
  });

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
  test('each Badge in the preview is the same markup as the React Badge', () => {
    const preview = previewRows('Badge');
    expect(preview.map((row) => row.length)).toEqual(badgePreviewRows.map((row) => row.length));
    badgePreviewRows.forEach((row, r) => {
      row.forEach((props, i) => {
        const expected = canonical([preview[r]![i]!]);
        expect(markupOf(<Badge {...props} />), `row ${r + 1}, badge ${i + 1}`).toBe(expected);
      });
    });
  });

  test('a status may carry only its own icons', () => {
    // pnpm typecheck fails if these lines stop being errors.
    // @ts-expect-error A failure is not shown with a check mark.
    const wrong = <Badge status="danger" label="Failed" icon="check" />;
    // @ts-expect-error Every status but neutral needs its icon.
    const bare = <Badge status="good" label="Passed" />;
    expect([wrong, bare]).toHaveLength(2);
  });
});
