// What the reconcile screen says, as plain data: the "check my model" sentences in the wording
// packages/bridge/README.md suggests, and every typed failure of an import or a command as a
// notice that says what happened and what to do next. Pure functions, tested in wording.test.ts.
import type {
  ApiFailure,
  BridgeImportFailureReason,
  BridgeStampFailureReason,
  ConventionFinding,
  UnsupportedObject,
} from '@crafter/schema/api';
import type { ApiFailureResult } from '../../api/client.ts';
import { formatList, formatMm } from './format.ts';

/** What a notice says, and the one action it offers, which the page wires. */
export type NoticeContent = {
  readonly tone: 'danger' | 'open' | 'raised' | 'quiet';
  /** The danger badge's word, for `danger` only. */
  readonly badge?: string;
  readonly title: string;
  readonly body: string;
  readonly action?: 'import-again' | 'read-again';
};

// ---------------------------------------------------------------------------
// "Check my model" (bridge README: convention findings and unsupported objects)
// ---------------------------------------------------------------------------

/** The object or cell a finding is about, for the table's first column; `isCode` for a name or cell. */
export function findingSubject(finding: ConventionFinding): {
  readonly text: string;
  readonly isCode: boolean;
} {
  switch (finding.code) {
    case 'part-no-solid':
    case 'part-several-solids':
    case 'part-invalid-shape':
    case 'id-inside-body':
    case 'repeat-object-has-id':
    case 'placed-by-container':
    case 'literal-dimension':
    case 'body-without-solid':
      return { text: finding.objectName, isCode: true };
    case 'no-params-sheet':
      return { text: 'Params', isCode: true };
    case 'param-without-alias':
    case 'param-without-comment':
      return { text: finding.cell, isCode: true };
    case 'unit-system-not-mm':
      return { text: 'The document', isCode: false };
    case 'not-at-z-zero':
      return { text: 'The whole model', isCode: false };
  }
}

/** A part's problem from the import (`no-shape`, `no-solid`, `several-solids`, `invalid-shape`), in words. */
export function problemWords(problem: string): string {
  switch (problem) {
    case 'no-shape':
      return 'no shape';
    case 'no-solid':
      return 'no solid';
    case 'several-solids':
      return 'several separate solids';
    case 'invalid-shape':
      return 'not a valid solid';
    default:
      return problem;
  }
}

/** The bridge README's suggested sentence for each finding. */
export function findingSentence(finding: ConventionFinding): string {
  switch (finding.code) {
    case 'part-no-solid':
      return `${finding.crafterId} (${finding.objectName}) has no solid, so it has no size. Give the object a solid again in FreeCAD, or delete the part in Crafter.`;
    case 'part-several-solids':
      return `${finding.crafterId} (${finding.objectName}) is several separate solids. A part is one piece. Split it into one object per piece.`;
    case 'part-invalid-shape':
      return `${finding.crafterId} (${finding.objectName}) is not a valid solid, so its size cannot be trusted. Recompute in FreeCAD and fix the feature that fails.`;
    case 'id-inside-body':
      return `${finding.crafterId} is on ${finding.objectName}, a feature inside the body ${finding.bodyName}. Crafter reads that feature, which lacks every later feature and ignores where the body is placed. The ID belongs on ${finding.bodyName}.`;
    case 'repeat-object-has-id':
      return `${finding.crafterId} is on ${finding.objectName}, which is a link, array, clone, mirror, compound or binder. A part must be a solid of its own.`;
    case 'placed-by-container':
      return `${finding.objectName} sits in ${finding.containerName}, which is moved. FreeCAD stores the piece where it was before the move, so Crafter would show it in the wrong place. Take it out of ${finding.containerName}, or set ${finding.containerName}'s placement to zero and move the piece itself.`;
    case 'no-params-sheet':
      return 'This model has no spreadsheet called Params, so Crafter shows no parameters. Rename the sheet that holds the dimensions to Params, or add one.';
    case 'param-without-alias':
      return `Cell ${finding.cell} of Params holds a number with no alias. Give it an alias so expressions can use it by name, or move it out of Params.`;
    case 'param-without-comment':
      return `Parameter ${finding.alias} (${finding.cell}) has no comment in column C. Write what it sets.`;
    case 'literal-dimension': {
      const alias = finding.aliases[0] ?? 'alias';
      return `${finding.objectName} ${finding.property} is typed in as ${formatMm(finding.valueMm)} mm, the same value as ${formatList(finding.aliases)}. If it should follow that parameter, enter the expression Params.${alias}; if not, leave it.`;
    }
    case 'body-without-solid':
      return `The body ${finding.objectName} has no solid yet, so Crafter ignores it. Pad its sketch, or delete the body.`;
    case 'unit-system-not-mm':
      return `This file shows lengths in ${finding.unitSystem}. Crafter works in millimetres, so the numbers you read in FreeCAD will not match Crafter's. Set the document's unit system to Standard (mm, kg, s, °).`;
    case 'not-at-z-zero':
      return `Nothing in the model sits at Z = 0: it runs from ${formatMm(finding.minZMm)} to ${formatMm(finding.maxZMm)} mm. Move the model so its underside or mounting face is at Z = 0.`;
  }
}

