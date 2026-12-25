/**
 * The reconcile commands that write the model (roadmap V1.7, guidelines 7.3 and 7.4, D7 to D10,
 * FR-58, FR-61): `confirmUnlinkedSolids`, `reassignPart`, `deletePart`, `resolveDuplicateId`.
 *
 * Each one, in this order:
 * 1. Holds the design (`ModelImports.exclusive`): no import, attach or other model-writing command
 *    of the design runs until it ends; one arriving meanwhile is refused, never queued.
 * 2. Reads, and writes nothing: the draft, the reconciliation of the last import, the request
 *    checked against it, and the codes it will use.
 * 3. Stamps the model through the bridge, with the hash of the file the last import read as the
 *    expected hash. A refused or failed stamp leaves the model byte-identical, and nothing in the
 *    database has been written: the command ends there.
 * 4. Imports the stamped file into a staging folder.
 * 5. In one transaction: records that import (without D11's roll-forward, since a stamp changes no
 *    geometry), writes what the command decides, and moves the import's files into `derived/` last.
 *
 * The database is written only in step 5, and only when the import read exactly the file the stamp
 * wrote. Whatever fails after step 3 leaves a model that is newer than the plan's last import:
 * the design reads as "changed since import", and the next import shows the difference as an
 * ordinary finding the owner can settle (codes to adopt, a part found again, a part missing). The
 * README lists, per command, what that is. The model file and the plan never silently disagree.
 */
import path from 'node:path';
import type { StampInput, StampOperation, StampOutcome } from '@crafter/bridge';
import {
  allocateCode,
  eq,
  part,
  peekCodes,
  planObject,
  recordExistingCode,
  type CrafterWriter,
  type Library,
} from '@crafter/schema';
import type {
  BridgeStampFailureReason,
  ConfirmUnlinkedSolidsResponse,
  DeletePartResponse,
  DuplicateId,
  ReassignPartResponse,
  ResolveDuplicateIdResponse,
} from '@crafter/schema/api';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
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
  acceptImport,
  moveIntoDerived,
  stageImport,
  type ImportFailureResult,
  type ModelImports,
  type StagedImport,
} from './model-import.ts';
import { partGeometryValues, partIdsByCode, storePartGeometry } from './part-geometry.ts';
import { handOverLeadership, partsView } from './part-records.ts';
import {
  highestPartCodeIn,
  hintTargets,
  insertFoundPart,
  type LayerRow,
  loadReconcileInput,
  settledInput,
} from './reconcile.ts';

/** What the commands need from the bridge; tests pass a stand-in or wrap the real one. */
export type StampModel = (input: StampInput) => Promise<StampOutcome>;

export interface ReconcileCommandOptions {
  readonly library: Library;
  readonly modelImports: ModelImports;
  /**
   * The bridge's `stamp`, or null when this library's models must not be written: until the owner
   * has checked a stamped file in FreeCAD's interface (roadmap V1.4), the server stamps only in a
   * temporary library (`main.ts`). A command that needs a stamp then refuses (`stamping-disabled`).
   */
  readonly stampModel: StampModel | null;
}

export type CommandResult<T> = T | ImportFailureResult;

type StampFailureOutcome = Extract<StampOutcome, { ok: false }>;
type StampSuccess = Extract<StampOutcome, { ok: true }>;

/** The HTTP status of a stamp failure: the model's fault is 422, the bridge's or FreeCAD's 502. */
export function statusOfStampFailure(reason: BridgeStampFailureReason): ContentfulStatusCode {
  switch (reason) {
    case 'model-not-found':
    case 'model-unreadable':
    case 'model-changed':
    case 'model-stale':
    case 'operations-refused':
    case 'recompute-failed':
    case 'geometry-changed':
    case 'invalid-parts':
    case 'duplicate-ids':
    case 'interface-data-conflict':
      return 422;
    case 'freecad-not-found':
    case 'timeout':
    case 'no-result-file':
    case 'invalid-result':
    case 'version-mismatch':
    case 'script-error':
    case 'unexpected-exit':
    case 'invalid-input':
    case 'verification-failed':
    case 'swap-failed':
      return 502;
  }
}

