// The reconcile screen (roadmap V1.7, DT.1, guidelines 7.4, FR-61, FR-58): the last import against
// the plan, every case unmistakable, and the commands that settle them. The content below the
// shell only; the shell (app bar, design bar with "Import again", destinations) wraps it. The
// import is the shell's own mutation (`useImportModel`), so this screen shows the result of an
// import started from either place, and leaves the shell to show none of its own here.
import type { ParameterChange, ReconciliationResponse } from '@crafter/schema/api';
import { EmptyState, Notice, Text } from '@crafter/ui';
import { useState } from 'react';
import type { ApiResult } from '../../api/client.ts';
import type { CommandResult } from '../../api/command.ts';
import {
  useImportModel,
  useLastImport,
  useReconciliation,
  type LastImportAttempt,
} from '../../api/designs.ts';
import {
  useAdoptParts,
  useConfirmUnlinkedSolids,
  useDeletePart,
  useReassignPart,
  useResolveDuplicateId,
} from '../../api/reconcile.ts';
import { navigate } from '../../app/navigation.ts';
import { planPartCount } from '../../app/settle.ts';
import { designPath } from '../../pages.ts';
import { ConfirmSolidsDialog, DeleteDialog, ReassignDialog, ResolveDialog } from './dialogs.tsx';
import { FeedbackNotice, FocusedRegion, type NoticeActions } from '../../app/FeedbackNotice.tsx';
import {
  ChangedSection,
  ImportHead,
  MissingSection,
  ModelCheckSection,
  Summary,
  ToAdoptSection,
  UnchangedSection,
  UnlinkedSection,
} from './sections.tsx';
import { StoppedView } from './StoppedView.tsx';
import {
  commandFailureNotice,
  importFailureNotice,
  readFailureNotice,
  type NoticeContent,
} from './wording.ts';
import './reconcile.css';
import { count, formatCodes, formatList, formatTime } from '../../app/format.ts';

const fileName = 'model.FCStd';

/** What happened after a command: a settled result, or a failure that says what to do next. */
type Outcome = { readonly tone: 'good'; readonly title: string; readonly body: string } | NoticeContent;

type OpenDialog =
  | {
      readonly kind: 'confirm';
      readonly objectNames: readonly string[];
      readonly layerCodes: Readonly<Record<string, string>>;
    }
  | { readonly kind: 'reassign'; readonly code: string }
  | { readonly kind: 'delete'; readonly code: string }
  | {
      readonly kind: 'resolve';
      readonly crafterId: string;
      readonly keep: string;
      readonly others: readonly string[];
    };

const reloadSentence = `If ${fileName} is open in FreeCAD, close it there without saving and open it again before you change anything: the copy FreeCAD had open does not have this change, and saving it would most likely undo it.`;