/** The bridge README's suggested sentence for an object Crafter cannot use as a part. */
export function unsupportedSentence(object: UnsupportedObject): string {
  const label = object.label === object.objectName ? object.label : `${object.label} (${object.objectName})`;
  const source = formatList(object.sourceObjectNames);
  const n = object.solidCount;
  switch (object.reason) {
    case 'link':
      return `${label} is a link to ${source}. Crafter needs every piece as a solid of its own, with its own ID. Make the piece its own body, sized by the same parameters, and delete the link.`;
    case 'array':
      return `${label} is an array of ${n} copies of ${source}. Crafter needs every piece as a solid of its own. Make one body per piece, sized by the same parameters, and delete the array.`;
    case 'clone':
      return `${label} is a clone of ${source}. Crafter needs every piece as a solid of its own. Make the piece its own body, sized by the same parameters, and delete the clone.`;
    case 'mirror':
      return `${label} is a mirror image of ${source}. Crafter needs the mirrored piece as a solid of its own. Make it its own body, sized by the same parameters, and delete the mirror.`;
    case 'compound':
      return `${label} joins ${n} solids into one object. Crafter reads every piece on its own. Delete the compound; its pieces stay. Use a group to keep them together in the tree.`;
    case 'binder':
      return `${label} is a live copy of ${source}. If it is a piece, make it its own body. If it is reference geometry, move it into the body that uses it.`;
    case 'pattern':
      return `${label} is one body holding ${n} separate solids, made by a pattern. Crafter needs one body per piece. Keep patterns for features within one piece, such as a row of holes.`;
    case 'several-solids':
      return `${label} holds ${n} separate solids. Crafter needs one solid per piece. Split it into one object per piece, or join the solids if they are one piece.`;
    case 'invalid-shape':
      return `${label} is not a valid solid, so Crafter cannot measure it. Recompute in FreeCAD and fix the feature that fails; Part › Check geometry shows what is wrong.`;
  }
}

// ---------------------------------------------------------------------------
// Failures
// ---------------------------------------------------------------------------

const fileName = 'model.FCStd';

const changedSinceImport = (designCode: string): NoticeContent => ({
  tone: 'open',
  title: `${fileName} changed since the import`,
  body: `The file of ${designCode} was saved after Crafter last read it, so what this screen lists is out of date and nothing was written. Import again, then settle what the new import finds.`,
  action: 'import-again',
});

const busy = (designCode: string): NoticeContent => ({
  tone: 'raised',
  title: `Crafter is already writing the model of ${designCode}`,
  body: 'Another command is writing the file and importing it again. Nothing was done. Wait until it has finished; this screen then shows what it left, and you can try again.',
  action: 'read-again',
});

const importRunning = (designCode: string): NoticeContent => ({
  tone: 'raised',
  title: `An import of ${designCode} is running`,
  body: 'Nothing was done. Wait until the import has finished; this screen then shows what it found, and you can try again.',
  action: 'read-again',
});

const unreachableNotice = (failure: ApiFailureResult): NoticeContent => ({
  tone: 'danger',
  badge: 'Not reached',
  title: 'The Crafter server does not answer',
  body: `${failure.message} Nothing on this screen changed.`,
  action: 'read-again',
});

const bugNotice = (failure: ApiFailureResult): NoticeContent => ({
  tone: 'danger',
  badge: 'Failed',
  title: 'Crafter failed in a way it does not expect',
  body: `${failure.message} This is a bug: note what you did and read the screen again.`,
  action: 'read-again',
});

