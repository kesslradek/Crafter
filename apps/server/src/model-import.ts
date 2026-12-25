/**
 * `importModel` (roadmap V1.2, FR-61): runs the bridge's `import` on a design's model and keeps
 * what it found. It sets the draft revision's model hash and FreeCAD version and rebuilds the
 * `parameter` cache, and reports which parameters changed. It writes no part: what the import
 * found is the input to reconciliation (`reconcile.ts`), computed on every read. When the model's
 * bytes differ from the last import it first rolls the parts' stored geometry forward (D11,
 * `rollStoredGeometryForward`).
 *
 * The job writes into a staging folder inside `derived/`; only an import that is accepted moves
 * `geometry.json` and `parts.glb` into `derived/`, inside the transaction that records it. So
 * `derived/` always describes the revision's model, or nothing.
 *
 * One import at a time per design: a second call while one runs shares its result. A command that
 * writes the model (`reconcile-commands.ts`) holds the design for its whole run through `exclusive`;
 * meanwhile an import, an attach or another such command is refused (`design-busy`), and the
 * command runs its own import with `stageImport` and `acceptImport`.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  geometryFileName,
  geometrySchema,
  type DuplicateId,
  type Geometry,
  type ImportInput,
  type ImportOutcome,
} from '@crafter/bridge';
import { eq, parameter, revision, ulid, type CrafterWriter, type Library } from '@crafter/schema';
import type {
  BridgeImportFailureReason,
  ImportModelResponse,
  ParameterChange,
  ParameterValue,
} from '@crafter/schema/api';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';
import { designPaths, sha256OfFile, type DesignPaths } from './design-files.ts';
import {
  failure,
  requireDesign,
  requireDraft,
  type DesignRow,
  type Failure,
  type RevisionRow,
} from './designs.ts';
import {
  parameterValueOf,
  previousParametersFileName,
  readPreviousParameters,
  type ParameterRow,
} from './parameter-values.ts';
import { rollStoredGeometryForward } from './part-geometry.ts';

/** What the import needs from the bridge; tests pass a stand-in. */
export type ImportModel = (input: ImportInput) => Promise<ImportOutcome>;

/** Written into `derived/` when an import stops on duplicated IDs, since then no `geometry.json` is. */
export const importStopFileName = 'import-stop.json';

export const importStopSchema = z.object({
  importStopSchemaVersion: z.literal(1),
  /** The model file the stop was found in. A stop for another file is out of date. */
  modelSha256: z.string(),
  duplicates: z.array(z.object({ crafterId: z.string(), objectNames: z.array(z.string()) })),
});
export type ImportStop = z.infer<typeof importStopSchema>;

/** The HTTP status of a bridge failure: the model's fault is 422, the bridge's or FreeCAD's 502. */
export function statusOfBridgeFailure(reason: BridgeImportFailureReason): ContentfulStatusCode {
  switch (reason) {
    case 'model-not-found':
    case 'model-unreadable':
    case 'duplicate-ids':
    case 'model-changed':
      return 422;
    case 'freecad-not-found':
    case 'timeout':
    case 'no-result-file':
    case 'invalid-result':
    case 'version-mismatch':
    case 'script-error':
    case 'unexpected-exit':
    case 'invalid-input':
      return 502;
  }
}

export type ImportResult = ImportModelResponse | (Failure & { readonly status?: ContentfulStatusCode });

/** `26.3.0` from FreeCAD's `App.Version()` list. */
export const freecadVersionOf = (version: readonly string[]): string => version.slice(0, 3).join('.');

type GeometryParameter = Extract<ImportOutcome, { ok: true }>['geometry']['parameters'][number];

/**
 * The `parameter` rows for the sheet, or the first cell no column can hold. FreeCAD's internal
 * units are `mm` and `deg` for what `Params` should hold; a unit of area, volume, mass or time,
 * and a text cell (no value), have no column.
 */