/** What the bridge names with a stamp failure, as text for `issues`. */
function stampIssues(outcome: StampFailureOutcome): string[] | null {
  switch (outcome.reason) {
    case 'operations-refused':
      return outcome.refusals.map((r) => `${r.objectName}: ${r.reason}`);
    case 'model-stale':
    case 'recompute-failed':
    case 'geometry-changed':
      return [...outcome.objectNames];
    case 'invalid-parts':
      return outcome.parts.map((p) => `${p.objectName}: ${p.problems.join(', ')}`);
    case 'duplicate-ids':
      return outcome.duplicates.map((d) => `${d.crafterId}: ${d.objectNames.join(', ')}`);
    case 'interface-data-conflict':
      return [...outcome.entryNames];
    case 'freecad-not-found':
    case 'timeout':
    case 'no-result-file':
    case 'invalid-result':
    case 'version-mismatch':
    case 'script-error':
    case 'unexpected-exit':
    case 'invalid-input':
    case 'model-not-found':
    case 'model-unreadable':
    case 'model-changed':
    case 'verification-failed':
    case 'swap-failed':
      return null;
  }
}

/** Every typed failure of `stamp` reaches the client under its own reason. */
export function stampFailureOf(outcome: StampFailureOutcome): ImportFailureResult {
  // Assigning the bridge's reason to the API's closed set: a new bridge reason fails to compile here.
  const stampReason: BridgeStampFailureReason = outcome.reason;
  const issues = stampIssues(outcome);
  return {
    ...failure('stamp-failed', outcome.message, { stampReason, ...(issues === null ? {} : { issues }) }),
    status: statusOfStampFailure(stampReason),
  };
}

const stampingDisabled = (code: string): Failure =>
  failure(
    'stamping-disabled',
    `Crafter does not write model files in this library yet, so ${code} was not changed. Until a stamped file has been checked in FreeCAD's interface (roadmap V1.4), only a temporary library is stamped.`,
  );

/** Where the stamp kept the replaced model, relative to the library. Every command's stamp changes the file. */
function backupPathOf(library: Library, stamped: StampSuccess): string {
  if (stamped.backupPath === null) throw new Error('the stamp changed nothing, so it kept no backup');
  return path.relative(library.folderPath, stamped.backupPath).split(path.sep).join('/');
}

/**
 * Steps 4 and 5 for a command whose stamp succeeded: imports the stamped file and, in one
 * transaction, records the import, runs `record`, and moves the import's files into `derived/`.
 * `afterwards` says in plain words what the next import will show if this fails, for the message.
 * `onStop` handles an import that stops on duplicated IDs; without it, a stop is a failure.
 */
