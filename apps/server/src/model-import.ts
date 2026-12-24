/**
 * `importModel` (roadmap V1.2, FR-61): runs the bridge's `import` on a design's model and keeps
 * what it found. It sets the draft revision's model hash and FreeCAD version and rebuilds the
 * `parameter` cache, and reports which parameters changed. It writes no part: what the import
 * found is the input to reconciliation (`reconcile.ts`), computed on every read.
 *
 * The job writes into a staging folder inside `derived/`; only an import that is accepted moves
 * `geometry.json` and `parts.glb` into `derived/`, inside the transaction that records it. So
 * `derived/` always describes the revision's model, or nothing.
 *
 * One import at a time per design: a second call while one runs shares its result.
 */
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DuplicateId, ImportInput, ImportOutcome } from '@crafter/bridge';
import { eq, parameter, revision, ulid, type CrafterWriter, type Library } from '@crafter/schema';
import type {
  BridgeImportFailureReason,
  ImportModelResponse,
  ParameterChange,
  ParameterValue,
} from '@crafter/schema/api';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';
import { designPaths, sha256OfFile } from './design-files.ts';
import { failure, requireDesign, requireDraft, type Failure } from './designs.ts';
import { parameterValueOf, type ParameterRow } from './parameter-values.ts';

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
): void {
  db.delete(parameter).where(eq(parameter.revisionId, revisionId)).run();
  db.update(revision).set({ modelSha256, freecadVersion }).where(eq(revision.id, revisionId)).run();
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

export interface ModelImports {
  /** Runs `import` for the design, or joins the run already going. */
  run(designCode: string): Promise<ImportResult>;
  /** Whether an import of the design (by id) is running. */
  isImporting(designId: string): boolean;
  /** Resolves when no import is running. Never rejects. */
  settle(): Promise<void>;
}

export function createModelImports(options: {
  readonly library: Library;
  readonly importModel: ImportModel;
  readonly timeoutMs?: number;
}): ModelImports {
  const { library } = options;
  const running = new Map<string, Promise<ImportResult>>();

  const runOnce = async (designCode: string, folderPath: string): Promise<ImportResult> => {
    const paths = designPaths(library.folderPath, folderPath);
    const sha256Before = sha256OfFile(paths.model);
    if (sha256Before === null) {
      return failure('no-model', `${designCode} has no model to import. Attach its .FCStd file first.`);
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
        return {
          ...failure('import-failed', outcome.message, {
            bridgeReason,
            ...(duplicates === null ? {} : { duplicates }),
          }),
          status: statusOfBridgeFailure(bridgeReason),
        };
      }
      const { geometry } = outcome;
      const rows = parameterRowsOf(geometry.parameters);
      if (!rows.ok) return rows;
      const freecadVersion = freecadVersionOf(geometry.freecad.version);
      const modelSha256 = geometry.model.sha256;

      return library.db.transaction((tx): ImportResult => {
        const designRow = requireDesign(tx, designCode);
        if (!designRow.ok) return designRow;
        const draft = requireDraft(tx, designRow.design);
        if (!draft.ok) return draft;
        const before = tx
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
        const isModelUnchanged =
          draft.revision.modelSha256 === modelSha256 && draft.revision.freecadVersion !== null;
        const changes = isModelUnchanged ? [] : parameterChanges(before, rows.rows);
        if (!isModelUnchanged) {
          recordImport(tx, draft.revision.id, modelSha256, freecadVersion, rows.rows);
        } else if (draft.revision.freecadVersion !== freecadVersion) {
          tx.update(revision).set({ freecadVersion }).where(eq(revision.id, draft.revision.id)).run();
        }
        for (const file of [outcome.geometryPath, outcome.glbPath]) {
          renameSync(file, path.join(paths.derived, path.basename(file)));
        }
        rmSync(path.join(paths.derived, importStopFileName), { force: true });
        return {
          ok: true,
          designCode,
          modelSha256,
          freecadVersion,
          isModelUnchanged,
          partCount: geometry.parts.length,
          unlinkedSolidCount: geometry.unlinkedSolids.length,
          parameterChanges: changes,
        };
      });
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
  };

  return {
    run(designCode) {
      const found = requireDesign(library.db, designCode);
      if (!found.ok) return Promise.resolve(found);
      const { design } = found;
      // Refuse a non-draft before starting FreeCAD; the transaction checks again.
      const draft = requireDraft(library.db, design);
      if (!draft.ok) return Promise.resolve(draft);
      const existing = running.get(design.id);
      if (existing !== undefined) return existing;
      const started = runOnce(design.code, design.folderPath).finally(() => {
        running.delete(design.id);
      });
      running.set(design.id, started);
      return started;
    },
    isImporting: (designId) => running.has(designId),
    async settle() {
      await Promise.allSettled(running.values());
    },
  };
}
