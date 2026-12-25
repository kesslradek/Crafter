// The model view (artboards C to H5; roadmap V1.8, V1.9; FR-54, FR-55, FR-56): the parts grouped
// by layer beside the 3D viewer, and the part panel once a part is selected. The selection is the
// one Zustand store's, so the list, the viewer and later the cut list share it. Parts and layers
// can be hidden from the drawing (FR-38), the safety layer never (FR-43), and while anything is
// hidden the viewer's foot says so. Before there is anything to draw, the view says what is
// missing and offers the one action that fixes it.
import {
  Button,
  EmptyState,
  ErrorLine,
  IconSlot,
  Notice,
  PropertyList,
  Text,
  ViewerFrame,
} from '@crafter/ui';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAttachModel, useReconciliation } from '../../api/designs.ts';
import { useDesignParts, usePartsGlb } from '../../api/parts.ts';
import type { DesignView } from '../../app/DesignShell.tsx';
import { count, modelFilePath } from '../../app/format.ts';
import { navigate } from '../../app/navigation.ts';
import { useSelectionInAddress } from '../../app/selection-address.ts';
import { ReadFailure } from '../../app/notices.tsx';
import { settleSummary } from '../../app/settle.ts';
import { reconcilePath } from '../../pages.ts';
import { useSelection } from '../../state/selection.ts';
import { hiddenParts, hideableCodes, hiddenSummary, type HiddenSummary } from '../../state/visibility.ts';
import { readPageViewerColours } from '../../viewer/colours.ts';
import type { ViewerModel } from '../../viewer/model.ts';
import { pointsOfShown } from '../../viewer/framing.ts';
import { ModelViewer, pointsOf, type ViewRequest } from '../../viewer/ModelViewer.tsx';
import { ChangedSinceImportNotice, SettleNotice } from './ModelNotices.tsx';
import { groupByLayer, type ListedPart } from './part-list.ts';
import { PartList } from './PartList.tsx';
import { PartPanel } from './PartPanel.tsx';
import { hiddenSentence } from './visibility-wording.ts';

/** The gestures of the orbit controls, every one named (roadmap V1.8). */
export const viewerHint =
  'Drag to turn, scroll to zoom. To move the view, hold Command and drag, drag with the right button, or press and drag with two fingers on a trackpad. Click a part to select it.';

/** A hidden file input the attach buttons open: the browser's own file chooser. */
function useFileChooser(onFile: (file: File) => void) {
  const input = useRef<HTMLInputElement>(null);
  const element = (
    <input
      ref={input}
      className="cr-sr-only"
      type="file"
      accept=".FCStd,.fcstd"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file !== undefined) onFile(file);
      }}
    />
  );
  return { element, open: () => input.current?.click() };
}

