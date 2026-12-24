/**
 * Which library folder the server opens (roadmap V1, D4). The repository is public, so the path
 * never goes into it: the first that is set wins.
 *
 * 1. The environment variable `CRAFTER_LIBRARY`: an absolute path.
 * 2. `crafter.local.json` at the repository root, untracked (`.gitignore`):
 *    `{ "libraryFolder": "/absolute/path" }`.
 *
 * `CRAFTER_TEMP_LIBRARY=1` asks instead for a throwaway library, made at start and deleted at
 * stop, for the browser tests and for trying the server out. Setting it together with
 * `CRAFTER_LIBRARY` is refused, because one of the two would be silently ignored.
 *
 * Neither set: the server refuses to start and says what to set. A folder inside the repository
 * is refused too, so a real design cannot end up in a public commit.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/** The untracked file at the repository root that may name the library folder. */
export const localSettingsFileName = 'crafter.local.json';

/** The repository root, found from this file's place in it. */
export const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url));

export type LibraryLocation =
  | {
      readonly kind: 'folder';
      readonly folderPath: string;
      readonly source: 'CRAFTER_LIBRARY' | typeof localSettingsFileName;
    }
  | { readonly kind: 'temporary' };

export type LibraryLocationResult =
  | { readonly ok: true; readonly location: LibraryLocation }
  | { readonly ok: false; readonly message: string };

const localSettingsSchema = z.object({ libraryFolder: z.string().min(1) });

const howToSet =
  `Set CRAFTER_LIBRARY to the absolute path of your library folder, or write ` +
  `{ "libraryFolder": "/absolute/path/to/library" } into ${localSettingsFileName} at the repository root ` +
  `(the file is not tracked by git). The folder is created on first start if it is missing or empty. ` +
  `For a throwaway library that is deleted when the server stops, set CRAFTER_TEMP_LIBRARY=1 instead.`;

/** The real path of the deepest part of `target` that exists, with the rest appended. */
function realPathOf(target: string): string {
  const missing: string[] = [];
  let current = path.resolve(target);
  while (!existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) break;
    missing.unshift(path.basename(current));
    current = parent;
  }
  return path.join(existsSync(current) ? realpathSync(current) : current, ...missing);
}

function isInside(folder: string, root: string): boolean {
  const relative = path.relative(realPathOf(root), realPathOf(folder));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function checkFolder(
  folderPath: string,
  source: 'CRAFTER_LIBRARY' | typeof localSettingsFileName,
  repoRoot: string,
): LibraryLocationResult {
  if (!path.isAbsolute(folderPath)) {
    return {
      ok: false,
      message: `The library folder in ${source} must be an absolute path; it is "${folderPath}".`,
    };
  }
  if (isInside(folderPath, repoRoot)) {
    return {
      ok: false,
      message: `The library folder ${folderPath} (from ${source}) is inside the Crafter repository, which is public. Choose a folder outside ${repoRoot}.`,
    };
  }
  return { ok: true, location: { kind: 'folder', folderPath: path.resolve(folderPath), source } };
}

export interface LibraryLocationInput {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly repoRoot?: string;
  /** Reads a file as text, or returns null when it does not exist. */
  readonly readLocalFile?: (filePath: string) => string | null;
}

function readIfPresent(filePath: string): string | null {
  try {
    return readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

export function resolveLibraryLocation(input: LibraryLocationInput): LibraryLocationResult {
  const repoRoot = input.repoRoot ?? repositoryRoot;
  const readLocalFile = input.readLocalFile ?? readIfPresent;
  const fromEnv = input.env['CRAFTER_LIBRARY'];
  const temporary = input.env['CRAFTER_TEMP_LIBRARY'] === '1';

  if (temporary && fromEnv !== undefined && fromEnv !== '') {
    return {
      ok: false,
      message:
        'Both CRAFTER_LIBRARY and CRAFTER_TEMP_LIBRARY=1 are set. Set only one: CRAFTER_LIBRARY for your library, CRAFTER_TEMP_LIBRARY=1 for a throwaway one.',
    };
  }
  if (temporary) return { ok: true, location: { kind: 'temporary' } };
  if (fromEnv !== undefined && fromEnv !== '') return checkFolder(fromEnv, 'CRAFTER_LIBRARY', repoRoot);

  const localFile = path.join(repoRoot, localSettingsFileName);
  const text = readLocalFile(localFile);
  if (text === null) return { ok: false, message: `No library folder is set. ${howToSet}` };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, message: `${localFile} is not valid JSON. ${howToSet}` };
  }
  const parsed = localSettingsSchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, message: `${localFile} does not name "libraryFolder". ${howToSet}` };
  }
  return checkFolder(parsed.data.libraryFolder, localSettingsFileName, repoRoot);
}
