// A small, strict parser for the markup this package compares: the design system's
// preview files, its icon SVGs and React's static output. It is not a general HTML
// parser: it refuses what it does not understand instead of guessing.

export type MarkupElement = {
  readonly kind: 'element';
  readonly tag: string;
  /** In source order. A bare attribute (`disabled`) has the value "". */
  readonly attrs: readonly (readonly [name: string, value: string])[];
  readonly children: readonly MarkupNode[];
};
export type MarkupText = { readonly kind: 'text'; readonly text: string };
export type MarkupNode = MarkupElement | MarkupText;

const voidTags = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
]);
const rawTextTags = new Set(['script', 'style']);

const namedReferences: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  times: '\u00d7',
};

/** Decodes the character references a preview or React's output can contain. */
export function decodeReferences(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body.startsWith('#x')) return String.fromCodePoint(Number.parseInt(body.slice(2), 16));
    if (body.startsWith('#')) return String.fromCodePoint(Number.parseInt(body.slice(1), 10));
    const named = namedReferences[body];
    if (named === undefined) throw new Error(`Unknown character reference ${whole}`);
    return named;
  });
}

type Open = { tag: string; attrs: (readonly [string, string])[]; children: MarkupNode[] };

/** Parses a fragment or a document into nodes. Comments and the doctype are dropped. */
export function parseMarkup(source: string): MarkupNode[] {
  const root: Open = { tag: '#root', attrs: [], children: [] };
  const stack: Open[] = [root];
  const top = (): Open => stack[stack.length - 1] ?? root;
  let at = 0;

  const pushText = (raw: string) => {
    if (raw !== '') top().children.push({ kind: 'text', text: decodeReferences(raw) });
  };

  while (at < source.length) {
    const lt = source.indexOf('<', at);
    if (lt === -1) {
      pushText(source.slice(at));
      break;
    }
    pushText(source.slice(at, lt));

    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      if (end === -1) throw new Error('Unclosed comment');
      at = end + 3;
      continue;
    }
    if (source.startsWith('<!', lt)) {
      const end = source.indexOf('>', lt);
      if (end === -1) throw new Error('Unclosed declaration');
      at = end + 1;
      continue;
    }
    if (source.startsWith('</', lt)) {
      const match = /^<\/([a-zA-Z][\w:-]*)\s*>/.exec(source.slice(lt));
      if (match === null) throw new Error(`Malformed end tag at ${lt}`);
      const tag = match[1] ?? '';
      const open = stack.pop();
      if (open === undefined || open.tag !== tag) {
        throw new Error(`End tag </${tag}> does not close <${open?.tag ?? 'nothing'}> at ${lt}`);
      }
      top().children.push({ kind: 'element', tag, attrs: open.attrs, children: open.children });
      at = lt + match[0].length;
      continue;
    }

    const tagMatch = /^<([a-zA-Z][\w:-]*)/.exec(source.slice(lt));
    if (tagMatch === null) throw new Error(`Malformed tag at ${lt}`);
    const tag = tagMatch[1] ?? '';
    at = lt + tagMatch[0].length;
    const attrs: (readonly [string, string])[] = [];
    let selfClosing = false;
    for (;;) {
      const rest = source.slice(at);
      const space = /^\s*/.exec(rest)?.[0].length ?? 0;
      at += space;
      if (source.startsWith('/>', at)) {
        selfClosing = true;
        at += 2;
        break;
      }
      if (source.startsWith('>', at)) {
        at += 1;
        break;
      }
      const attr = /^([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/.exec(source.slice(at));
      if (attr === null) throw new Error(`Malformed attribute in <${tag}> at ${at}`);
      const name = attr[1] ?? '';
      if (attrs.some(([existing]) => existing === name)) throw new Error(`Duplicate attribute ${name}`);
      attrs.push([name, decodeReferences(attr[2] ?? attr[3] ?? attr[4] ?? '')]);
      at += attr[0].length;
    }

    if (selfClosing || voidTags.has(tag)) {
      top().children.push({ kind: 'element', tag, attrs, children: [] });
      continue;
    }
    if (rawTextTags.has(tag)) {
      const end = source.indexOf(`</${tag}>`, at);
      if (end === -1) throw new Error(`Unclosed <${tag}>`);
      const text = source.slice(at, end);
      const children: MarkupNode[] = text === '' ? [] : [{ kind: 'text', text }];
      top().children.push({ kind: 'element', tag, attrs, children });
      at = end + tag.length + 3;
      continue;
    }
    stack.push({ tag, attrs, children: [] });
  }

  if (stack.length !== 1) throw new Error(`Unclosed <${top().tag}>`);
  return root.children;
}

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (text: string) => escapeText(text).replace(/"/g, '&quot;');

/**
 * Writes nodes in one canonical form: attributes sorted by name, every value quoted,
 * every element closed explicitly. Two trees are the same markup when their canonical
 * forms are equal. Text is kept exactly; nothing is trimmed.
 */
export function canonical(nodes: readonly MarkupNode[]): string {
  return nodes
    .map((node) => {
      if (node.kind === 'text') return escapeText(node.text);
      const attrs = [...node.attrs]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([name, value]) => ` ${name}="${escapeAttr(value)}"`)
        .join('');
      return `<${node.tag}${attrs}>${canonical(node.children)}</${node.tag}>`;
    })
    .join('');
}

export const isElement = (node: MarkupNode): node is MarkupElement => node.kind === 'element';

export const attr = (node: MarkupElement, name: string): string | undefined =>
  node.attrs.find(([n]) => n === name)?.[1];

/** Every element in document order, depth first. */
export function* walk(nodes: readonly MarkupNode[]): Generator<MarkupElement> {
  for (const node of nodes) {
    if (node.kind !== 'element') continue;
    yield node;
    yield* walk(node.children);
  }
}