/** The reconcile screen of one design. */
export function ReconcilePage({ designCode }: { designCode: string }) {
  const read = useReconciliation(designCode, true);
  const importModel = useImportModel();
  const lastImport = useLastImport(designCode);
  const adopt = useAdoptParts();
  const confirm = useConfirmUnlinkedSolids();
  const reassign = useReassignPart();
  const remove = useDeletePart();
  const resolve = useResolveDuplicateId();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [outcome, setOutcome] = useState<{ readonly n: number; readonly content: Outcome } | null>(null);

  const busy =
    adopt.isPending || confirm.isPending || reassign.isPending || remove.isPending || resolve.isPending;
  const actions: NoticeActions = {
    onImportAgain: () => {
      if (lastImport.state !== 'running') importModel.mutate({ designCode });
    },
    onReadAgain: () => {
      void read.refetch();
    },
  };

  const show = (content: Outcome) => {
    setOutcome((previous) => ({ n: (previous?.n ?? 0) + 1, content }));
  };
  /** Runs a command once (a second press while it runs does nothing), then closes the dialog and says what happened. */
  const run = async <T,>(start: () => Promise<CommandResult<T>>, good: (value: T) => Outcome) => {
    if (busy) return;
    const result = await start();
    setDialog(null);
    show(result.ok ? good(result.value) : commandFailureNotice(designCode, result.failure));
  };

  const importNotice = importAttemptNotice(designCode, lastImport);

  const body = (() => {
    if (read.data === undefined) {
      return (
        <Notice tone="quiet" title="Reading the last import" role="status">
          Crafter is comparing what the import found in {fileName} with the plan of {designCode}.
        </Notice>
      );
    }
    if (!read.data.ok) return <ReadFailure designCode={designCode} failure={read.data} actions={actions} />;
    return null;
  })();

  const response = read.data?.ok === true ? read.data.value : null;

  return (
    <section className="rc-page" aria-labelledby="rc-title">
      <Text style="title" as="h1" id="rc-title">
        Model import
      </Text>
      {response === null ? null : <ImportHead response={response} {...parameterChangesOf(lastImport)} />}
      {outcome === null ? null : (
        <FocusedRegion focusKey={outcome.n}>
          {outcome.content.tone === 'good' ? (
            <Notice
              tone="good"
              icon="check"
              title={outcome.content.title}
              actions={[
                {
                  variant: 'quiet',
                  label: 'Dismiss',
                  onClick: () => {
                    setOutcome(null);
                  },
                },
              ]}
            >
              {outcome.content.body}
            </Notice>
          ) : (
            <FeedbackNotice
              content={outcome.content}
              actions={actions}
              extra={[
                {
                  variant: 'quiet',
                  label: 'Dismiss',
                  onClick: () => {
                    setOutcome(null);
                  },
                },
              ]}
            />
          )}
        </FocusedRegion>
      )}
      {importNotice === null ? null : importNotice.kind === 'running' ? (
        <Notice tone="quiet" title={`Importing ${fileName}`} role="status">
          FreeCAD is reading the model. This screen shows what it found when it has finished.
        </Notice>
      ) : (
        <FeedbackNotice content={importNotice.content} actions={actions} />
      )}
      {body}
      {response === null ? null : (
        <Reconciled
          designCode={designCode}
          response={response}
          busy={busy}
          actions={actions}
          onAdopt={(codes) => {
            void run(
              () => adopt.mutateAsync({ designCode, codes }),
              (value) => ({
                tone: 'good',
                title: `${count(value.adopted.length, 'part')} adopted into the plan`,
                body: `Each keeps the code it carries in the model. ${
                  value.unmapped.length === 0
                    ? 'Every hint in the model matched.'
                    : `${count(value.unmapped.length, 'hint')} did not match a layer, kind or material Crafter knows, so those fields were left at their default or empty: set them in each part's record.`
                } ${fileName} was not touched.`,
              }),
            );
          }}
          onOpen={setDialog}
          onKeep={(crafterId, keep, others) => {
            setDialog({ kind: 'resolve', crafterId, keep, others });
          }}
        />
      )}
      {response === null || dialog === null ? null : (
        <DialogFor
          dialog={dialog}
          response={response}
          busy={busy}
          onClose={() => {
            if (!busy) setDialog(null);
          }}
          onConfirmSolids={(objectNames, layerCodes) => {
            void run(
              () => confirm.mutateAsync({ designCode, objectNames, layerCodes }),
              (value) => {
                const codes = value.assigned.map((a) => a.code);
                return {
                  tone: 'good',
                  title: `${formatCodes(codes)} ${codes.length === 1 ? 'is' : 'are'} written into ${fileName}`,
                  body: `Crafter gave ${value.assigned.map((a) => `${a.objectName} ${a.code}`).join(', ')}, kept the previous file in model/backup/ and imported the model again. ${reloadSentence}`,
                };
              },
            );
          }}
          onReassign={(code, objectName) => {
            void run(
              () => reassign.mutateAsync({ designCode, code, objectName }),
              (value) => ({
                tone: 'good',
                title: `${value.code} is written into ${value.objectName} in ${fileName}`,
                body: `The record of ${value.code} is kept and now follows ${value.objectName}. Crafter kept the previous file in model/backup/ and imported the model again. ${reloadSentence}`,
              }),
            );
          }}
          onDelete={(code) => {
            void run(
              () => remove.mutateAsync({ designCode, code }),
              (value) => ({
                tone: 'good',
                title: `The record of ${value.code} is deleted`,
                body:
                  value.clearedObjectName === null
                    ? `The code ${value.code} is never given out again. ${fileName} was not touched.`
                    : `Its ID was removed from ${value.clearedObjectName} in ${fileName}, which now shows as a solid with no ID. The code ${value.code} is never given out again. ${reloadSentence}`,
              }),
            );
          }}
          onResolve={(crafterId, keepObjectName) => {
            void run(
              () => resolve.mutateAsync({ designCode, crafterId, keepObjectName }),
              (value) => ({
                tone: 'good',
                title: `${value.crafterId} stays on ${value.keptObjectName}`,
                body: `Crafter removed it from ${formatList(value.clearedObjectNames)}, kept the previous file in model/backup/ and imported the model again. ${
                  value.remainingDuplicates.length === 0
                    ? 'Every ID is now on one object, so the import is compared with the plan below.'
                    : `Still on more than one object: ${formatList(value.remainingDuplicates.map((d) => d.crafterId))}.`
                } ${reloadSentence}`,
              }),
            );
          }}
        />
      )}
    </section>
  );
}

/** The parameters the latest import of this page load reported as changed, for the head. */
function parameterChangesOf(attempt: LastImportAttempt): {
  parameterChanges?: readonly ParameterChange[];
} {
  if (attempt.state !== 'done' || !attempt.result.ok || attempt.result.value.isModelUnchanged) return {};
  const changes = attempt.result.value.parameterChanges;
  // A first import "adds" every parameter: that is not a change worth showing.
  if (changes.every((change) => change.before === null)) return {};
  return { parameterChanges: changes };
}

type ImportNotice =
  { readonly kind: 'running' } | { readonly kind: 'notice'; readonly content: NoticeContent };

function importAttemptNotice(designCode: string, attempt: LastImportAttempt): ImportNotice | null {
  if (attempt.state === 'running') return { kind: 'running' };
  if (attempt.state !== 'done') return null;
  const { result } = attempt;
  if (!result.ok) {
    const content = importFailureNotice(designCode, result.failure);
    return content === null ? null : { kind: 'notice', content };
  }
  if (result.value.isModelUnchanged) {
    return {
      kind: 'notice',
      content: {
        tone: 'quiet',
        title: `${fileName} has not changed since the import before`,
        body: 'Crafter read the same file again. Nothing in the plan changed, and the list below stands.',
      },
    };
  }
  return null;
}

function ReadFailure({
  designCode,
  failure,
  actions,
}: {
  designCode: string;
  failure: Extract<ApiResult<unknown>, { ok: false }>;
  actions: NoticeActions;
}) {
  if (failure.reason === 'no-model') {
    return (
      <EmptyState
        icon="model"
        level="h2"
        title="No model attached"
        body={`${designCode} has no FreeCAD file yet. Attach its .FCStd file in the model view; then import it, and this screen shows what it holds.`}
        action={{
          label: 'Open the model view',
          onClick: () => {
            navigate(designPath(designCode));
          },
        }}
      />
    );
  }
  if (failure.reason === 'not-imported') {
    return (
      <EmptyState
        icon="model"
        level="h2"
        title="The model is not imported yet"
        body={`Crafter has not read the model of ${designCode} since it was attached. FreeCAD reads ${fileName} without changing it; then this screen lists what it found.`}
        action={{ label: 'Import the model', icon: 'model', onClick: actions.onImportAgain }}
      />
    );
  }
  return <FeedbackNotice content={readFailureNotice(designCode, failure)} actions={actions} />;
}

function Reconciled({
  designCode,
  response,
  busy,
  actions,
  onAdopt,
  onOpen,
  onKeep,
}: {
  designCode: string;
  response: ReconciliationResponse;
  busy: boolean;
  actions: NoticeActions;
  onAdopt: (codes: readonly string[]) => void;
  onOpen: (dialog: OpenDialog) => void;
  onKeep: (crafterId: string, keep: string, others: readonly string[]) => void;
}) {
  const { reconciliation, lastImport } = response;
  const changedNotice =
    response.modelState === 'changed-since-import' ? (
      <FeedbackNotice
        content={{
          tone: 'open',
          title: `${fileName} changed since this import`,
          body: `It was saved after Crafter read it${
            lastImport.importedAt === null ? '' : ` at ${formatTime(lastImport.importedAt)}`
          }, so what is listed here is that import, not the file as it is now. Import again to compare the file as it is; until then Crafter writes nothing to it.`,
          action: 'import-again',
        }}
        actions={actions}
      />
    ) : null;
  const staleNotice =
    lastImport.staleObjectNames.length === 0 ? null : (
      <Notice
        tone="quiet"
        title={`${count(lastImport.staleObjectNames.length, 'object was', 'objects were')} not up to date when the model was read`}
      >
        FreeCAD marked {formatList(lastImport.staleObjectNames)} as not recomputed. Crafter read{' '}
        {lastImport.staleObjectNames.length === 1 ? 'its shape' : 'their shapes'} as last saved and repaired
        nothing. To be sure, recompute in FreeCAD, save, and import again. Crafter writes no IDs into a model
        in this state.
      </Notice>
    );

  if (reconciliation.status === 'stopped') {
    return (
      <>
        {changedNotice}
        <StoppedView duplicates={reconciliation.duplicateIds} onKeep={onKeep} />
      </>
    );
  }
  const { counts } = reconciliation;
  const planIsEmpty = planPartCount(reconciliation) === 0;
  return (
    <>
      <Summary reconciliation={reconciliation} />
      {changedNotice}
      {staleNotice}
      {planIsEmpty && counts.toAdopt === 0 && counts.unlinked > 0 ? (
        <Notice tone="quiet" title="This model has no parts yet">
          No object in it carries a CrafterId. A solid becomes a part when you add it: Crafter gives it the
          next free code and writes that code into the model file, so the part keeps its details when you
          rename or reshape it in FreeCAD.
        </Notice>
      ) : null}
      {reconciliation.missing.length === 0 ? null : (
        <MissingSection
          missing={reconciliation.missing}
          unlinked={reconciliation.unlinked}
          onReassign={(code) => {
            onOpen({ kind: 'reassign', code });
          }}
          onDelete={(code) => {
            onOpen({ kind: 'delete', code });
          }}
        />
      )}
      {reconciliation.toAdopt.length === 0 ? null : (
        <ToAdoptSection toAdopt={reconciliation.toAdopt} busy={busy} onAdopt={onAdopt} />
      )}
      {reconciliation.unlinked.length === 0 ? null : (
        <UnlinkedSection
          key={response.importedSha256}
          unlinked={reconciliation.unlinked}
          nextPartCodes={response.nextPartCodes}
          selectAllAtFirst={planIsEmpty && counts.toAdopt === 0}
          onAdd={(objectNames, layerCodes) => {
            onOpen({ kind: 'confirm', objectNames, layerCodes });
          }}
          onReassignTo={(code) => {
            onOpen({ kind: 'reassign', code });
          }}
        />
      )}
      {counts.shapeChanged + counts.moved === 0 ? null : (
        <ChangedSection
          designCode={designCode}
          shapeChanged={reconciliation.shapeChanged}
          movedParts={reconciliation.moved}
        />
      )}
      {response.modelCheck === null ? null : <ModelCheckSection modelCheck={response.modelCheck} />}
      {reconciliation.unchanged.length === 0 ? null : (
        <UnchangedSection designCode={designCode} unchanged={reconciliation.unchanged} />
      )}
    </>
  );
}

function DialogFor({
  dialog,
  response,
  busy,
  onClose,
  onConfirmSolids,
  onReassign,
  onDelete,
  onResolve,
}: {
  dialog: OpenDialog;
  response: ReconciliationResponse;
  busy: boolean;
  onClose: () => void;
  onConfirmSolids: (objectNames: readonly string[], layerCodes: Readonly<Record<string, string>>) => void;
  onReassign: (code: string, objectName: string) => void;
  onDelete: (code: string) => void;
  onResolve: (crafterId: string, keepObjectName: string) => void;
}) {
  const { reconciliation, lastImport } = response;
  const importedAt = lastImport.importedAt;
  switch (dialog.kind) {
    case 'resolve':
      return (
        <ResolveDialog
          crafterId={dialog.crafterId}
          keep={dialog.keep}
          others={dialog.others}
          importedAt={importedAt}
          busy={busy}
          onConfirm={() => {
            onResolve(dialog.crafterId, dialog.keep);
          }}
          onClose={onClose}
        />
      );
    case 'confirm': {
      if (reconciliation.status !== 'reconciled') return null;
      const byName = new Map(reconciliation.unlinked.map((solid) => [solid.objectName, solid]));
      const rows = dialog.objectNames.flatMap((name, i) => {
        const solid = byName.get(name);
        const code = response.nextPartCodes[i];
        const layerCode = dialog.layerCodes[name];
        return solid === undefined || code === undefined || layerCode === undefined
          ? []
          : [{ solid, code, layerCode }];
      });
      return (
        <ConfirmSolidsDialog
          rows={rows}
          importedAt={importedAt}
          busy={busy}
          onConfirm={() => {
            onConfirmSolids(dialog.objectNames, dialog.layerCodes);
          }}
          onClose={onClose}
        />
      );
    }
    case 'reassign': {
      if (reconciliation.status !== 'reconciled') return null;
      const part = reconciliation.missing.find((m) => m.code === dialog.code);
      if (part === undefined) return null;
      return (
        <ReassignDialog
          part={part}
          solids={reconciliation.unlinked}
          importedAt={importedAt}
          busy={busy}
          onConfirm={(objectName) => {
            onReassign(part.code, objectName);
          }}
          onClose={onClose}
        />
      );
    }
    case 'delete': {
      if (reconciliation.status !== 'reconciled') return null;
      const part = reconciliation.missing.find((m) => m.code === dialog.code);
      if (part === undefined) return null;
      return (
        <DeleteDialog
          part={part}
          busy={busy}
          onConfirm={() => {
            onDelete(part.code);
          }}
          onClose={onClose}
        />
      );
    }
  }
}
