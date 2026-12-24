// Regenerates the files in src/generated/ from the design-system snapshot, and checks
// that the snapshot's own tokens.css still matches its tokens.json.
//
//   node packages/ui/scripts/generate.ts          write the generated files
//   node packages/ui/scripts/generate.ts --check  write nothing; exit 1 if anything is stale
//
// Runs directly on Node 26 (type stripping); no dependency.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { iconsModule, type IconFile } from './icons.ts';
import { readTokens, tokensCss, typeCss } from './tokens.ts';

export const packageDir = join(import.meta.dirname, '..');
export const repoRoot = join(packageDir, '..', '..');
export const snapshotDir = join(packageDir, 'design-system');
export const generatedDir = join(packageDir, 'src', 'generated');
const iconsDir = join(snapshotDir, 'assets', 'Icons');

export const readText = (path: string): string => readFileSync(path, 'utf8');

export function readIconFiles(): IconFile[] {
  return readdirSync(iconsDir)
    .filter((f) => f.endsWith('.svg'))
    .map((f) => ({ name: f.slice(0, -'.svg'.length), svg: readText(join(iconsDir, f)) }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export function readIconOrder(): string[] {
  const order: unknown = JSON.parse(readText(join(iconsDir, 'order.json')));
  if (!Array.isArray(order) || !order.every((n) => typeof n === 'string')) {
    throw new Error('assets/Icons/order.json is not a list of names');
  }
  return order;
}

export const snapshotTokens = () => readTokens(JSON.parse(readText(join(snapshotDir, 'tokens.json'))));

/** Every generated file, with the content it must have. */
export function expectedFiles(): { path: string; content: string }[] {
  const tokens = snapshotTokens();
  return [
    { path: join(generatedDir, 'icons.tsx'), content: iconsModule(readIconFiles(), readIconOrder()) },
    { path: join(generatedDir, 'type.css'), content: typeCss(tokens) },
  ];
}

function main(check: boolean): number {
  let failed = false;
  const tokensFromJson = tokensCss(snapshotTokens());
  if (tokensFromJson !== readText(join(snapshotDir, 'tokens.css'))) {
    console.error(
      'design-system/tokens.css does not match design-system/tokens.json. The snapshot disagrees with ' +
        'itself; replace it from the master rather than editing it (see design-system/SNAPSHOT.md).',
    );
    failed = true;
  }
  for (const file of expectedFiles()) {
    const current = existsSync(file.path) ? readText(file.path) : undefined;
    if (current === file.content) continue;
    if (check) {
      console.error(`${file.path} is out of date. Run: pnpm --filter @crafter/ui generate`);
      failed = true;
    } else {
      writeFileSync(file.path, file.content);
      console.log(`Wrote ${file.path}`);
    }
  }
  return failed ? 1 : 0;
}

if (import.meta.main) process.exitCode = main(process.argv.includes('--check'));
