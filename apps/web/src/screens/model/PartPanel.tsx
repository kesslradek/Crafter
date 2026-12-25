// The part panel (roadmap V1.9, FR-56, FR-60; artboards D to H5), opened by selecting a part:
// the part's own preview, what the model says, the owner's record and its editing, the identical
// parts, and the cut list row with what is missing. This container reads the part's record and
// sends the commands; the groups only draw.
import type { PartCompletenessReason, PartRecordResponse, Reconciliation } from '@crafter/schema/api';
import {
  Dialog,
  ErrorLine,
  Notice,
  Panel,
  PanelHead,
  PartPreview,
  Text,
  TextField,
  type ViewerColours,
} from '@crafter/ui';
import { useMemo, useState } from 'react';
import { useCreateMaterial, useMaterials } from '../../api/materials.ts';
import {
  useConfirmIdenticalGroup,
  usePartCommand,
  usePartRecord,
  useSplitFromIdenticalGroup,
  type PartCommand,
} from '../../api/parts.ts';
import type { CommandFailure } from '../../api/command.ts';
import { theImportOf } from '../../app/format.ts';
import { partStateBadge } from '../../app/labels.ts';
import { navigate } from '../../app/navigation.ts';
import { ReadFailure } from '../../app/notices.tsx';
import { cutListPartPath, reconcilePath } from '../../pages.ts';
import type { ViewerPart } from '../../viewer/model.ts';
import type { ViewRequest } from '../../viewer/ModelViewer.tsx';
import { PartPreviewCanvas } from '../../viewer/PartPreviewCanvas.tsx';
import {
  CutListSection,
  FromModelSection,
  IdenticalSection,
  LastSeenSection,
  ToSettleSection,
  WhatChangedSection,
} from './PanelSections.tsx';
import { recordSummary, type PartRecord } from './record.ts';
import { fieldIds, RecordSection, type Refusal } from './RecordSection.tsx';

export interface PartPanelProps {
  readonly designCode: string;
  readonly partCode: string;
  readonly viewerPart: ViewerPart | undefined;
  readonly colours: ViewerColours;
  /** The part's name in the model, from the parts read, while its record is read. */
  readonly labelOf: (code: string) => string;
  readonly reconciliation: Reconciliation | undefined;
  /** When the model was last imported, for "at the import of 16:42"; null when not recorded. */
  readonly importedAt: string | null;
  readonly showingMatches: boolean;
  readonly onShowMatches: (codes: readonly string[]) => void;
  readonly onSelect: (code: string) => void;
  readonly onClose: () => void;
}

const fieldOfCommand = (name: PartCommand['name']): Refusal['field'] => {
  switch (name) {
    case 'setPartMaterial':
      return 'material';
    case 'setPartKind':
      return 'kind';
    case 'setPartLayer':
      return 'layer';
    case 'setGrainDirection':
      return 'grain';
    case 'setRoughSize':
      return 'rough-size';
    case 'setLengthSource':
      return 'length';
  }
};

const refusalOf = (name: PartCommand['name'], failure: CommandFailure): Refusal => ({
  field: fieldOfCommand(name),
  message: failure.message,
  ...(failure.roughSizeConflicts === undefined ? {} : { conflicts: failure.roughSizeConflicts }),
});

const fieldOfReason = (reason: PartCompletenessReason): string | null => {
  switch (reason) {
    case 'kind-not-set':
      return fieldIds.kind;
    case 'no-material':
      return fieldIds.material;
    case 'grain-not-chosen':
    case 'grain-to-choose-again':
      return fieldIds.grain;
    case 'no-length':
    case 'length-parameter-missing':
      return fieldIds.length;
    case 'rough-size-too-small':
      return fieldIds.roughSize;
    case 'no-geometry':
    case 'group-shapes-differ':
      return null;
  }
};

/** Moves focus to the first control of a field once the edit view has drawn it. */
function focusField(id: string) {
  requestAnimationFrame(() => {
    document.getElementById(id)?.querySelector<HTMLElement>('button, input, select')?.focus();
  });
}