export function parameterRowsOf(
  parameters: readonly GeometryParameter[],
): { ok: true; rows: ParameterRow[] } | (Failure & { status: ContentfulStatusCode }) {
  const rows: ParameterRow[] = [];
  for (const cell of parameters) {
    const base = {
      name: cell.alias,
      comment: cell.comment,
      valueMm: null,
      valueDeg: null,
      valueNumber: null,
    };
    if (cell.value === null) {
      return {
        ...failure(
          'unsupported-parameter',
          `The parameter ${cell.alias} (cell ${cell.cell} of Params) holds no number. Crafter keeps numbers in millimetres, degrees or without a unit: change the cell in FreeCAD and import again.`,
          { parameterName: cell.alias },
        ),
        status: 422,
      };
    }
    if (cell.unit === 'mm') rows.push({ ...base, valueMm: cell.value });
    else if (cell.unit === 'deg') rows.push({ ...base, valueDeg: cell.value });
    else if (cell.unit === null) rows.push({ ...base, valueNumber: cell.value });
    else {
      return {
        ...failure(
          'unsupported-parameter',
          `The parameter ${cell.alias} (cell ${cell.cell} of Params) is in ${cell.unit}. Crafter keeps parameters in millimetres, degrees or without a unit: change the cell in FreeCAD and import again.`,
          { parameterName: cell.alias },
        ),
        status: 422,
      };
    }
  }
  return { ok: true, rows };
}

const sameValue = (a: ParameterValue, b: ParameterValue) => a.value === b.value && a.unit === b.unit;

/** Which parameters differ between the rows about to be replaced and the new ones, by name. */
export function parameterChanges(
  before: readonly ParameterRow[],
  after: readonly ParameterRow[],
): ParameterChange[] {
  const old = new Map(before.map((row) => [row.name, parameterValueOf(row)]));
  const next = new Map(after.map((row) => [row.name, parameterValueOf(row)]));
  const changes: ParameterChange[] = [];
  for (const row of after) {
    const was = old.get(row.name) ?? null;
    const now = parameterValueOf(row);
    if (was === null || !sameValue(was, now)) changes.push({ name: row.name, before: was, after: now });
  }
  for (const row of before) {
    if (!next.has(row.name)) changes.push({ name: row.name, before: parameterValueOf(row), after: null });
  }
  return changes;
}

/**
 * Records an accepted import on the draft revision: delete the old parameter rows, set the new
 * hash, insert the new rows (the composite foreign key allows no other order). Exported so a test
 * can call it past the command layer's draft check and see the trigger refuse.
 */
export function recordImport(
  db: CrafterWriter,
  revisionId: string,
  modelSha256: string,
  freecadVersion: string,
  rows: readonly ParameterRow[],
  importedAt: Date,
): void {
  db.delete(parameter).where(eq(parameter.revisionId, revisionId)).run();
  db.update(revision)
    .set({ modelSha256, freecadVersion, importedAt: importedAt.toISOString() })
    .where(eq(revision.id, revisionId))
    .run();
  for (const row of rows) {
    db.insert(parameter)
      .values({ id: ulid(), revisionId, modelSha256, ...row })
      .run();
  }
}

function writeImportStop(derivedFolder: string, stop: ImportStop): void {
  mkdirSync(derivedFolder, { recursive: true });
  const target = path.join(derivedFolder, importStopFileName);
  const partial = `${target}.partial`;
  writeFileSync(partial, `${JSON.stringify(stop, null, 2)}\n`);
  renameSync(partial, target);
}

/** An import the bridge finished, still in its staging folder: nothing is recorded yet. */
export interface StagedImport {
  readonly geometry: Geometry;
  readonly rows: readonly ParameterRow[];
  readonly freecadVersion: string;
  /** `geometry.json` and `parts.glb` in the staging folder, moved into `derived/` by `moveIntoDerived`. */
  readonly files: readonly string[];
}

export type StageResult = { readonly ok: true; readonly staged: StagedImport } | ImportFailureResult;
export type ImportFailureResult = Failure & { readonly status?: ContentfulStatusCode };

/**
 * Runs the bridge's `import` on the design's model into a staging folder inside `derived/`, hands
 * the result to `use` (which runs synchronously, so it can record it in one transaction), and
 * removes the staging folder however `use` ends. A stop on duplicated IDs writes
 * `derived/import-stop.json` before `use` sees it.
 */
