/**
 * A design's folder inside the library (guidelines 5.2) and the files the server keeps there.
 * Paths in the database are relative to the library; everything here turns them into absolute
 * paths for one library folder.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { backupFolderName } from '@crafter/bridge';

/** Longest slug kept in a folder name, so paths stay short. */
const maxSlugLength = 40;

/**
 * A folder-name slug of a design name: lower-case ASCII letters and digits joined by single
 * hyphens. Accents are dropped (`Lustr dubový` gives `lustr-dubovy`); anything else separates.
 */
export function slugOf(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.slice(0, maxSlugLength).replace(/-+$/, '');
}

/**
 * The design's folder, relative to the library: `designs/HX-001-hex-pendant`, or
 * `designs/HX-001` when the name has nothing to slug. Fixed at creation (see the README).
 */
export function designFolderPath(code: string, name: string): string {
  const slug = slugOf(name);
  return `designs/${slug === '' ? code : `${code}-${slug}`}`;
}

/** The name of every design's working model, in its `model/` folder (guidelines 5.2). */
export const modelFileName = 'model.FCStd';

export interface DesignPaths {
  readonly folder: string;
  readonly modelFolder: string;
  /** The working model the owner edits in FreeCAD. */
  readonly model: string;
  /** Models replaced by `attachModel` and by the bridge's `stamp`: one naming, the last five kept. */
  readonly modelBackups: string;
  /** Rebuildable output of `import`: `geometry.json`, `parts.glb`. */
  readonly derived: string;
}

export function designPaths(libraryFolder: string, folderPath: string): DesignPaths {
  const folder = path.join(libraryFolder, ...folderPath.split('/'));
  const modelFolder = path.join(folder, 'model');
  return {
    folder,
    modelFolder,
    model: path.join(modelFolder, modelFileName),
    modelBackups: path.join(modelFolder, backupFolderName),
    derived: path.join(folder, 'derived'),
  };
}

export const sha256Of = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** SHA-256 of a file, or null when it does not exist. */
export function sha256OfFile(file: string): string | null {
  try {
    return sha256Of(readFileSync(file));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

const endOfCentralDirectory = 0x06054b50;
const centralDirectoryEntry = 0x02014b50;
/** The end record is 22 bytes plus a comment of at most 65,535. */
const maxEndRecordSearch = 22 + 0xffff;

/**
 * Whether the bytes are a zip archive whose central directory lists `Document.xml` at its top
 * level: what every `.FCStd` is. Nothing else is interpreted; whether FreeCAD can open it is for
 * the import to find out. A zip64 archive is refused: FreeCAD does not write them.
 */
export function isFreecadModel(bytes: Uint8Array): boolean {
  if (bytes.length < 22) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x04034b50) return false;
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - maxEndRecordSearch); at -= 1) {
    if (view.getUint32(at, true) === endOfCentralDirectory) {
      end = at;
      break;
    }
  }
  if (end < 0) return false;
  const entryCount = view.getUint16(end + 10, true);
  const directorySize = view.getUint32(end + 12, true);
  let at = view.getUint32(end + 16, true);
  if (at + directorySize > end) return false;
  const decoder = new TextDecoder();
  for (let entry = 0; entry < entryCount; entry += 1) {
    if (at + 46 > end || view.getUint32(at, true) !== centralDirectoryEntry) return false;
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    if (at + 46 + nameLength > end) return false;
    if (decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength)) === 'Document.xml') return true;
    at += 46 + nameLength + extraLength + commentLength;
  }
  return false;
}