async function importStamped<T>(
  options: ReconcileCommandOptions,
  context: {
    readonly design: DesignRow;
    readonly paths: DesignPaths;
    readonly stamped: StampSuccess;
    readonly now: Date;
    /** "P-001 to P-006 were stamped into the model". */
    readonly done: string;
    /** "they will be listed to adopt; adopt them to finish". */
    readonly afterwards: string;
  },
  record: (tx: CrafterWriter, draft: RevisionRow, staged: StagedImport) => T,
  onStop?: (duplicates: DuplicateId[]) => CommandResult<T>,
): Promise<CommandResult<T>> {
  const { library } = options;
  const { design, paths, stamped, done, afterwards } = context;
  return stageImport(options.modelImports, paths, (result): CommandResult<T> => {
    if (!result.ok) {
      if (
        onStop !== undefined &&
        result.bridgeReason === 'duplicate-ids' &&
        result.duplicates !== undefined
      ) {
        return onStop(result.duplicates);
      }
      return {
        ...result,
        message: `${done}, but importing it again failed: ${result.message} Nothing in the plan changed. Import the model again: ${afterwards}.`,
      };
    }
    const { staged } = result;
    if (staged.geometry.model.sha256 !== stamped.sha256) {
      return failure(
        'model-changed-since-import',
        `${done}, but the file changed again before Crafter imported it (saved in FreeCAD?). Nothing in the plan changed. Import the model again to see what it holds: ${afterwards}.`,
      );
    }
    try {
      return library.db.transaction((tx): CommandResult<T> => {
        const found = requireDesign(tx, design.code);
        if (!found.ok) return found;
        const draft = requireDraft(tx, found.design);
        if (!draft.ok) return draft;
        acceptImport(tx, draft.revision, staged, { paths, rollGeometryForward: false, now: context.now });
        const recorded = record(tx, draft.revision, staged);
        moveIntoDerived(staged, paths);
        return recorded;
      });
    } catch (error) {
      // A bug or a database that cannot be written. The transaction rolled back; derived/ was
      // moved last, so it still describes the import before the stamp.
      console.error(error);
      return {
        ...failure(
          'internal',
          `${done} and imported, but the plan could not record it (${String(error)}). Nothing in the plan changed. Import the model again: ${afterwards}.`,
        ),
        status: 500,
      };
    }
  });
}

/** Step 3: the stamp, or its typed failure. Nothing has been written when it fails. */
async function stampOrFail(
  stampModel: StampModel,
  paths: DesignPaths,
  expectedSha256: string,
  operations: readonly StampOperation[],
): Promise<{ ok: true; stamped: StampSuccess } | ImportFailureResult> {
  // Interface data: the bridge's default mode (`defaultInterfaceDataMode`), never set here.
  const outcome = await stampModel({ modelPath: paths.model, expectedSha256, operations });
  if (!outcome.ok) return stampFailureOf(outcome);
  return { ok: true, stamped: outcome };
}

/** The design and its draft for a command, then the rest of it with the design held. */
async function heldCommand<T>(
  options: ReconcileCommandOptions,
  designCode: string,
  work: (design: DesignRow, paths: DesignPaths) => Promise<CommandResult<T>>,
): Promise<CommandResult<T>> {
  const found = requireDesign(options.library.db, designCode);
  if (!found.ok) return found;
  const draft = requireDraft(options.library.db, found.design);
  if (!draft.ok) return draft;
  const { design } = found;
  return options.modelImports.exclusive(design, () =>
    work(design, designPaths(options.library.folderPath, design.folderPath)),
  );
}

const plural = (items: readonly string[]) => (items.length === 1 ? 'is' : 'are');

// ---------------------------------------------------------------------------
// confirmUnlinkedSolids
// ---------------------------------------------------------------------------

export interface ConfirmUnlinkedSolidsInput {
  readonly designCode: string;
  readonly objectNames: readonly string[];
  /** The layer of each new part by object name; a solid not named goes where its hint maps, else `wood`. */
  readonly layerCodes?: Readonly<Record<string, string>> | undefined;
}

/**
 * Unlinked solids become parts, with the next codes the design has never handed out, in the
 * order of the list (D10). Order of operations and failure states: module comment and README.
 */
