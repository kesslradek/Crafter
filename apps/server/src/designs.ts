/**
 * Designs, their draft revision and their model file (roadmap V1.1, FR-02): the commands
 * `createDesign` and `attachModel`, and the design reads.
 *
 * Every command finds the design's draft revision itself and refuses when there is none
 * (guidelines 8, rule 4); the database triggers refuse again if that check is ever bypassed. Each
 * command runs in one transaction. File moves that belong to a command happen inside that
 * transaction's callback, last, so a failed move rolls the rows back.
 */
import { constants as fsConstants } from 'node:fs';
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { modelBackupFileName, modelBackupsToRemove } from '@crafter/bridge';
import {
  and,
  asc,
  desc,
  design,
  eq,
  parameter,
  revision,
  ulid,
  type CrafterWriter,
  type Library,
} from '@crafter/schema';
import {
  parameterValueOf,
  previousParametersFileName,
  readPreviousParameters,
  type PreviousParameters,
} from './parameter-values.ts';
import type {
  ApiFailure,
  AttachModelResponse,
  DesignDetail,
  DesignList,
  DesignSummary,
  ModelState,
  RevisionSummary,
} from '@crafter/schema/api';
import {
  designFolderPath,
  designPaths,
  isFreecadModel,
  sha256Of,
  sha256OfFile,
  type DesignPaths,
} from './design-files.ts';

/** An expected failure of a command or a read. The route turns `reason` into the HTTP status. */
export type Failure = { readonly ok: false } & Omit<ApiFailure, 'ok'>;

export const failure = (
  reason: ApiFailure['reason'],
  message: string,
  extra: Partial<ApiFailure> = {},
): Failure => ({
  ok: false,
  reason,
  message,
  ...extra,
});

export type DesignRow = typeof design.$inferSelect;
export type RevisionRow = typeof revision.$inferSelect;

export function findDesign(db: CrafterWriter, code: string): DesignRow | undefined {
  return db.select().from(design).where(eq(design.code, code)).get();
}

/** The design named in a request, or the typed 404. */
export function requireDesign(db: CrafterWriter, code: string): { ok: true; design: DesignRow } | Failure {
  const row = findDesign(db, code);
  if (row === undefined) return failure('design-not-found', `There is no design ${code}.`);
  return { ok: true, design: row };
}

export function latestRevision(db: CrafterWriter, designId: string): RevisionRow | undefined {
  return db
    .select()
    .from(revision)
    .where(eq(revision.designId, designId))
    .orderBy(desc(revision.number))
    .limit(1)
    .get();
}

/**
 * The command layer's half of "a released revision is read-only": the design's draft revision,
 * or a refusal naming the latest revision's status.
 */
export function requireDraft(
  db: CrafterWriter,
  row: DesignRow,
): { ok: true; revision: RevisionRow } | Failure {
  const draft = db
    .select()
    .from(revision)
    .where(and(eq(revision.designId, row.id), eq(revision.status, 'draft')))
    .get();
  if (draft !== undefined) return { ok: true, revision: draft };
  const latest = latestRevision(db, row.id);
  return failure(
    'revision-not-draft',
    latest === undefined
      ? `${row.code} has no revision to change.`
      : `${row.code} has no draft revision: revision ${latest.number} is ${latest.status}, and a ${latest.status} revision cannot be changed.`,
  );
}

/** Starts a draft revision for a design, numbered after its latest. Refuses a second draft (guidelines 8.1). */
export function createDraftRevision(
  db: CrafterWriter,
  designId: string,
  now: Date,
): { ok: true; revision: RevisionRow } | Failure {
  const existing = db
    .select({ number: revision.number })
    .from(revision)
    .where(and(eq(revision.designId, designId), eq(revision.status, 'draft')))
    .get();
  if (existing !== undefined) {
    return failure('draft-exists', `The design already has a draft revision, number ${existing.number}.`);
  }
  const number = (latestRevision(db, designId)?.number ?? 0) + 1;
  const row = db
    .insert(revision)
    .values({ id: ulid(), designId, number, status: 'draft', createdAt: now.toISOString() })
    .returning()
    .get();
  return { ok: true, revision: row };
}