/** What the bridge's import failure means for the owner, and what to do next. Null for a stop, which the screen shows itself. */
function importBridgeNotice(
  designCode: string,
  reason: BridgeImportFailureReason,
  failure: ApiFailureResult,
): NoticeContent | null {
  const nothing = 'Crafter did not change the plan: it still shows the import before.';
  const failed = (title: string, body: string): NoticeContent => ({
    tone: 'danger',
    badge: 'Import failed',
    title,
    body: `${body} ${nothing}`,
    action: 'import-again',
  });
  switch (reason) {
    case 'duplicate-ids':
      return null;
    case 'freecad-not-found':
      return failed(
        'FreeCAD was not found',
        `Crafter could not start freecadcmd. Install FreeCAD 26.3, or name its freecadcmd in the library's settings.json (freecad.commandPath) or in CRAFTER_FREECADCMD, then import again. (${failure.message})`,
      );
    case 'version-mismatch':
      return failed(
        'FreeCAD is not the version Crafter is set up for',
        `${failure.message} Crafter runs FreeCAD only on a version its fixture tests have passed on, because some of its jobs write to the model file. Install the expected version beside the other and name its freecadcmd in settings.json, or run the bridge's fixture tests on the new one and change freecad.expectedMajorMinor.`,
      );
    case 'timeout':
      return failed(
        'FreeCAD took too long to read the model',
        `Crafter stopped it. Import again; if it happens again, open ${fileName} in FreeCAD and check that it recomputes without errors.`,
      );
    case 'model-not-found':
      return failed(
        `${fileName} is missing`,
        `The design's model file is not where Crafter keeps it. Attach the model again in the model view.`,
      );
    case 'model-unreadable':
      return failed(
        `FreeCAD cannot open ${fileName}`,
        `The file may be damaged or saved by a newer FreeCAD. Open it in FreeCAD, save it again, and import again.`,
      );
    case 'model-changed':
      return failed(
        `${fileName} changed while Crafter read it`,
        'FreeCAD or another program saved the file during the import. Wait until it has finished saving, then import again.',
      );
    case 'no-result-file':
    case 'invalid-result':
    case 'script-error':
    case 'unexpected-exit':
    case 'invalid-input':
      return failed(
        "The import job failed inside Crafter's bridge",
        `${failure.message} This is a bug in Crafter, not in your model (${reason}). Import again; if it fails the same way, keep the log the message names.`,
      );
  }
}

/** A failed import (from this screen or the shell's "Import again"), as a notice. Null when the screen shows the result itself. */
export function importFailureNotice(designCode: string, failure: ApiFailureResult): NoticeContent | null {
  const { reason } = failure;
  if (reason === 'import-failed') {
    const bridgeReason = failure.detail?.bridgeReason;
    if (bridgeReason === undefined) {
      return {
        tone: 'danger',
        badge: 'Import failed',
        title: 'The import failed',
        body: failure.message,
        action: 'import-again',
      };
    }
    return importBridgeNotice(designCode, bridgeReason, failure);
  }
  if (reason === 'unsupported-parameter')
    return {
      tone: 'danger',
      badge: 'Import failed',
      title: `Crafter cannot read the parameter ${failure.detail?.parameterName ?? ''}`.trimEnd(),
      body: `${failure.message} Nothing was imported. Give the cell a length in mm, an angle in degrees or a plain number in FreeCAD, save, and import again.`,
      action: 'import-again',
    };
  if (reason === 'no-model')
    return {
      tone: 'raised',
      title: `${designCode} has no model`,
      body: 'Attach its .FCStd file in the model view, then import it.',
    };
  if (reason === 'design-busy') return busy(designCode);
  if (reason === 'import-running') return importRunning(designCode);
  if (reason === 'unreachable') return unreachableNotice(failure);
  return commonNotice(designCode, failure);
}

/** What the bridge's stamp failure means. The stamp leaves the model byte-identical on every failure. */
function stampNotice(
  reason: BridgeStampFailureReason,
  failure: ApiFailureResult,
  designCode: string,
): NoticeContent {
  const nothing = `Nothing was written: ${fileName} is exactly as it was.`;
  const failed = (title: string, body: string, action?: 'import-again'): NoticeContent => ({
    tone: 'danger',
    badge: 'Not written',
    title,
    body: `${body} ${nothing}`,
    ...(action === undefined ? {} : { action }),
  });
  switch (reason) {
    case 'model-changed':
      return { ...changedSinceImport(designCode), body: `${failure.message} ${nothing} Import again first.` };
    case 'model-stale':
      return failed(
        'Some objects in the model are not recomputed',
        `${failure.message} Writing would recompute them and change shapes you have not seen. Recompute in FreeCAD, save, and import again.`,
        'import-again',
      );
    case 'freecad-not-found':
      return failed(
        'FreeCAD was not found',
        `${failure.message} Install FreeCAD 26.3 or name its freecadcmd in settings.json.`,
      );
    case 'version-mismatch':
      return failed('FreeCAD is not the version Crafter is set up for', failure.message);
    case 'timeout':
      return failed('FreeCAD took too long to write the IDs', `${failure.message} Try again.`);
    case 'operations-refused':
    case 'duplicate-ids':
      return failed(
        'FreeCAD refused what Crafter asked it to write',
        `${failure.message}${failure.detail?.issues === undefined ? '' : ` (${formatList(failure.detail.issues)})`} Import again to see the model as it is now.`,
        'import-again',
      );
    case 'recompute-failed':
    case 'geometry-changed':
    case 'invalid-parts':
      return failed(
        'The written copy did not pass the checks',
        `${failure.message} Crafter kept the file it had.`,
      );
    case 'interface-data-conflict':
    case 'verification-failed':
    case 'swap-failed':
    case 'model-not-found':
    case 'model-unreadable':
    case 'no-result-file':
    case 'invalid-result':
    case 'script-error':
    case 'unexpected-exit':
    case 'invalid-input':
      return failed('Crafter could not write the IDs', `${failure.message} (${reason})`);
  }
}

