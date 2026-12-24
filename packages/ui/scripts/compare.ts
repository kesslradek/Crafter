// "Same markup" as the previews, as defined in packages/ui/README.md: the preview side
// (mounted by the snapshot's own bundle.js), the React side, and the normalisations that
// the definition permits. Pure functions over parsed markup; the tests read the files.

import { attr, isElement, parseMarkup, walk, type MarkupElement, type MarkupNode } from './markup.ts';
import type { Reference } from './reference.ts';

const classes = (el: MarkupElement): string[] => (attr(el, 'class') ?? '').split(' ').filter((c) => c !== '');

/** What `Crafter.mount()` does to an element: an empty `[data-icon]`, `[data-grain]` or `[data-mark]` is filled. */
export function mount(reference: Reference, node: MarkupNode): MarkupNode {
  if (!isElement(node)) return node;
  if (node.children.length === 0) {
    const icon = attr(node, 'data-icon');
    const grain = attr(node, 'data-grain');
    const mark = attr(node, 'data-mark');
    const fill = (markup: string, what: string) => {
      if (markup === '') throw new Error(`The preview names ${what} that bundle.js does not have`);
      return { ...node, children: parseMarkup(markup) };
    };
    if (icon !== undefined) return fill(reference.icon(icon), `the icon ${icon}`);
    if (grain !== undefined) {
      const width = Number.parseFloat(attr(node, 'data-width') ?? '');
      return fill(reference.grain(grain, Number.isNaN(width) ? 48 : width), `the grain ${grain}`);
    }
    if (mark !== undefined) return fill(reference.mark(mark, attr(node, 'data-label')), `the mark ${mark}`);
  }
  return { ...node, children: node.children.map((child) => mount(reference, child)) };
}

/** Permitted difference 1: a `<button>` with no `type` is given `type="button"`, as React's always state it. */
function withButtonType(node: MarkupElement): MarkupElement {
  return node.tag === 'button' && attr(node, 'type') === undefined
    ? { ...node, attrs: [...node.attrs, ['type', 'button']] }
    : node;
}

/** The tags whose `style` is compared: a column's width is part of the table. */
const styledTags = new Set(['col', 'th']);

/**
 * Normalisations that apply to both sides:
 * - attribute names are compared without case, as the HTML parser reads them (`inputMode`, `inputmode`);
 * - permitted difference 2: `style` is removed, except on `<col>` and `<th>`;
 * - permitted difference 3: a text node that is only white space and holds a line break (source indentation) is removed.
 */
function normaliseBoth(node: MarkupNode): MarkupNode | undefined {
  if (!isElement(node)) return /^\s*$/.test(node.text) && node.text.includes('\n') ? undefined : node;
  const attrs = node.attrs
    .map(([name, value]): readonly [string, string] => [name.toLowerCase(), value])
    .filter(([name]) => name !== 'style' || styledTags.has(node.tag));
  const children = node.children.map(normaliseBoth).filter((c): c is MarkupNode => c !== undefined);
  return { ...node, attrs, children };
}

/**
 * Normalisations of React's output only, each a state the preview leaves to the browser's default:
 * - permitted difference 4: `selected` on the first `<option>` of a `<select>` is removed;
 * - permitted difference 5: `value=""` on an `<input>` is removed.
 */
function normaliseReact(node: MarkupNode): MarkupNode {
  if (!isElement(node)) return node;
  let children = node.children.map(normaliseReact);
  if (node.tag === 'select') {
    const first = children.find(isElement);
    children = children.map((child) =>
      child === first && isElement(child)
        ? { ...child, attrs: child.attrs.filter(([n]) => n !== 'selected') }
        : child,
    );
  }
  const attrs =
    node.tag === 'input' ? node.attrs.filter(([n, v]) => !(n === 'value' && v === '')) : node.attrs;
  return { ...node, attrs, children };
}

function normalisePreview(node: MarkupNode): MarkupNode {
  if (!isElement(node)) return node;
  return withButtonType({ ...node, children: node.children.map(normalisePreview) });
}

/**
 * A `<div>` with no attributes but a style is the preview's own scaffolding (a box that
 * places or sizes the specimens in it); its element children are the specimens instead.
 */
export function unwrap(el: MarkupElement): MarkupElement[] {
  const plain = el.tag === 'div' && el.attrs.every(([name]) => name === 'style');
  return plain ? el.children.filter(isElement).flatMap(unwrap) : [el];
}

/**
 * The specimens of a preview document, row by row: each `.cr-stage`'s element children,
 * and each element directly in `<body>` that is neither a stage nor a script, mounted,
 * normalised and unwrapped.
 */
export function previewRows(reference: Reference, html: string): MarkupElement[][] {
  const doc = parseMarkup(html);
  const body = [...walk(doc)].find((el) => el.tag === 'body');
  if (body === undefined) throw new Error('The preview has no <body>');
  const prepare = (el: MarkupElement): MarkupElement[] => {
    const done = normaliseBoth(normalisePreview(mount(reference, el)));
    return done !== undefined && isElement(done) ? unwrap(done) : [];
  };
  return body.children.filter(isElement).flatMap((el) => {
    if (el.tag === 'script') return [];
    if (classes(el).includes('cr-stage')) return [el.children.filter(isElement).flatMap(prepare)];
    return [prepare(el)];
  });
}

/** React's static markup for one specimen, normalised and unwrapped like the preview's. */
export function reactSpecimens(staticMarkup: string): MarkupElement[] {
  return parseMarkup(staticMarkup)
    .map((node) => normaliseBoth(normaliseReact(node)))
    .filter((n): n is MarkupElement => n !== undefined && isElement(n))
    .flatMap(unwrap);
}