function AddMaterialDialog({
  saving,
  error,
  onSave,
  onClose,
}: {
  saving: boolean;
  error: string | null;
  onSave: (name: string, densityKgM3: number | null) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [density, setDensity] = useState('');
  const densityValue = density.trim() === '' ? null : Number(density.trim().replace(',', '.'));
  const densityWrong = densityValue !== null && !(Number.isFinite(densityValue) && densityValue > 0);
  return (
    <Dialog
      id="add-material"
      title="Add a material?"
      cancel={{ label: 'Cancel' }}
      confirm={{
        variant: 'primary',
        label: saving ? 'Adding…' : 'Add material',
        disabled: saving || name.trim() === '' || densityWrong,
        onClick: () => {
          onSave(name.trim(), densityValue);
        },
      }}
      closeLabel="Close without adding"
      onClose={onClose}
      details={
        <>
          <TextField
            label="Name"
            value={name}
            onChange={setName}
            width="auto"
            help="Such as Brass, or Aluminium, anodised."
          />
          {densityWrong ? (
            <TextField
              label="Density in kg/m³ (optional)"
              value={density}
              onChange={setDensity}
              error={`${density} is not a density. Type a number of kilograms per cubic metre, such as 8500.`}
            />
          ) : (
            <TextField
              label="Density in kg/m³ (optional)"
              value={density}
              onChange={setDensity}
              help="If you know it."
            />
          )}
          {error === null ? null : <ErrorLine>{error}</ErrorLine>}
        </>
      }
    >
      The material is added to this library and chosen for this part. It is never a wood, so a part of it has
      no grain and no rough size.
    </Dialog>
  );
}

function SplitDialog({
  part,
  splitCode,
  saving,
  error,
  onSplit,
  onClose,
}: {
  part: PartRecord;
  splitCode: string;
  saving: boolean;
  error: string | null;
  onSplit: () => void;
  onClose: () => void;
}) {
  const { group } = part;
  const leader = group.leaderCode ?? part.code;
  const members = group.memberCodes;
  const next = members.find((code) => code !== leader);
  const isLeader = splitCode === leader;
  return (
    <Dialog
      id="split-part"
      title={`Split ${splitCode} out of the group?`}
      cancel={{ label: 'Cancel' }}
      confirm={{
        variant: 'primary',
        label: saving ? 'Splitting…' : `Split ${splitCode} out`,
        disabled: saving,
        onClick: onSplit,
      }}
      closeLabel="Close without splitting"
      onClose={onClose}
      details={
        <>
          <Text style="body" as="p">
            {isLeader
              ? `${next ?? 'The next part'} then leads the group and takes its record. The cut list shows ${next ?? 'it'} with quantity ${members.length - 1}, and ${splitCode} on a row of its own. Crafter will not propose ${splitCode} for this group again.`
              : `The cut list then shows ${leader} with quantity ${members.length - 1}, and ${splitCode} on a row of its own. Crafter will not propose ${splitCode} for this group again.`}
          </Text>
          {error === null ? null : <ErrorLine>{error}</ErrorLine>}
        </>
      }
    >
      {`${splitCode} gets a record of its own, starting as a copy of ${leader}'s: ${recordSummary(part)}, no rough size. From then on the two are edited apart. The model file is not touched.`}
    </Dialog>
  );
}

function PreviewOf({
  part,
  viewerPart,
  colours,
}: {
  part: PartRecord;
  viewerPart: ViewerPart | undefined;
  colours: ViewerColours;
}) {
  const points = useMemo(
    () => (viewerPart === undefined ? [] : [viewerPart.geometry.getAttribute('position').array]),
    [viewerPart],
  );
  // The first view waits for the drawing: after a reload the panel can open (the part is in the
  // address) before `parts.glb` has been read, and it must draw the part once it arrives.
  const first = useMemo<ViewRequest | null>(
    () => (viewerPart === undefined ? null : { kind: 'reset', points, seq: 0 }),
    [viewerPart, points],
  );
  const [asked, setView] = useState<ViewRequest | null>(null);
  const view = asked ?? first;
  const name = part.fromModel?.label ?? part.lastSeen?.label ?? part.code;
  if (viewerPart === undefined || view === null) {
    return (
      <PartPreview
        missing={
          part.modelState === 'missing'
            ? {
                title: 'Not in the model',
                reason: `${part.code} is not in the last import, so there is nothing to draw.`,
              }
            : { title: 'No solid to draw', reason: `${part.code} has no solid in the last import.` }
        }
      />
    );
  }
  return (
    <PartPreview
      label={`${name} on its own`}
      caption="Turns on its own, not with the model"
      onReset={() => {
        setView({ kind: 'reset', points, seq: view.seq + 1 });
      }}
      onFit={() => {
        setView({ kind: 'fit', points, seq: view.seq + 1 });
      }}
    >
      <PartPreviewCanvas part={viewerPart} colours={colours} label={`${name} on its own`} view={view} />
    </PartPreview>
  );
}

function headStatus(part: PartRecord, importedAt: string | null) {
  const caption = `${part.modelState === 'missing' ? 'since' : 'at'} ${theImportOf(importedAt)}`;
  return { badge: partStateBadge(part.modelState), caption };
}

function LoadedPanel({
  designCode,
  response,
  props,
}: {
  designCode: string;
  response: PartRecordResponse;
  props: PartPanelProps;
}) {
  const part = response.part;
  const materials = useMaterials();
  const command = usePartCommand();
  const createMaterial = useCreateMaterial();
  const confirm = useConfirmIdenticalGroup();
  const split = useSplitFromIdenticalGroup();
  const [editing, setEditing] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [addingMaterial, setAddingMaterial] = useState(false);
  const [splitCode, setSplitCode] = useState<string | null>(null);
  const name = part.fromModel?.label ?? part.lastSeen?.label ?? props.labelOf(part.code);
  const reconciled = props.reconciliation?.status === 'reconciled' ? props.reconciliation : undefined;
  const openReconcile = () => {
    navigate(reconcilePath(designCode));
  };

  const send = (next: PartCommand) => {
    setRefusal(null);
    command.mutate(next, {
      onSuccess: (result) => {
        if (!result.ok) setRefusal(refusalOf(next.name, result.failure));
      },
    });
  };
  const ref = { designCode, code: part.code };

  const isFollower = part.group.role === 'follower';
  const leaderCode = part.group.leaderCode;

  return (
    <Panel>
      <PanelHead
        code={part.code}
        name={name}
        closeLabel="Close part panel"
        onClose={props.onClose}
        status={headStatus(part, props.importedAt)}
      />
      <PreviewOf
        key={`preview-${part.code}`}
        part={part}
        viewerPart={props.viewerPart}
        colours={props.colours}
      />
      {isFollower && leaderCode !== null ? (
        <Notice
          tone="raised"
          title={`Identical to ${leaderCode}`}
          actions={[
            {
              variant: 'secondary',
              label: `Open ${leaderCode}`,
              onClick: () => {
                props.onSelect(leaderCode);
              },
            },
          ]}
        >
          {`${part.code} has no record of its own: it is ${leaderCode}'s, ${recordSummary(part)}. Edit it on ${leaderCode}, or split ${part.code} out of the group.`}
        </Notice>
      ) : null}
      {part.modelState === 'shape-changed' || part.modelState === 'moved' ? (
        <WhatChangedSection
          changed={reconciled?.shapeChanged.find((p) => p.code === part.code)}
          moved={reconciled?.moved.find((p) => p.code === part.code)}
          importedAt={props.importedAt}
          onOpenReconcile={openReconcile}
        />
      ) : null}
      {part.modelState === 'missing' ? <LastSeenSection part={part} /> : <FromModelSection part={part} />}
      <RecordSection
        key={`record-${part.code}`}
        part={part}
        lengthParameters={response.lengthParameters}
        materials={materials.data?.ok === true ? materials.data.value.materials : null}
        editing={editing && part.record.isOwn}
        saving={command.isPending}
        refusal={refusal}
        title={
          part.modelState === 'missing'
            ? 'Your record, kept'
            : isFollower
              ? `${leaderCode ?? 'The leader'}'s record`
              : 'Your record'
        }
        caption={
          isFollower
            ? `Used for every part of the group. Edit it on ${leaderCode ?? 'the leading part'}.`
            : part.modelState === 'shape-changed'
              ? 'Not changed by the import. Check it still fits the new size.'
              : 'Kept by Crafter. Never written to the model.'
        }
        onEdit={() => {
          setRefusal(null);
          setEditing(true);
        }}
        onDone={() => {
          setEditing(false);
          setRefusal(null);
        }}
        onMaterial={(materialCode) => {
          send({ name: 'setPartMaterial', request: { ...ref, materialCode } });
        }}
        onLayer={(layerCode) => {
          send({ name: 'setPartLayer', request: { ...ref, layerCode } });
        }}
        onKind={(kind) => {
          send({ name: 'setPartKind', request: { ...ref, kind } });
        }}
        onGrain={(direction) => {
          send({
            name: 'setGrainDirection',
            request: { ...ref, direction: direction === null ? null : [...direction] },
          });
        }}
        onRoughSize={(roughSize) => {
          send({ name: 'setRoughSize', request: { ...ref, roughSize } });
        }}
        onLengthSource={(source) => {
          send({ name: 'setLengthSource', request: { ...ref, source } });
        }}
        onAddMaterial={() => {
          createMaterial.reset();
          setAddingMaterial(true);
        }}
      />
      {part.modelState === 'missing' ? (
        <ToSettleSection
          suggestedSolids={reconciled?.missing.find((m) => m.code === part.code)?.suggestedSolids ?? []}
          onOpenReconcile={openReconcile}
        />
      ) : null}
      <IdenticalSection
        key={`group-${part.code}-${part.group.role}`}
        part={part}
        labelOf={props.labelOf}
        showing={props.showingMatches}
        onShow={props.onShowMatches}
        confirming={confirm.isPending}
        refusal={confirm.data?.ok === false ? confirm.data.failure.message : null}
        onConfirm={(codes) => {
          confirm.mutate({ designCode, codes: [...codes] });
        }}
        onSplit={(code) => {
          split.reset();
          setSplitCode(code);
        }}
      />
      <CutListSection
        part={part}
        onShowCutList={() => {
          navigate(cutListPartPath(designCode, part.code));
        }}
        onFix={(reason) => {
          if (reason === 'no-geometry') {
            openReconcile();
            return;
          }
          const id = fieldOfReason(reason);
          if (id === null) return;
          if (isFollower && leaderCode !== null) {
            props.onSelect(leaderCode);
            return;
          }
          setEditing(true);
          focusField(id);
        }}
      />
      {addingMaterial ? (
        <AddMaterialDialog
          saving={createMaterial.isPending}
          error={createMaterial.data?.ok === false ? createMaterial.data.failure.message : null}
          onSave={(materialName, densityKgM3) => {
            createMaterial.mutate(
              { name: materialName, densityKgM3 },
              {
                onSuccess: (result) => {
                  if (!result.ok) return;
                  setAddingMaterial(false);
                  send({
                    name: 'setPartMaterial',
                    request: { ...ref, materialCode: result.value.material.code },
                  });
                },
              },
            );
          }}
          onClose={() => {
            setAddingMaterial(false);
          }}
        />
      ) : null}
      {splitCode === null ? null : (
        <SplitDialog
          part={part}
          splitCode={splitCode}
          saving={split.isPending}
          error={split.data?.ok === false ? split.data.failure.message : null}
          onSplit={() => {
            split.mutate(
              { designCode, code: splitCode },
              {
                onSuccess: (result) => {
                  if (result.ok) setSplitCode(null);
                },
              },
            );
          }}
          onClose={() => {
            setSplitCode(null);
          }}
        />
      )}
    </Panel>
  );
}

export function PartPanel(props: PartPanelProps) {
  const record = usePartRecord(props.designCode, props.partCode);
  if (record.data === undefined) {
    return (
      <Panel>
        <PanelHead
          code={props.partCode}
          name={props.labelOf(props.partCode)}
          closeLabel="Close part panel"
          onClose={props.onClose}
        />
        <p className="cr-t-body cr-muted" role="status">
          {`Reading the record of ${props.partCode}.`}
        </p>
      </Panel>
    );
  }
  if (!record.data.ok) {
    return (
      <Panel>
        <PanelHead
          code={props.partCode}
          name={props.labelOf(props.partCode)}
          closeLabel="Close part panel"
          onClose={props.onClose}
        />
        <ReadFailure what={`the record of ${props.partCode}`} failure={record.data} />
      </Panel>
    );
  }
  return (
    <LoadedPanel
      key={props.partCode}
      designCode={props.designCode}
      response={record.data.value}
      props={props}
    />
  );
}