/** Where the model file stands against the revision; see `modelStates` in `@crafter/schema/api`. */
export function modelStateOf(fileSha256: string | null, row: RevisionRow | undefined): ModelState {
  if (fileSha256 === null) return 'none';
  if (row === undefined || row.modelSha256 === null) return 'not-imported';
  if (fileSha256 !== row.modelSha256) return 'changed-since-import';
  return row.freecadVersion === null ? 'not-imported' : 'imported';
}

function revisionSummary(row: RevisionRow): RevisionSummary {
  return {
    number: row.number,
    status: row.status,
    modelSha256: row.modelSha256,
    freecadVersion: row.freecadVersion,
    importedAt: row.importedAt,
    createdAt: row.createdAt,
  };
}

function designSummary(library: Library, row: DesignRow): DesignSummary {
  const draft = library.db
    .select({ number: revision.number })
    .from(revision)
    .where(and(eq(revision.designId, row.id), eq(revision.status, 'draft')))
    .get();
  return {
    code: row.code,
    name: row.name,
    intendedUse: row.intendedUse,
    folderPath: row.folderPath,
    createdAt: row.createdAt,
    draftNumber: draft?.number ?? null,
    hasModel: existsSync(designPaths(library.folderPath, row.folderPath).model),
  };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** `GET /api/designs`. */
export function listDesigns(library: Library): DesignList {
  const rows = library.db.select().from(design).orderBy(asc(design.code)).all();
  return { ok: true, designs: rows.map((row) => designSummary(library, row)) };
}

/** `GET /api/designs/:code`. Hashes the model file, so the state is never stale. */
export function readDesign(library: Library, code: string): DesignDetail | Failure {
  const found = requireDesign(library.db, code);
  if (!found.ok) return found;
  const row = found.design;
  const draft = library.db
    .select()
    .from(revision)
    .where(and(eq(revision.designId, row.id), eq(revision.status, 'draft')))
    .get();
  const fileSha256 = sha256OfFile(designPaths(library.folderPath, row.folderPath).model);
  const parameters =
    draft === undefined
      ? []
      : library.db
          .select()
          .from(parameter)
          .where(eq(parameter.revisionId, draft.id))
          .orderBy(asc(parameter.name))
          .all()
          .map((cell) => ({ name: cell.name, comment: cell.comment, ...parameterValueOf(cell) }));
  return {
    ok: true,
    design: {
      ...designSummary(library, row),
      roomConditions: row.roomConditions,
      targetMoistureContentPct: row.targetMoistureContentPct,
    },
    draft: draft === undefined ? null : revisionSummary(draft),
    parameters,
    model: { state: modelStateOf(fileSha256, draft ?? latestRevision(library.db, row.id)), fileSha256 },
  };
}

// ---------------------------------------------------------------------------
// createDesign
// ---------------------------------------------------------------------------

export interface CreateDesignInput {
  readonly code: string;
  readonly name: string;
  readonly intendedUse: string | null;
}

/** `createDesign`: the design, its first draft revision and its folder, in one transaction. */
export function createDesign(library: Library, input: CreateDesignInput, now: Date): DesignDetail | Failure {
  const folderPath = designFolderPath(input.code, input.name);
  const folder = designPaths(library.folderPath, folderPath).folder;
  const result = library.db.transaction((tx): { ok: true } | Failure => {
    if (findDesign(tx, input.code) !== undefined) {
      return failure(
        'design-code-taken',
        `Another design already has the code ${input.code}. Choose another code.`,
      );
    }
    if (existsSync(folder)) {
      return failure(
        'design-folder-exists',
        `The folder ${folderPath} already exists in the library, but no design owns it. Move it out of the library, or choose another code.`,
      );
    }
    const row = tx
      .insert(design)
      .values({
        id: ulid(),
        code: input.code,
        name: input.name,
        intendedUse: input.intendedUse,
        folderPath,
        createdAt: now.toISOString(),
      })
      .returning()
      .get();
    const draft = createDraftRevision(tx, row.id, now);
    // A new design has no revision, so this cannot refuse; if it does, roll the design back.
    if (!draft.ok) throw new Error(`A new design already had a draft: ${draft.message}`);
    mkdirSync(folder, { recursive: true });
    return { ok: true };
  });
  if (!result.ok) return result;
  return readDesign(library, input.code);
}

// ---------------------------------------------------------------------------
// updateDesignDetails (D21, FR-02)
// ---------------------------------------------------------------------------

export interface UpdateDesignDetailsInput {
  readonly designCode: string;
  readonly intendedUse: string | null;
  readonly roomConditions: string | null;
  readonly targetMoistureContentPct: number | null;
}

/**
 * `updateDesignDetails` (D21): the intended use, the room conditions and the target moisture
 * content, set together. Refused when the design has no draft: these are printed with a revision,
 * so they change only while one is open. One transaction.
 */
export function updateDesignDetails(
  library: Library,
  input: UpdateDesignDetailsInput,
): DesignDetail | Failure {
  const result = library.db.transaction((tx): { ok: true } | Failure => {
    const found = requireDesign(tx, input.designCode);
    if (!found.ok) return found;
    const draft = requireDraft(tx, found.design);
    if (!draft.ok) return draft;
    tx.update(design)
      .set({
        intendedUse: input.intendedUse,
        roomConditions: input.roomConditions,
        targetMoistureContentPct: input.targetMoistureContentPct,
      })
      .where(eq(design.id, found.design.id))
      .run();
    return { ok: true };
  });
  if (!result.ok) return result;
  return readDesign(library, input.designCode);
}

// ---------------------------------------------------------------------------
// attachModel
// ---------------------------------------------------------------------------

/**
 * The revision's model becomes the file with this hash. The parameter cache described the old
 * file and is tied to its hash by a foreign key, so it goes first (schema README); `freecadVersion`
 * and `importedAt` are cleared because the new file has not been imported. Exported so a test can call it without
 * the command layer's draft check and see the trigger refuse.
 */
export function recordAttachedModel(db: CrafterWriter, revisionId: string, modelSha256: string): void {
  db.delete(parameter).where(eq(parameter.revisionId, revisionId)).run();
  db.update(revision)
    .set({ modelSha256, freecadVersion: null, importedAt: null })
    .where(eq(revision.id, revisionId))
    .run();
}

/**
 * Keeps the model about to be replaced in `model/backup/`, named and limited as the bridge's
 * `stamp` does (`modelBackupFileName`, guidelines 5.2), so one rotation covers both writers.
 */
function keepModelBackup(paths: DesignPaths, now: Date): string {
  mkdirSync(paths.modelBackups, { recursive: true });
  const modelFileName = path.basename(paths.model);
  for (let n = 1; ; n += 1) {
    const target = path.join(paths.modelBackups, modelBackupFileName(modelFileName, now, n));
    try {
      copyFileSync(paths.model, target, fsConstants.COPYFILE_EXCL);
      return target;
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') continue;
      throw error;
    }
  }
}

/** Deletes the backups of the model beyond the last five; other files in `backup/` are never touched. */
function rotateModelBackups(paths: DesignPaths): void {
  if (!existsSync(paths.modelBackups)) return;
  const names = readdirSync(paths.modelBackups);
  for (const name of modelBackupsToRemove(names, path.basename(paths.model))) {
    rmSync(path.join(paths.modelBackups, name), { force: true });
  }
}

export interface AttachModelInput {
  readonly designCode: string;
  readonly bytes: Uint8Array;
}

/**
 * `attachModel`: the uploaded `.FCStd` becomes the design's working model. The bytes are written
 * beside the model first; then, in one transaction, the draft revision records the new hash, the
 * model it replaces is copied into `model/backup/` (the bridge's naming, the last five kept), the
 * derived cache of the old model is deleted, and the new file is renamed into place. Attaching
 * the file that is already there changes nothing.
 */
export function attachModel(
  library: Library,
  input: AttachModelInput,
  now: Date,
  busy: (design: DesignRow) => Failure | null = () => null,
): AttachModelResponse | Failure {
  const found = requireDesign(library.db, input.designCode);
  if (!found.ok) return found;
  const row = found.design;
  if (!isFreecadModel(input.bytes)) {
    return failure(
      'not-a-freecad-model',
      'The file is not a FreeCAD model: a .FCStd file is a zip archive holding Document.xml. Choose the .FCStd file saved by FreeCAD.',
    );
  }
  const refusal = busy(row);
  if (refusal !== null) return refusal;
  const paths = designPaths(library.folderPath, row.folderPath);
  const modelSha256 = sha256Of(input.bytes);
  const relative = (file: string) => path.relative(library.folderPath, file).split(path.sep).join('/');

  mkdirSync(paths.modelFolder, { recursive: true });
  const upload = path.join(paths.modelFolder, `.upload-${ulid()}.tmp`);
  writeFileSync(upload, input.bytes, { flush: true });
  const kept: { backup: string | null } = { backup: null };
  try {
    const result = library.db.transaction((tx): AttachModelResponse | Failure => {
      const draft = requireDraft(tx, row);
      if (!draft.ok) return draft;
      const previousSha256 = sha256OfFile(paths.model);
      const answer = {
        ok: true as const,
        designCode: row.code,
        modelSha256,
        byteCount: input.bytes.byteLength,
      };
      if (previousSha256 === modelSha256 && draft.revision.modelSha256 === modelSha256) {
        return { ...answer, replacedModelPath: null };
      }
      // The parameters of the last import, so the new file's first import can say what changed:
      // the rows, or, when the replaced file was never imported, what the attach before it kept.
      const rows = tx
        .select({
          name: parameter.name,
          valueMm: parameter.valueMm,
          valueDeg: parameter.valueDeg,
          valueNumber: parameter.valueNumber,
          comment: parameter.comment,
        })
        .from(parameter)
        .where(eq(parameter.revisionId, draft.revision.id))
        .all();
      const earlier = rows.length === 0 ? readPreviousParameters(paths.derived) : null;
      const keptParameters: PreviousParameters | null =
        rows.length > 0 && draft.revision.modelSha256 !== null
          ? { importedSha256: draft.revision.modelSha256, attachedSha256: modelSha256, parameters: rows }
          : earlier === null
            ? null
            : { ...earlier, attachedSha256: modelSha256 };
      recordAttachedModel(tx, draft.revision.id, modelSha256);
      kept.backup = previousSha256 === null ? null : keepModelBackup(paths, now);
      rmSync(paths.derived, { recursive: true, force: true });
      if (keptParameters !== null) {
        mkdirSync(paths.derived, { recursive: true });
        writeFileSync(path.join(paths.derived, previousParametersFileName), JSON.stringify(keptParameters));
      }
      renameSync(upload, paths.model);
      return { ...answer, replacedModelPath: kept.backup === null ? null : relative(kept.backup) };
    });
    // Only after the swap: a failed attach deletes no backup.
    if (result.ok && result.replacedModelPath !== null) rotateModelBackups(paths);
    return result;
  } catch (error) {
    // The model was not replaced, so the copy of it is not a backup of anything.
    if (kept.backup !== null) rmSync(kept.backup, { force: true });
    throw error;
  } finally {
    rmSync(upload, { force: true });
  }
}