export function confirmUnlinkedSolids(
  options: ReconcileCommandOptions,
  input: ConfirmUnlinkedSolidsInput,
  now: Date,
): Promise<CommandResult<ConfirmUnlinkedSolidsResponse>> {
  const { library } = options;
  return heldCommand(options, input.designCode, async (design, paths) => {
    const draft = requireDraft(library.db, design);
    if (!draft.ok) return draft;
    const settled = settledInput(library, library.db, design, draft.revision);
    if (!settled.ok) return settled;
    const unlinked = new Set(settled.reconciliation.unlinked.map((u) => u.objectName));
    const refused = input.objectNames.filter((name) => !unlinked.has(name));
    if (refused.length > 0) {
      return failure(
        'not-unlinked',
        `${refused.join(', ')} ${plural(refused)} not among the unlinked solids of the last import of ${design.code}. Import the model again to see what it holds.`,
        { issues: refused },
      );
    }
    // The layers chosen are checked before anything is written, like the names.
    const layers = hintTargets(library.db).layers;
    const chosenLayers = new Map<string, LayerRow>();
    const unknownLayers: string[] = [];
    for (const [objectName, layerCode] of Object.entries(input.layerCodes ?? {})) {
      const row = layers.find((candidate) => candidate.code === layerCode);
      if (row === undefined) unknownLayers.push(layerCode);
      else chosenLayers.set(objectName, row);
    }
    if (unknownLayers.length > 0) {
      const named = [...new Set(unknownLayers)];
      return failure(
        'layer-not-found',
        `There is no layer ${named.join(', ')}. A part goes on one of the six layers: base, wood, electrical, stone, finish or safety. Nothing was written.`,
        { issues: named },
      );
    }
    if (options.stampModel === null) return stampingDisabled(design.code);

    // Codes come after the counter and after every part code already in the file, recorded or not
    // (a model may carry IDs not yet adopted). Nothing is recorded until step 5.
    const floor = highestPartCodeIn(settled.input.geometry);
    const codes = peekCodes(library.db, design.id, 'part', input.objectNames.length, floor?.number ?? 0);
    const assigned = input.objectNames.map((objectName, i) => {
      const code = codes[i];
      if (code === undefined) throw new Error('peekCodes gave too few codes');
      return { objectName, code };
    });

    const stamp = await stampOrFail(
      options.stampModel,
      paths,
      settled.input.importedSha256,
      assigned.map(({ objectName, code }) => ({ op: 'set', objectName, crafterId: code })),
    );
    if (!stamp.ok) return stamp;
    const codeList = assigned.map((a) => a.code);
    const named =
      codeList.length === 1 ? (codeList[0] ?? '') : `${codeList[0] ?? ''} to ${codeList.at(-1) ?? ''}`;

    return importStamped(
      options,
      {
        design,
        paths,
        stamped: stamp.stamped,
        now,
        done: `${named} ${codeList.length === 1 ? 'was' : 'were'} stamped into the model of ${design.code}`,
        afterwards: `${codeList.length === 1 ? 'it' : 'they'} will be listed to adopt; adopt ${codeList.length === 1 ? 'it' : 'them'} to finish`,
      },
      (tx, revision, staged): ConfirmUnlinkedSolidsResponse => {
        if (floor !== null) recordExistingCode(tx, design.id, floor.code);
        const byObject = new Map(staged.geometry.parts.map((p) => [p.objectName, p]));
        const targets = hintTargets(tx);
        const unmapped: ConfirmUnlinkedSolidsResponse['unmapped'] = [];
        for (const { objectName, code } of assigned) {
          const allocated = allocateCode(tx, design.id, 'part');
          if (allocated !== code) throw new Error(`allocated ${allocated}, but ${code} was stamped`);
          const found = byObject.get(objectName);
          if (found?.crafterId !== code)
            throw new Error(`${objectName} does not carry ${code} after the stamp`);
          unmapped.push(
            ...insertFoundPart(tx, revision.id, found, targets, now, chosenLayers.get(objectName) ?? null)
              .unmapped,
          );
        }
        return {
          ok: true,
          designCode: design.code,
          assigned,
          unmapped,
          modelSha256: stamp.stamped.sha256,
          modelBackupPath: backupPathOf(library, stamp.stamped),
        };
      },
    );
  });
}

// ---------------------------------------------------------------------------
// reassignPart
// ---------------------------------------------------------------------------

export interface ReassignPartInput {
  readonly designCode: string;
  readonly code: string;
  readonly objectName: string;
}

/**
 * A part missing from the model takes an unlinked solid as its geometry: the solid is stamped with
 * the part's code, and the part's stored geometry becomes the solid's. The part's record, and
 * everything linked to it, stays (D9: any unlinked solid; the suggestion is only a suggestion).
 */
