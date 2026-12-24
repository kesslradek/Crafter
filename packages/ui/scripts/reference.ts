// Runs the design system's reference script (components/bundle.js) in an isolated
// context, so tests can compare against what it actually produces.

import { runInNewContext } from 'node:vm';

export type Reference = {
  /** `Crafter.icon(name, size)`: the `<svg>` markup, or "" for an unknown name. */
  icon(name: string, size?: number): string;
  /** `Crafter.icons`: name to inner drawing. */
  icons: Readonly<Record<string, string>>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Evaluates bundle.js against an empty `window` and returns what it put on `window.Crafter`. */
export function loadReference(bundleJs: string): Reference {
  const window: Record<string, unknown> = {};
  runInNewContext(bundleJs, { window });
  const crafter = window['Crafter'];
  if (!isRecord(crafter)) throw new Error('bundle.js did not define window.Crafter');
  const { icon, icons } = crafter;
  if (typeof icon !== 'function' || !isRecord(icons)) throw new Error('window.Crafter lacks icon() or icons');
  const table: Record<string, string> = {};
  for (const [name, inner] of Object.entries(icons)) {
    if (typeof inner !== 'string') throw new Error(`Crafter.icons.${name} is not a string`);
    table[name] = inner;
  }
  return {
    icon(name, size) {
      const out: unknown = Reflect.apply(icon, crafter, [name, size]);
      if (typeof out !== 'string') throw new Error('Crafter.icon() did not return a string');
      return out;
    },
    icons: table,
  };
}