/** H1 and H2: no model yet, or a model not imported yet. */
function BeforeImport({ design }: { design: DesignView }) {
  const { detail } = design;
  const code = detail.design.code;
  const attach = useAttachModel();
  const chooser = useFileChooser((file) => {
    attach.mutate({ designCode: code, file });
  });
  const attachError = attach.data?.ok === false ? attach.data.failure.message : null;
  const attaching = attach.isPending;
  if (detail.model.state === 'none') {
    return (
      <div className="cr-viewer app-viewer-empty">
        {chooser.element}
        <EmptyState
          icon="model"
          title="No model attached"
          body="Attach the FreeCAD file of this design to see it here, list its parts and make its cut list."
          action={{ label: attaching ? 'Copying the model…' : 'Attach FreeCAD file…', onClick: chooser.open }}
          level="h2"
        >
          <p className="cr-t-body">
            Crafter copies the file into the library. From then on, that copy is the one to open and edit in
            FreeCAD.
          </p>
          {attachError === null ? null : <ErrorLine>{attachError}</ErrorLine>}
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="cr-viewer app-viewer-empty">
      {chooser.element}
      <EmptyState
        icon="model"
        title="Model attached, not imported yet"
        body="Importing runs FreeCAD in the background to read the parts and their sizes. It does not change the file. Parts without an ID are then settled on the reconcile screen."
        action={{ label: design.importing ? 'Importing…' : 'Import model', onClick: design.importModel }}
        secondary={{ label: attaching ? 'Copying the model…' : 'Replace file…', onClick: chooser.open }}
        level="h2"
      >
        <PropertyList
          items={[
            {
              term: 'Model file, the one to edit in FreeCAD',
              kind: 'code',
              value: modelFilePath(detail.design.folderPath),
            },
          ]}
        />
        {attachError === null ? null : <ErrorLine>{attachError}</ErrorLine>}
      </EmptyState>
    </div>
  );
}

/**
 * The viewer foot's line while anything is hidden (FR-43's "nobody misses what is hidden", on the
 * screen): how many parts from which layers, and "Show all parts".
 */
function HiddenLine({ summary, onShowAll }: { summary: HiddenSummary; onShowAll: () => void }) {
  return (
    <div className="app-viewer-hidden">
      <span className="app-viewer-hidden-words">
        <IconSlot name="hide" />
        <Text style="body" as="p">
          {hiddenSentence(summary)}
        </Text>
      </span>
      <Button variant="quiet" icon="show" label="Show all parts" onClick={onShowAll} />
    </div>
  );
}

function ViewerPane({
  model,
  parts,
  name,
  missingSelected,
  hiddenIds,
  status,
}: {
  model: ViewerModel;
  parts: readonly ListedPart[];
  name: string;
  missingSelected: ListedPart | undefined;
  /** The parts not drawn. */
  hiddenIds: ReadonlySet<string>;
  /** The foot's line about them, while there are any. */
  status: ReactNode;
}) {
  const selectedId = useSelection((state) => state.selectedId);
  const matchIds = useSelection((state) => state.matchIds);
  const select = useSelection((state) => state.select);
  const [colours] = useState(() => readPageViewerColours(document.documentElement));
  const [view, setView] = useState<ViewRequest>(() => ({ kind: 'reset', points: pointsOf(model), seq: 0 }));
  const selectable = useMemo(() => new Set(parts.map((p) => p.code)), [parts]);
  const matches = useMemo(() => new Set(matchIds), [matchIds]);
  const selected = parts.find((p) => p.code === selectedId);
  if (!colours.ok)
    return (
      <Notice tone="danger" badge="No paints" title="The viewer cannot draw">
        {colours.message}
      </Notice>
    );
  const selectedMesh = model.parts.find((p) => p.id === selectedId && !hiddenIds.has(p.id));
  const drawnCount = model.parts.filter((p) => !hiddenIds.has(p.id)).length;
  const hiddenWords =
    drawnCount === model.parts.length
      ? ''
      : `, ${count(model.parts.length - drawnCount, 'part', 'parts')} hidden`;
  const label =
    selected === undefined
      ? `${name}, ${count(model.parts.length, 'part', 'parts')}${hiddenWords}, no part selected`
      : selectedMesh === undefined
        ? `${name}; the selected part, ${selected.code}, is not in the model`
        : `${name}, ${selected.code} ${selected.label ?? ''} selected, other parts dimmed${hiddenWords}`;
  return (
    <ViewerFrame
      onReset={() => {
        setView({ kind: 'reset', points: pointsOf(model), seq: view.seq + 1 });
      }}
      onFit={() => {
        // The selection if there is one, else what is drawn; with every part hidden, the whole model.
        const points =
          selectedMesh === undefined
            ? pointsOfShown(model, hiddenIds)
            : [selectedMesh.geometry.getAttribute('position').array];
        setView({ kind: 'fit', points, seq: view.seq + 1 });
      }}
      hint={viewerHint}
      status={status}
      {...(selected === undefined
        ? {}
        : {
            onClearSelection: () => {
              select(null);
            },
          })}
      {...(missingSelected === undefined
        ? {}
        : {
            note: (
              <Notice tone="quiet" title={`${missingSelected.code} is not in the model`}>
                Its geometry is missing from the last import, so there is nothing to highlight. Its record is
                kept.
              </Notice>
            ),
          })}
    >
      <ModelViewer
        model={model}
        colours={colours.colours}
        selectedId={selected === undefined ? null : selected.code}
        matchIds={matches}
        selectableIds={selectable}
        hiddenIds={hiddenIds}
        onSelect={select}
        label={label}
        view={view}
        probe={import.meta.env.DEV}
      />
    </ViewerFrame>
  );
}

function ImportedModel({ design }: { design: DesignView }) {
  const { detail } = design;
  const code = detail.design.code;
  const partsRead = useDesignParts(code, true);
  const reconciliationRead = useReconciliation(code, true);
  const partsValue = partsRead.data?.ok === true ? partsRead.data.value : undefined;
  const glb = usePartsGlb(code, partsValue?.importedSha256);
  const selectedId = useSelection((state) => state.selectedId);
  const matchIds = useSelection((state) => state.matchIds);
  const select = useSelection((state) => state.select);
  const showMatches = useSelection((state) => state.showMatches);
  const hiddenCodes = useSelection((state) => state.hiddenByDesign[code]);
  const hide = useSelection((state) => state.hide);
  const show = useSelection((state) => state.show);
  const showAll = useSelection((state) => state.showAll);
  const keepHidden = useSelection((state) => state.keepHidden);
  const [find, setFind] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const viewSection = useRef<HTMLElement>(null);
  const [colours] = useState(() => readPageViewerColours(document.documentElement));
  const importedAt = detail.draft?.importedAt ?? null;
  useSelectionInAddress(code);

  // A selection made in the viewer brings its row into view in the list, and so does a change of
  // the selected part's layer, which moves its row to another group.
  const selectedLayerCode = partsValue?.parts.find((p) => p.code === selectedId)?.layerCode;
  useEffect(() => {
    list.current?.querySelector('.cr-row-selected')?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, selectedLayerCode]);

  // After an import, a part no longer drawn leaves the hidden set, so it is not hidden when it
  // comes back; a part new to the drawing was never in it, so it is shown. A part moved onto the
  // safety layer leaves it too (`hideableCodes`).
  const plannedParts = partsValue?.parts;
  useEffect(() => {
    if (plannedParts === undefined) return;
    keepHidden(code, hideableCodes(plannedParts));
  }, [code, plannedParts, keepHidden]);

  const openReconcile = () => {
    navigate(reconcilePath(code));
  };
  const notices = () => {
    const reconciliation =
      reconciliationRead.data?.ok === true ? reconciliationRead.data.value.reconciliation : undefined;
    const summary = reconciliation === undefined ? undefined : settleSummary(reconciliation);
    const missingNames =
      reconciliation?.status === 'reconciled'
        ? reconciliation.missing.map((m) => [m.code, m.lastLabel].filter((w) => w !== null).join(' '))
        : [];
    return (
      <>
        {detail.model.state === 'changed-since-import' ? (
          <ChangedSinceImportNotice
            importing={design.importing}
            importedAt={importedAt}
            onImport={design.importModel}
          />
        ) : null}
        {summary !== undefined && !summary.isStopped && (summary.toSettle > 0 || summary.changed > 0) ? (
          <SettleNotice
            summary={summary}
            missingNames={missingNames}
            importedAt={importedAt}
            onOpenReconcile={openReconcile}
          />
        ) : null}
      </>
    );
  };

  if (partsRead.data === undefined) {
    return (
      <p className="cr-t-body cr-muted" role="status">
        Reading the parts of {code}.
      </p>
    );
  }
  if (!partsRead.data.ok) {
    const failure = partsRead.data;
    if (failure.reason === 'import-stopped') {
      return (
        <Notice
          tone="danger"
          badge="Import stopped"
          title="The last import stopped on IDs used twice"
          actions={[{ variant: 'secondary', label: 'Open reconcile', onClick: openReconcile }]}
        >
          {`${failure.message} Nothing can be drawn until each ID is on one object. Choose which object keeps it on the reconcile screen.`}
        </Notice>
      );
    }
    if (failure.reason === 'not-imported') {
      return (
        <Notice
          tone="danger"
          badge="Import failed"
          title="The results of the last import are missing"
          actions={[
            {
              variant: 'secondary',
              label: design.importing ? 'Importing…' : 'Import again',
              disabled: design.importing,
              onClick: design.importModel,
            },
          ]}
        >
          {`${failure.message} Importing again rebuilds them from the model file.`}
        </Notice>
      );
    }
    return <ReadFailure what={`the parts of ${code}`} failure={failure} />;
  }
  const parts = partsRead.data.value.parts;
  const groups = groupByLayer(parts, find);
  // What is hidden now: the store's set, less anything no longer drawn (before the effect above runs).
  const hidden = new Set(hiddenParts(parts, new Set(hiddenCodes)).map((part) => part.code));
  const summary = hiddenSummary(
    parts,
    hidden,
    groupByLayer(parts, '').map((group) => group.layerCode),
  );
  const selected = parts.find((p) => p.code === selectedId);
  const model = glb.data?.ok === true ? glb.data.value : undefined;
  const labelOf = (partCode: string) => parts.find((p) => p.code === partCode)?.label ?? partCode;
  const toAdopt =
    reconciliationRead.data?.ok === true &&
    reconciliationRead.data.value.reconciliation.status === 'reconciled'
      ? reconciliationRead.data.value.reconciliation.counts.toAdopt
      : 0;

  return (
    <>
      {notices()}
      <div className="app-model">
        <div ref={list} className="app-model-list-col">
          <PartList
            groups={groups}
            parts={parts}
            find={find}
            onFind={setFind}
            selectedId={selected?.code ?? null}
            onSelect={select}
            hidden={hidden}
            onHide={(targets) => {
              hide(code, targets);
            }}
            onShow={(codes) => {
              show(code, codes);
            }}
            empty={
              toAdopt > 0
                ? `No parts in the plan yet. The model has ${count(toAdopt, 'part', 'parts')} with IDs to adopt on the reconcile screen.`
                : 'No parts in the plan yet. Settle what the import found on the reconcile screen.'
            }
          />
        </div>
        <section ref={viewSection} className="app-model-view" aria-label="Model">
          {glb.data === undefined ? (
            <div className="cr-viewer">
              <p className="cr-t-body cr-muted" role="status">
                Reading the drawing of the last import.
              </p>
            </div>
          ) : !glb.data.ok ? (
            <ReadFailure what="the drawing of the last import" failure={glb.data} />
          ) : model === undefined ? null : (
            <ViewerPane
              key={partsRead.data.value.importedSha256}
              model={model}
              parts={parts}
              name={detail.design.name}
              missingSelected={
                selected !== undefined && selected.modelState === 'missing' ? selected : undefined
              }
              hiddenIds={hidden}
              status={
                summary === null ? undefined : (
                  <HiddenLine
                    summary={summary}
                    onShowAll={() => {
                      // The line goes with what it reports; focus moves to "Fit model" beside it,
                      // in the same frame, rather than to the page.
                      viewSection.current
                        ?.querySelector<HTMLButtonElement>('button[aria-label="Fit model"]')
                        ?.focus();
                      showAll(code);
                    }}
                  />
                )
              }
            />
          )}
        </section>
        {selected === undefined || !colours.ok ? null : (
          <aside className="app-model-panel" aria-label={`Part ${selected.code}`}>
            <PartPanel
              designCode={code}
              partCode={selected.code}
              viewerPart={model?.parts.find((p) => p.id === selected.code)}
              colours={colours.colours}
              labelOf={labelOf}
              reconciliation={
                reconciliationRead.data?.ok === true
                  ? reconciliationRead.data.value.reconciliation
                  : undefined
              }
              importedAt={importedAt}
              showingMatches={matchIds.length > 0}
              onShowMatches={showMatches}
              onSelect={select}
              onClose={() => {
                // Focus goes back to the part's row in the list, so the keyboard keeps its place.
                list.current?.querySelector<HTMLButtonElement>('.cr-rowbtn[aria-pressed="true"]')?.focus();
                select(null);
              }}
            />
          </aside>
        )}
      </div>
    </>
  );
}

export function ModelPage({ design }: { design: DesignView }) {
  switch (design.detail.model.state) {
    case 'none':
    case 'not-imported':
      return <BeforeImport design={design} />;
    case 'changed-since-import':
    case 'imported':
      return <ImportedModel design={design} />;
  }
}