export function reassignPart(
  options: ReconcileCommandOptions,
  input: ReassignPartInput,
  now: Date,
): Promise<CommandResult<ReassignPartResponse>> {
  const { library } = options;
  return heldCommand(options, input.designCode, async (design, paths) => {
    const draft = requireDraft(library.db, design);
    if (!draft.ok) return draft;
    const settled = settledInput(library, library.db, design, draft.revision);
    if (!settled.ok) return settled;
    const partId = partIdsByCode(library.db, draft.revision.id).get(input.code);
    if (partId === undefined) {
      return failure('part-not-found', `${design.code} has no part ${input.code} in its draft.`);
    }
    if (!settled.reconciliation.missing.some((m) => m.code === input.code)) {
      return failure(
        'not-missing',
        `${input.code} is in the model of ${design.code}, so there is nothing to reassign. Only a part missing from the model can take another solid.`,
      );
    }
    if (!settled.reconciliation.unlinked.some((u) => u.objectName === input.objectName)) {
      return failure(
        'not-unlinked',
        `${input.objectName} is not among the unlinked solids of the last import of ${design.code}. Import the model again to see what it holds.`,
        { issues: [input.objectName] },
      );
    }
    if (options.stampModel === null) return stampingDisabled(design.code);

    const stamp = await stampOrFail(options.stampModel, paths, settled.input.importedSha256, [
      { op: 'set', objectName: input.objectName, crafterId: input.code },
    ]);
    if (!stamp.ok) return stamp;
    return importStamped(
      options,
      {
        design,
        paths,
        stamped: stamp.stamped,
        now,
        done: `${input.code} was stamped onto ${input.objectName} in the model of ${design.code}`,
        afterwards: `${input.code} will be found in the model again, compared with the geometry it had before`,
      },
      (tx, revision, staged): ReassignPartResponse => {
        const found = staged.geometry.parts.find((p) => p.crafterId === input.code);
        if (found?.objectName !== input.objectName) {
          throw new Error(`${input.code} is not on ${input.objectName} after the stamp`);
        }
        const id = partIdsByCode(tx, revision.id).get(input.code);
        if (id === undefined) throw new Error(`${input.code} left the plan while it was held`);
        storePartGeometry(tx, partGeometryValues(id, found, now));
        return {
          ok: true,
          designCode: design.code,
          code: input.code,
          objectName: input.objectName,
          modelSha256: stamp.stamped.sha256,
          modelBackupPath: backupPathOf(library, stamp.stamped),
        };
      },
    );
  });
}

// ---------------------------------------------------------------------------
// deletePart
// ---------------------------------------------------------------------------

/** Thrown inside a transaction to roll it back after a dry run. Never leaves `referencesBlocking`. */
class DryRun extends Error {}

const isForeignKeyFailure = (error: unknown): boolean => {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if ('code' in e && e.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') return true;
  }
  return false;
};

/**
 * Deletes a part's record: its `plan_object` row, and with it (by cascade) its `part` and
 * `part_geometry` rows. Anything else that points at the part is a foreign key without a cascade,
 * so the database refuses the delete; the code counter is never lowered. Exported so a test can
 * call it past the command layer's draft check and see the trigger refuse.
 */
export function deletePartRecord(db: CrafterWriter, partId: string): void {
  db.delete(planObject).where(eq(planObject.id, partId)).run();
}

/**
 * Whether deleting the part would be refused by a foreign key: the delete is tried in a
 * transaction that is always rolled back. Relying on the foreign keys means a table added later
 * that points at a part blocks the delete without a change here. The codes of follower parts
 * (`same_as_part_id`) are named, the one reference V1 has; another reference gives no name.
 */
function referencesBlocking(
  library: Library,
  partId: string,
  remove: (tx: CrafterWriter) => void,
): string[] | null {
  try {
    library.db.transaction((tx) => {
      remove(tx);
      throw new DryRun();
    });
  } catch (error) {
    if (error instanceof DryRun) return null;
    if (!isForeignKeyFailure(error)) throw error;
    return library.db
      .select({ code: planObject.code })
      .from(part)
      .innerJoin(planObject, eq(planObject.id, part.id))
      .where(eq(part.sameAsPartId, partId))
      .all()
      .map((row) => row.code);
  }
  return null;
}

