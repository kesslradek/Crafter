// Regenerates the files in src/generated/ from the design-system snapshot, and checks
// that the snapshot agrees with itself.
//
//   node packages/ui/scripts/generate.ts             write src/generated/; check the snapshot
//   node packages/ui/scripts/generate.ts --check     write nothing; exit 1 if anything is stale
//   node packages/ui/scripts/generate.ts --snapshot  write the snapshot's two derived files
//
// The snapshot's derived files are `tokens.css` (from `tokens.json`; the master ships none)
// and `assets/Icons/order.json` (from `design-system.json`, `assetGroups.Icons.order`).
// They are written only by `--snapshot`, as the last step of replacing the snapshot
// (design-system/SNAPSHOT.md); every other run only checks them.
//
// Runs directly on Node 26 (type stripping); no dependency.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { grainsModule, iconsModule, marksModule, woodsModule, type IconFile } from './icons.ts';
import { loadReference } from './reference.ts';
import { bundleTypeBlock, readTokens, tokensCss, typeBlock } from './tokens.ts';

export const packageDir = join(import.meta.dirname, '..');
export const repoRoot = join(packageDir, '..', '..');
export const snapshotDir = join(packageDir, 'design-system');
export const generatedDir = join(packageDir, 'src', 'generated');
const iconsDir = join(snapshotDir, 'assets', 'Icons');
const woodDir = join(snapshotDir, 'assets', 'Wood');
const grainDir = join(snapshotDir, 'assets', 'Grain');

export const readText = (path: string): string => readFileSync(path, 'utf8');

function readSvgFiles(dir: string): IconFile[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.svg'))
    .map((f) => ({ name: f.slice(0, -'.svg'.length), svg: readText(join(dir, f)) }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export const readIconFiles = (): IconFile[] => readSvgFiles(iconsDir);
/** The wood pictograms, `assets/Wood/<species>.svg`, named by species. */
export const readWoodFiles = (): IconFile[] => readSvgFiles(woodDir);
/** The grain swatches, `assets/Grain/<species>.svg`. */
export const readGrainFiles = (): IconFile[] => readSvgFiles(grainDir);
/** The snapshot's own bundle.js, run in isolation. */
export const snapshotReference = () => loadReference(readText(join(snapshotDir, 'components', 'bundle.js')));

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((n) => typeof n === 'string');

export function readIconOrder(): string[] {
  const order: unknown = JSON.parse(readText(join(iconsDir, 'order.json')));
  if (!isStringList(order)) throw new Error('assets/Icons/order.json is not a list of names');
  return order;
}

/** An asset order the master records: `design-system.json` → `assetGroups.<group>.order`, without `.svg`. */
export function manifestOrder(group: 'Icons' | 'Wood' | 'Grain'): string[] {
  const child = (value: unknown, key: string): unknown =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.entries(value).find(([k]) => k === key)?.[1]
      : undefined;
  const manifest: unknown = JSON.parse(readText(join(snapshotDir, 'design-system.json')));
  const order = child(child(child(manifest, 'assetGroups'), group), 'order');
  if (!isStringList(order) || !order.every((n) => n.endsWith('.svg'))) {
    throw new Error(`design-system.json: assetGroups.${group}.order is not a list of .svg file names`);
  }
  return order.map((n) => n.slice(0, -'.svg'.length));
}

export const manifestIconOrder = (): string[] => manifestOrder('Icons');

/** order.json as the previous snapshots wrote it: one line, `", "` between names, no final newline. */
export const orderJson = (names: readonly string[]): string =>
  `[${names.map((n) => JSON.stringify(n)).join(', ')}]`;

export const snapshotTokens = () => readTokens(JSON.parse(readText(join(snapshotDir, 'tokens.json'))));

/** The snapshot's files that are derived from its other files, with the content each must have. */
export function snapshotDerivedFiles(): { path: string; content: string }[] {
  return [
    { path: join(snapshotDir, 'tokens.css'), content: tokensCss(snapshotTokens()) },
    { path: join(iconsDir, 'order.json'), content: orderJson(manifestIconOrder()) },
  ];
}

/** Every generated file, with the content it must have. */
export function expectedFiles(): { path: string; content: string }[] {
  return [
    { path: join(generatedDir, 'icons.tsx'), content: iconsModule(readIconFiles(), readIconOrder()) },
    { path: join(generatedDir, 'woods.tsx'), content: woodsModule(readWoodFiles(), manifestOrder('Wood')) },
    {
      path: join(generatedDir, 'grains.tsx'),
      content: grainsModule(readGrainFiles(), manifestOrder('Grain')),
    },
    { path: join(generatedDir, 'marks.tsx'), content: marksModule(snapshotReference().marks) },
  ];
}

/** Problems in the snapshot itself: each one means replace it from the master, not edit it. */
export function snapshotProblems(): string[] {
  const problems: string[] = [];
  for (const file of snapshotDerivedFiles()) {
    const current = existsSync(file.path) ? readText(file.path) : undefined;
    if (current !== file.content) {
      problems.push(
        `${file.path} is not what the snapshot's other files give. Run: node packages/ui/scripts/generate.ts --snapshot`,
      );
    }
  }
  const bundleCss = readText(join(snapshotDir, 'components', 'bundle.css'));
  if (bundleTypeBlock(bundleCss) !== typeBlock(snapshotTokens())) {
    problems.push(
      "components/bundle.css's type styles (its :root block of --type- properties) differ from tokens.json. " +
        'The master disagrees with itself; it must be fixed there (see design-system/SNAPSHOT.md).',
    );
  }
  return problems;
}

function main(mode: 'write' | 'check' | 'snapshot'): number {
  if (mode === 'snapshot') {
    for (const file of snapshotDerivedFiles()) {
      writeFileSync(file.path, file.content);
      console.log(`Wrote ${file.path}`);
    }
  }
  let failed = false;
  for (const problem of snapshotProblems()) {
    console.error(problem);
    failed = true;
  }
  for (const file of expectedFiles()) {
    const current = existsSync(file.path) ? readText(file.path) : undefined;
    if (current === file.content) continue;
    if (mode === 'check') {
      console.error(`${file.path} is out of date. Run: pnpm --filter @crafter/ui generate`);
      failed = true;
    } else {
      writeFileSync(file.path, file.content);
      console.log(`Wrote ${file.path}`);
    }
  }
  return failed ? 1 : 0;
}

if (import.meta.main) {
  const mode = process.argv.includes('--check')
    ? 'check'
    : process.argv.includes('--snapshot')
      ? 'snapshot'
      : 'write';
  process.exitCode = main(mode);
}
