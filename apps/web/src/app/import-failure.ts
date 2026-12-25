// The wording of a failed import, one place for every screen that runs or shows one (roadmap V1),
// and the notices that import failures share with the reconcile screen's commands. Plain data;
// each page wires the one action a notice offers. Tested in screens/reconcile/wording.test.ts and
// import-failure.test.ts.
import type { BridgeImportFailureReason } from '@crafter/schema/api';
import type { CommandFailure } from '../api/command.ts';
import { formatList } from './format.ts';

/** What a notice says, and the one action it offers, which the page wires. */
export type NoticeContent = {
  readonly tone: 'danger' | 'open' | 'raised' | 'quiet';
  /** The danger badge's word, for `danger` only. */
  readonly badge?: string;
  readonly title: string;
  readonly body: string;
  readonly action?: 'import-again' | 'read-again' | 'open-reconcile';
};

const fileName = 'model.FCStd';

/** Whether a refused import stopped on duplicated IDs, which the reconcile screen settles. */
export const isImportStop = (failure: CommandFailure): boolean =>
  failure.reason === 'import-failed' && failure.bridgeReason === 'duplicate-ids';

export const changedSinceImport = (designCode: string): NoticeContent => ({
  tone: 'open',
  title: `${fileName} changed since the import`,
  body: `The file of ${designCode} was saved after Crafter last read it, so what this screen lists is out of date and nothing was written. Import again, then settle what the new import finds.`,
  action: 'import-again',
});

export const busy = (designCode: string): NoticeContent => ({
  tone: 'raised',
  title: `Crafter is already writing the model of ${designCode}`,
  body: 'Another command is writing the file and importing it again. Nothing was done. Wait until it has finished; this screen then shows what it left, and you can try again.',
  action: 'read-again',
});

export const importRunning = (designCode: string): NoticeContent => ({
  tone: 'raised',
  title: `An import of ${designCode} is running`,
  body: 'Nothing was done. Wait until the import has finished; this screen then shows what it found, and you can try again.',
  action: 'read-again',
});

export const unreachableNotice = (failure: CommandFailure): NoticeContent => ({
  tone: 'danger',
  badge: 'Not reached',
  title: 'The Crafter server does not answer',
  body: `${failure.message} Nothing on this screen changed.`,
  action: 'read-again',
});

const bugNotice = (failure: CommandFailure): NoticeContent => ({
  tone: 'danger',
  badge: 'Failed',
  title: 'Crafter failed in a way it does not expect',
  body: `${failure.message} This is a bug: note what you did and read the screen again.`,
  action: 'read-again',
});

/** What the bridge's import failure means for the owner, and what to do next. */
function importBridgeNotice(
  designCode: string,
  reason: BridgeImportFailureReason,
  failure: CommandFailure,
): NoticeContent {
  const nothing = 'Crafter did not change the plan: it still shows the import before.';
  const failed = (title: string, body: string): NoticeContent => ({
    tone: 'danger',
    badge: 'Import failed',
    title,
    body: `${body} ${nothing}`,
    action: 'import-again',
  });
  switch (reason) {
    case 'duplicate-ids': {
      const ids = failure.duplicates?.map((d) => d.crafterId) ?? [];
      return {
        tone: 'danger',
        badge: 'Import stopped',
        title:
          ids.length === 0
            ? 'The import stopped on IDs used twice'
            : `The import stopped: ${formatList(ids)} ${ids.length === 1 ? 'is' : 'are'} on several objects`,
        body: `${failure.message} Open the reconcile screen to choose which object keeps each ID. ${nothing}`,
        action: 'open-reconcile',
      };
    }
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

/**
 * A failed import, as a notice: the one wording of every import failure, wherever the import was
 * started and wherever it is shown (the shell on the model view and the cut list, the new design
 * page, the reconcile screen). A stop on duplicated IDs says to open the reconcile screen, which
 * shows the stop itself in place of this notice.
 */
export function importFailureWording(designCode: string, failure: CommandFailure): NoticeContent {
  const { reason } = failure;
  if (reason === 'import-failed') {
    const bridgeReason = failure.bridgeReason;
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
      title: `Crafter cannot read the parameter ${failure.parameterName ?? ''}`.trimEnd(),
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

export function commonNotice(designCode: string, failure: CommandFailure): NoticeContent {
  if (failure.reason === 'unexpected-response' || failure.reason === 'internal') return bugNotice(failure);
  return {
    tone: 'danger',
    badge: 'Failed',
    title: `Crafter could not do this for ${designCode}`,
    body: `${failure.message}${failure.issues === undefined ? '' : ` (${formatList(failure.issues)})`}`,
    action: 'read-again',
  };
}