export interface DeletePartInput {
  readonly designCode: string;
  readonly code: string;
}

/**
 * The part's record leaves the draft. A part still in the model also loses its ID there, through
 * the stamp, or it would return as "to adopt" and its code with it. The code is never handed out
 * again. A part another record points at is refused before anything is written.
 */
export function deletePart(
  options: ReconcileCommandOptions,
  input: DeletePartInput,
  now: Date,
): Promise<CommandResult<DeletePartResponse>> {
  const { library } = options;
  return heldCommand(options, input.designCode, async (design, paths) => {
    const draft = requireDraft(library.db, design);
    if (!draft.ok) return draft;
    const settled = settledInput(library, library.db, design, draft.revision);
    if (!settled.ok) return settled;
    const partId = partIdsByCode(library.db, draft.revision.id).get(input.code);
    if (partId === undefined) {
      return failure('part-not-found', `${design.code} has no part ${input.code} in its draft.`);
    }
    // D22: a leader hands its identical group to the next member by code before it goes. The
    // geometry is the import before the stamp: the stamp changes none, and after it the part is
    // no longer in the model to carry its grain direction from.
    const removeWithSuccession = (tx: CrafterWriter) => {
      const view = partsView(tx, draft.revision.id, settled.input.geometry);
      const row = view.byId.get(partId);
      if (row !== undefined && row.part.sameAsPartId === null) handOverLeadership(tx, view, row);
      deletePartRecord(tx, partId);
    };
    const blocking = referencesBlocking(library, partId, removeWithSuccession);
    if (blocking !== null) {
      return failure(
        'part-referenced',
        blocking.length > 0
          ? `${input.code} cannot be deleted: ${blocking.join(', ')} ${plural(blocking)} identical to it (same as ${input.code}). Change ${blocking.length === 1 ? 'that part' : 'those parts'} first.`
          : `${input.code} cannot be deleted: another record in the plan points at it.`,
        { issues: blocking },
      );
    }
    const inModel = settled.input.geometry.parts.find((p) => p.crafterId === input.code);
    const answer = { ok: true as const, designCode: design.code, code: input.code };

    if (inModel === undefined) {
      // Missing from the model: nothing to clear, only the record goes.
      library.db.transaction((tx) => {
        removeWithSuccession(tx);
      });
      return { ...answer, clearedObjectName: null, modelSha256: null, modelBackupPath: null };
    }

    if (options.stampModel === null) return stampingDisabled(design.code);
    const stamp = await stampOrFail(options.stampModel, paths, settled.input.importedSha256, [
      { op: 'clear', objectName: inModel.objectName },
    ]);
    if (!stamp.ok) return stamp;
    return importStamped(
      options,
      {
        design,
        paths,
        stamped: stamp.stamped,
        now,
        done: `${input.code} was cleared from ${inModel.objectName} in the model of ${design.code}`,
        afterwards: `${input.code} will show as missing and ${inModel.objectName} as unlinked; delete ${input.code} again to finish`,
      },
      (tx, _revision, staged): DeletePartResponse => {
        if (staged.geometry.parts.some((p) => p.crafterId === input.code)) {
          throw new Error(`${input.code} is still in the model after it was cleared`);
        }
        removeWithSuccession(tx);
        return {
          ...answer,
          clearedObjectName: inModel.objectName,
          modelSha256: stamp.stamped.sha256,
          modelBackupPath: backupPathOf(library, stamp.stamped),
        };
      },
    );
  });
}

// ---------------------------------------------------------------------------
// resolveDuplicateId
// ---------------------------------------------------------------------------

export interface ResolveDuplicateIdInput {
  readonly designCode: string;
  readonly crafterId: string;
  readonly keepObjectName: string;
}