export async function stageImport<T>(
  options: { readonly importModel: ImportModel; readonly timeoutMs?: number | undefined },
  paths: DesignPaths,
  use: (result: StageResult) => T,
): Promise<T> {
  const sha256Before = sha256OfFile(paths.model);
  if (sha256Before === null) {
    return use(failure('no-model', 'The design has no model to import. Attach its .FCStd file first.'));
  }
  const staging = path.join(paths.derived, `.import-${ulid()}`);
  try {
    const outcome = await options.importModel({
      modelPath: paths.model,
      outputDir: staging,
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    });
    if (!outcome.ok) {
      // Assigning the bridge's reason to the API's closed set: a new bridge reason fails to compile here.
      const bridgeReason: BridgeImportFailureReason = outcome.reason;
      const duplicates: DuplicateId[] | null =
        outcome.reason === 'duplicate-ids'
          ? outcome.duplicates.map((d) => ({ crafterId: d.crafterId, objectNames: [...d.objectNames] }))
          : null;
      if (duplicates !== null) {
        writeImportStop(paths.derived, {
          importStopSchemaVersion: 1,
          modelSha256: sha256Before,
          duplicates,
        });
      }
      return use({
        ...failure('import-failed', outcome.message, {
          bridgeReason,
          ...(duplicates === null ? {} : { duplicates }),
        }),
        status: statusOfBridgeFailure(bridgeReason),
      });
    }
    const { geometry } = outcome;
    const rows = parameterRowsOf(geometry.parameters);
    if (!rows.ok) return use(rows);
    return use({
      ok: true,
      staged: {
        geometry,
        rows: rows.rows,
        freecadVersion: freecadVersionOf(geometry.freecad.version),
        files: [outcome.geometryPath, outcome.glbPath],
      },
    });
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

/** The `geometry.json` in `derived/` when it is the output of the revision's last recorded import; else null. */
export function lastRecordedImport(paths: DesignPaths, draft: RevisionRow): Geometry | null {
  if (draft.modelSha256 === null || draft.freecadVersion === null) return null;
  const file = path.join(paths.derived, geometryFileName);
  if (!existsSync(file)) return null;
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  const parsed = geometrySchema.safeParse(json);
  return parsed.success && parsed.data.model.sha256 === draft.modelSha256 ? parsed.data : null;
}

/** What recording a staged import changed. */
export interface AcceptedImport {
  readonly isModelUnchanged: boolean;
  readonly parameterChanges: ParameterChange[];
}

/**
 * Records a staged import on the draft revision, inside the caller's transaction: the parameter
 * comparison, the new hash, version, import time (`now`) and parameter rows. Writes nothing when
 * the bytes are the ones last imported (only a new FreeCAD version is noted), so the import time
 * stays the time those bytes were first read.
 *
 * `rollGeometryForward` is D11: an import the owner asked for, of changed bytes, first rolls every
 * part's stored geometry forward to what the previous import found (`rollStoredGeometryForward`).
 * A command's own import after a stamp passes false: a stamp changes no geometry, and rolling
 * forward then would hide the changes the owner has not yet seen.
 */
export function acceptImport(
  tx: CrafterWriter,
  draft: RevisionRow,
  staged: StagedImport,
  options: { readonly paths: DesignPaths; readonly rollGeometryForward: boolean; readonly now: Date },
): AcceptedImport {
  const modelSha256 = staged.geometry.model.sha256;
  const before = tx
    .select({
      name: parameter.name,
      valueMm: parameter.valueMm,
      valueDeg: parameter.valueDeg,
      valueNumber: parameter.valueNumber,
      comment: parameter.comment,
    })
    .from(parameter)
    .where(eq(parameter.revisionId, draft.id))
    .all();
  const isModelUnchanged = draft.modelSha256 === modelSha256 && draft.freecadVersion !== null;
  if (isModelUnchanged) {
    if (draft.freecadVersion !== staged.freecadVersion) {
      tx.update(revision)
        .set({ freecadVersion: staged.freecadVersion })
        .where(eq(revision.id, draft.id))
        .run();
    }
    return { isModelUnchanged, parameterChanges: [] };
  }
  if (options.rollGeometryForward) {
    const previous = lastRecordedImport(options.paths, draft);
    if (previous !== null) rollStoredGeometryForward(tx, draft.id, previous, options.now);
  }
  // The first import after a new file was attached has no rows to compare with: attaching
  // deleted them. It compares with the last import of the file it replaced, which the attach kept.
  const kept = before.length === 0 ? readPreviousParameters(options.paths.derived) : null;
  const changes = parameterChanges(
    kept !== null && kept.attachedSha256 === draft.modelSha256 ? kept.parameters : before,
    staged.rows,
  );
  recordImport(tx, draft.id, modelSha256, staged.freecadVersion, staged.rows, options.now);
  return { isModelUnchanged, parameterChanges: changes };
}

/**
 * Moves a staged import's files into `derived/` and removes a stop file. The last step of the
 * transaction that records the import: if anything before it throws, `derived/` is untouched.
 */
export function moveIntoDerived(staged: StagedImport, paths: DesignPaths): void {
  for (const file of staged.files) {
    renameSync(file, path.join(paths.derived, path.basename(file)));
  }
  rmSync(path.join(paths.derived, importStopFileName), { force: true });
  rmSync(path.join(paths.derived, previousParametersFileName), { force: true });
}

export interface ModelImports {
  /** Runs `import` for the design, or joins the run already going. Refused while a command holds the design. */
  run(designCode: string): Promise<ImportResult>;
  /** Whether an import of the design (by id) is running. */
  isImporting(designId: string): boolean;
  /** Whether a command that writes the model holds the design (by id). */
  isHeld(designId: string): boolean;
  /**
   * Runs a command that writes the design's model, holding the design until it ends: no import,
   * attach or other such command runs meanwhile. Refused, without running `work`, while an import
   * runs (`import-running`) or another command holds the design (`design-busy`).
   */
  exclusive<T>(design: DesignRow, work: () => Promise<T>): Promise<T | Failure>;
  /** The bridge's `import`, for a command holding the design (`stageImport`). */
  readonly importModel: ImportModel;
  readonly timeoutMs: number | undefined;
  /** Resolves when no import and no command is running. Never rejects. */
  settle(): Promise<void>;
}

/** The refusal while a command holds the design. */
export const designBusy = (code: string): Failure =>
  failure(
    'design-busy',
    `Crafter is writing the model of ${code} (a stamp, then an import). Try again when that has finished.`,
  );

export function createModelImports(options: {
  readonly library: Library;
  readonly importModel: ImportModel;
  readonly timeoutMs?: number;
  /** The server's clock, for the geometry D11 records. Default: the system clock. */
  readonly now?: () => Date;
}): ModelImports {
  const { library } = options;
  const now = options.now ?? (() => new Date());
  const running = new Map<string, Promise<ImportResult>>();
  const held = new Map<string, Promise<unknown>>();

  const runOnce = (designCode: string, folderPath: string): Promise<ImportResult> => {
    const paths = designPaths(library.folderPath, folderPath);
    return stageImport(options, paths, (result): ImportResult => {
      if (!result.ok) {
        return result.reason === 'no-model'
          ? failure('no-model', `${designCode} has no model to import. Attach its .FCStd file first.`)
          : result;
      }
      const { staged } = result;
      return library.db.transaction((tx): ImportResult => {
        const designRow = requireDesign(tx, designCode);
        if (!designRow.ok) return designRow;
        const draft = requireDraft(tx, designRow.design);
        if (!draft.ok) return draft;
        const accepted = acceptImport(tx, draft.revision, staged, {
          paths,
          rollGeometryForward: true,
          now: now(),
        });
        moveIntoDerived(staged, paths);
        return {
          ok: true,
          designCode,
          modelSha256: staged.geometry.model.sha256,
          freecadVersion: staged.freecadVersion,
          isModelUnchanged: accepted.isModelUnchanged,
          partCount: staged.geometry.parts.length,
          unlinkedSolidCount: staged.geometry.unlinkedSolids.length,
          parameterChanges: accepted.parameterChanges,
        };
      });
    });
  };

  return {
    run(designCode) {
      const found = requireDesign(library.db, designCode);
      if (!found.ok) return Promise.resolve(found);
      const { design } = found;
      // Refuse a non-draft before starting FreeCAD; the transaction checks again.
      const draft = requireDraft(library.db, design);
      if (!draft.ok) return Promise.resolve(draft);
      if (held.has(design.id)) return Promise.resolve(designBusy(design.code));
      const existing = running.get(design.id);
      if (existing !== undefined) return existing;
      const started = runOnce(design.code, design.folderPath).finally(() => {
        running.delete(design.id);
      });
      running.set(design.id, started);
      return started;
    },
    isImporting: (designId) => running.has(designId),
    isHeld: (designId) => held.has(designId),
    exclusive(design, work) {
      if (running.has(design.id)) {
        return Promise.resolve(
          failure(
            'import-running',
            `${design.code} is being imported. Try again when the import has finished.`,
          ),
        );
      }
      if (held.has(design.id)) return Promise.resolve(designBusy(design.code));
      // Set synchronously, before anything awaits, so a second call sees it.
      const started = work().finally(() => {
        held.delete(design.id);
      });
      held.set(design.id, started);
      return started;
    },
    importModel: options.importModel,
    timeoutMs: options.timeoutMs,
    async settle() {
      await Promise.allSettled([...running.values(), ...held.values()]);
    },
  };
}
