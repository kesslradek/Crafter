// Runs the design system's reference script (components/bundle.js) in an isolated
// context, so tests can compare against what it actually produces.

import { runInNewContext } from 'node:vm';

export type MarkDrawing = {
  readonly w: number;
  readonly h: number;
  readonly round: boolean;
  readonly d: string;
};

export type Reference = {
  /** `Crafter.icon(name, size)`: the `<svg>` markup, or "" for an unknown name. */
  icon(name: string, size?: number): string;
  /** `Crafter.icons`: name to inner drawing. Holds the interface icons and the `wood-<species>` pictograms. */
  icons: Readonly<Record<string, string>>;
  /** `Crafter.grain(name, width)`: a grain swatch's `<svg>` markup, or "" for an unknown name. */
  grain(name: string, width?: number): string;
  /** `Crafter.grains`: species to inner drawing. */
  grains: Readonly<Record<string, string>>;
  /** `Crafter.mark(name, label)`: a mark's `<svg>` markup, or "" for an unknown name. */
  mark(name: string, label?: string): string;
  /** `Crafter.marks`: name to drawing and size. */
  marks: Readonly<Record<string, MarkDrawing>>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function strings(table: unknown, what: string): Record<string, string> {
  if (!isRecord(table)) throw new Error(`window.Crafter.${what} is missing`);
  const out: Record<string, string> = {};
  for (const [name, inner] of Object.entries(table)) {
    if (typeof inner !== 'string') throw new Error(`Crafter.${what}.${name} is not a string`);
    out[name] = inner;
  }
  return out;
}

function markTable(table: unknown): Record<string, MarkDrawing> {
  if (!isRecord(table)) throw new Error('window.Crafter.marks is missing');
  const out: Record<string, MarkDrawing> = {};
  for (const [name, m] of Object.entries(table)) {
    if (
      !isRecord(m) ||
      typeof m['w'] !== 'number' ||
      typeof m['h'] !== 'number' ||
      typeof m['round'] !== 'boolean' ||
      typeof m['d'] !== 'string'
    ) {
      throw new Error(`Crafter.marks.${name} is not { w, h, round, d }`);
    }
    out[name] = { w: m['w'], h: m['h'], round: m['round'], d: m['d'] };
  }
  return out;
}

/** Evaluates bundle.js against an empty `window` and returns what it put on `window.Crafter`. */
export function loadReference(bundleJs: string): Reference {
  const window: Record<string, unknown> = {};
  runInNewContext(bundleJs, { window });
  const crafter = window['Crafter'];
  if (!isRecord(crafter)) throw new Error('bundle.js did not define window.Crafter');
  const { icon, grain, mark } = crafter;
  if (typeof icon !== 'function' || typeof grain !== 'function' || typeof mark !== 'function') {
    throw new Error('window.Crafter lacks icon(), grain() or mark()');
  }
  const call = (fn: unknown, args: unknown[], what: string): string => {
    if (typeof fn !== 'function') throw new Error(`window.Crafter.${what} is not a function`);
    const out: unknown = Reflect.apply(fn, crafter, args);
    if (typeof out !== 'string') throw new Error(`Crafter.${what}() did not return a string`);
    return out;
  };
  return {
    icon: (name, size) => call(icon, [name, size], 'icon'),
    icons: strings(crafter['icons'], 'icons'),
    grain: (name, width) => call(grain, [name, width], 'grain'),
    grains: strings(crafter['grains'], 'grains'),
    mark: (name, label) => call(mark, [name, label], 'mark'),
    marks: markTable(crafter['marks']),
  };
}
