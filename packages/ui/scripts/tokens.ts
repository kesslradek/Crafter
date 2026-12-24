// From design-system/tokens.json to CSS custom properties. Pure functions: the caller
// reads and writes the files (scripts/generate.ts, and the tests).

type NamedToken = { readonly name: string; readonly value: string };
type FontFile = {
  readonly family: string;
  readonly file: string;
  readonly weight: string;
  readonly style: string;
};
type TypeStyle = {
  readonly name: string;
  readonly fontSize: string;
  readonly lineHeight: string;
  readonly fontWeight: number;
  readonly letterSpacing?: string;
};
type TypeGroup = { readonly name: string; readonly family: string; readonly styles: readonly TypeStyle[] };

export type Tokens = {
  readonly color: readonly NamedToken[];
  readonly shadow: readonly NamedToken[];
  readonly spacing: readonly NamedToken[];
  readonly radius: readonly NamedToken[];
  readonly size: readonly NamedToken[];
  readonly fonts: readonly FontFile[];
  readonly families: Readonly<Record<string, string>>;
  readonly typeGroups: readonly TypeGroup[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function field(record: Record<string, unknown>, key: string, where: string): unknown {
  if (!(key in record)) throw new Error(`tokens.json: ${where} has no "${key}"`);
  return record[key];
}
function text(record: Record<string, unknown>, key: string, where: string): string {
  const value = field(record, key, where);
  if (typeof value !== 'string') throw new Error(`tokens.json: ${where}.${key} is not a string`);
  return value;
}
function list(record: Record<string, unknown>, key: string, where: string): Record<string, unknown>[] {
  const value = field(record, key, where);
  if (!Array.isArray(value) || !value.every(isRecord)) {
    throw new Error(`tokens.json: ${where}.${key} is not a list of objects`);
  }
  return value;
}
function section(root: Record<string, unknown>, key: string): Record<string, unknown> {
  const value = field(root, key, 'the file');
  if (!isRecord(value)) throw new Error(`tokens.json: "${key}" is not an object`);
  return value;
}
const named = (root: Record<string, unknown>, key: string): NamedToken[] =>
  list(section(root, key), 'tokens', key).map((t, i) => ({
    name: text(t, 'name', `${key}.tokens[${i}]`),
    value: text(t, 'value', `${key}.tokens[${i}]`),
  }));

/** Checks the shape of tokens.json and keeps only what the CSS needs. */
export function readTokens(json: unknown): Tokens {
  if (!isRecord(json)) throw new Error('tokens.json: not an object');
  const type = section(json, 'type');
  const familiesRaw = field(type, 'families', 'type');
  if (!isRecord(familiesRaw)) throw new Error('tokens.json: type.families is not an object');
  const families: Record<string, string> = {};
  for (const [key, value] of Object.entries(familiesRaw)) {
    if (typeof value !== 'string') throw new Error(`tokens.json: type.families.${key} is not a string`);
    families[key] = value;
  }
  return {
    color: named(json, 'color'),
    shadow: named(json, 'shadow'),
    spacing: named(json, 'spacing'),
    radius: named(json, 'radius'),
    size: named(json, 'size'),
    fonts: list(type, 'fonts', 'type').map((f, i) => ({
      family: text(f, 'family', `type.fonts[${i}]`),
      file: text(f, 'file', `type.fonts[${i}]`),
      weight: text(f, 'weight', `type.fonts[${i}]`),
      style: text(f, 'style', `type.fonts[${i}]`),
    })),
    families,
    typeGroups: list(type, 'groups', 'type').map((g, i) => ({
      name: text(g, 'name', `type.groups[${i}]`),
      family: text(g, 'family', `type.groups[${i}]`),
      styles: list(g, 'styles', `type.groups[${i}]`).map((s, j) => {
        const where = `type.groups[${i}].styles[${j}]`;
        const fontWeight = field(s, 'fontWeight', where);
        if (typeof fontWeight !== 'number')
          throw new Error(`tokens.json: ${where}.fontWeight is not a number`);
        const letterSpacing = 'letterSpacing' in s ? text(s, 'letterSpacing', where) : undefined;
        return {
          name: text(s, 'name', where),
          fontSize: text(s, 'fontSize', where),
          lineHeight: text(s, 'lineHeight', where),
          fontWeight,
          ...(letterSpacing === undefined ? {} : { letterSpacing }),
        };
      }),
    })),
  };
}

/** `{paper}` refers to another token; everything else is a literal value. */
const cssValue = (value: string): string => {
  const reference = /^\{([a-z0-9-]+)\}$/.exec(value);
  return reference === null ? value : `var(--${reference[1] ?? ''})`;
};

/**
 * The custom properties and `@font-face` rules, in exactly the layout of the snapshot's
 * own `tokens.css`. The section order (color, shadow, spacing, radius, size, type) is
 * that file's, not the JSON's.
 */
export function tokensCss(tokens: Tokens): string {
  const lines = ['/* Crafter — generated from tokens.json. Do not edit; regenerate. */', ':root {'];
  const block = (title: string, entries: readonly NamedToken[]) => {
    lines.push(`  /* ${title} */`);
    for (const t of entries) lines.push(`  --${t.name}: ${cssValue(t.value)};`);
  };
  block('color', tokens.color);
  block('shadow', tokens.shadow);
  block('spacing', tokens.spacing);
  block('radius', tokens.radius);
  block('size', tokens.size);
  block(
    'type',
    Object.entries(tokens.families).map(([name, value]) => ({ name: `font-${name}`, value })),
  );
  lines.push('}');
  for (const f of tokens.fonts) {
    lines.push(
      `@font-face { font-family: "${f.family}"; src: url("${f.file}") format("woff2"); ` +
        `font-weight: ${f.weight}; font-style: ${f.style}; font-display: swap; }`,
    );
  }
  return `${lines.join('\n')}\n`;
}

/**
 * The type styles as the `:root` block of custom properties that bundle.css must end
 * with: each style a `font` shorthand plus its letter spacing, used as
 * `font: var(--type-title); letter-spacing: var(--type-title-tracking);`. bundle.css
 * writes this block by hand from tokens.json; `bundleTypeBlock` finds it there, and the
 * tests and `generate.ts --check` require the two to be equal byte for byte.
 */
export function typeBlock(tokens: Tokens): string {
  const lines = [':root {'];
  for (const group of tokens.typeGroups) {
    if (!(group.family in tokens.families)) {
      throw new Error(`tokens.json: type group ${group.name} names unknown family ${group.family}`);
    }
    lines.push(`  /* ${group.name} */`);
    for (const s of group.styles) {
      lines.push(
        `  --type-${s.name}: ${s.fontWeight} ${s.fontSize}/${s.lineHeight} var(--font-${group.family});`,
      );
      lines.push(`  --type-${s.name}-tracking: ${s.letterSpacing ?? 'normal'};`);
    }
  }
  lines.push('}');
  return `${lines.join('\n')}\n`;
}

/**
 * The `:root` block of bundle.css that holds the type styles: the first `:root {` at
 * the start of a line that declares a `--type-` property, up to its closing `}` line.
 * Undefined if there is none.
 */
export function bundleTypeBlock(bundleCss: string): string | undefined {
  for (const match of bundleCss.matchAll(/^:root \{\n[\s\S]*?\n\}\n/gm)) {
    if (match[0].includes('\n  --type-')) return match[0];
  }
  return undefined;
}