/**
 * For an import stopped on duplicated IDs (D7): one code stays on the object the owner chose and is
 * cleared from every other object carrying it; then the model is imported again. Several codes can
 * be duplicated at once; each call settles one, and the import stays stopped until all are.
 *
 * The expected hash for the stamp cannot come from a successful import, since the last one
 * stopped: it is the hash the server recorded with the stop (`derived/import-stop.json`), which the
 * reconciliation read takes only while it equals the file's hash now.
 */
export function resolveDuplicateId(
  options: ReconcileCommandOptions,
  input: ResolveDuplicateIdInput,
  now: Date,
): Promise<CommandResult<ResolveDuplicateIdResponse>> {
  const { library } = options;
  return heldCommand(options, input.designCode, async (design, paths) => {
    const draft = requireDraft(library.db, design);
    if (!draft.ok) return draft;
    const loaded = loadReconcileInput(library, library.db, design, draft.revision);
    const notStopped = failure(
      'import-not-stopped',
      `No import of the model of ${design.code} as it is now stopped on duplicated IDs, so there is nothing to settle. Import the model to see what it holds.`,
    );
    if ('ok' in loaded) return loaded.reason === 'not-imported' ? notStopped : loaded;
    if (loaded.geometry !== null || loaded.findings.duplicateIds.length === 0) return notStopped;
    const duplicate = loaded.findings.duplicateIds.find((d) => d.crafterId === input.crafterId);
    if (duplicate?.objectNames.includes(input.keepObjectName) !== true) {
      return failure(
        'not-duplicated',
        duplicate === undefined
          ? `${JSON.stringify(input.crafterId)} is not on more than one object in the stopped import of ${design.code}.`
          : `${input.keepObjectName} does not carry ${input.crafterId}: it is on ${duplicate.objectNames.join(', ')}.`,
        { issues: [input.crafterId, input.keepObjectName] },
      );
    }
    if (options.stampModel === null) return stampingDisabled(design.code);
    const cleared = duplicate.objectNames.filter((name) => name !== input.keepObjectName);
    // The stop's hash: loadReconcileInput took the stop only because it equals the file's hash now.
    const stamp = await stampOrFail(
      options.stampModel,
      paths,
      loaded.importedSha256,
      cleared.map((objectName) => ({ op: 'clear', objectName })),
    );
    if (!stamp.ok) return stamp;
    const answer = (remainingDuplicates: DuplicateId[]): ResolveDuplicateIdResponse => ({
      ok: true,
      designCode: design.code,
      crafterId: input.crafterId,
      keptObjectName: input.keepObjectName,
      clearedObjectNames: cleared,
      remainingDuplicates,
      modelSha256: stamp.stamped.sha256,
      modelBackupPath: backupPathOf(library, stamp.stamped),
    });
    return importStamped(
      options,
      {
        design,
        paths,
        stamped: stamp.stamped,
        now,
        done: `${input.crafterId} was cleared from ${cleared.join(', ')} in the model of ${design.code}`,
        afterwards: 'the reconciliation will show what the model holds now',
      },
      (_tx, _revision, staged) => {
        const kept = staged.geometry.parts.find((p) => p.crafterId === input.crafterId);
        if (kept?.objectName !== input.keepObjectName) {
          throw new Error(`${input.crafterId} is not on ${input.keepObjectName} after the stamp`);
        }
        return answer([]);
      },
      // Other codes are still duplicated: the stop file of the stamped model is written, nothing
      // else is recorded. Unless the file changed again in between, the stop describes the stamp's file.
      (remaining) =>
        sha256OfFile(paths.model) === stamp.stamped.sha256
          ? answer(remaining)
          : failure(
              'model-changed-since-import',
              `${input.crafterId} was cleared from ${cleared.join(', ')}, but the file changed again before Crafter imported it. Nothing in the plan changed. Import the model again to see what it holds.`,
            ),
    );
  });
}