/** A failed reconcile command, as a notice. */
const listChanged = new Set<string>([
  'not-unlinked',
  'not-missing',
  'not-duplicated',
  'not-adoptable',
  'part-not-found',
  'import-stopped',
  'import-not-stopped',
]);

export function commandFailureNotice(designCode: string, failure: ApiFailureResult): NoticeContent {
  const { reason } = failure;
  if (reason === 'stamping-disabled')
    return {
      tone: 'open',
      title: 'Crafter does not write model files in this library yet',
      body: `Writing IDs into a FreeCAD file is switched off for real libraries until a file Crafter has written has been checked in FreeCAD's own window: that its colours, view and IDs come through, and what FreeCAD does when the file was open (roadmap V1.4). Nothing was written. Everything that does not write the model still works here: adopting parts that already carry IDs, and deleting the record of a part that is missing from the model.`,
    };
  if (reason === 'stamp-failed') {
    const stampReason = failure.detail?.stampReason;
    return stampReason === undefined
      ? {
          tone: 'danger',
          badge: 'Not written',
          title: 'Crafter could not write the IDs',
          body: failure.message,
        }
      : stampNotice(stampReason, failure, designCode);
  }
  if (reason === 'import-failed')
    return {
      tone: 'danger',
      badge: 'Import failed',
      title: `The IDs are in ${fileName}, but the import after it failed`,
      body: `${failure.message} The plan has not recorded them yet. Import again: the next import lists what the file now holds, and one more step settles it with the same codes.`,
      action: 'import-again',
    };
  if (reason === 'model-changed-since-import') return changedSinceImport(designCode);
  if (reason === 'design-busy') return busy(designCode);
  if (reason === 'import-running') return importRunning(designCode);
  if (listChanged.has(reason))
    return {
      tone: 'raised',
      title: 'The list changed since this screen read it',
      body: `${failure.message} Nothing was done. The screen is read again; check it and try again.`,
      action: 'read-again',
    };
  if (reason === 'part-referenced')
    return {
      tone: 'raised',
      title: 'Another record points at this part',
      body: `${failure.message} Nothing was deleted.`,
    };
  if (reason === 'unreachable') return unreachableNotice(failure);
  return commonNotice(designCode, failure);
}

/** A read that failed for a reason the page does not show as its own state. */
export function readFailureNotice(designCode: string, failure: ApiFailureResult): NoticeContent {
  const { reason } = failure;
  if (reason === 'unreachable') return unreachableNotice(failure);
  if (reason === 'design-not-found')
    return {
      tone: 'danger',
      badge: 'Not found',
      title: `There is no design ${designCode}`,
      body: 'Check the code in the address, or open the list of designs.',
    };
  if (reason === 'revision-not-draft')
    return {
      tone: 'raised',
      title: `${designCode} has no draft revision`,
      body: `${failure.message} A released revision is read-only, so there is nothing to reconcile.`,
    };
  if (reason === 'import-stopped')
    return {
      tone: 'danger',
      badge: 'Import stopped',
      title: 'The last import stopped on IDs carried by more than one object',
      body: `${failure.message} The cut list waits until that is settled on the reconcile screen.`,
    };
  return commonNotice(designCode, failure);
}

function commonNotice(designCode: string, failure: ApiFailureResult): NoticeContent {
  const detail: ApiFailure | undefined = failure.detail;
  if (failure.reason === 'unexpected-response' || failure.reason === 'internal') return bugNotice(failure);
  return {
    tone: 'danger',
    badge: 'Failed',
    title: `Crafter could not do this for ${designCode}`,
    body: `${failure.message}${detail?.issues === undefined ? '' : ` (${formatList(detail.issues)})`}`,
    action: 'read-again',
  };
}
