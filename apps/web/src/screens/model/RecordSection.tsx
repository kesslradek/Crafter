// "Your record" in the part panel (artboards D, E, F; roadmap V1.9, FR-60): read, or edited one
// field at a time. Each change is its own command; the panel shows what the server saved, and a
// refusal as the server words it, naming the part. Fields that do not apply are not shown (D16).
// Takes data and callbacks; fetches nothing.
import type {
  Material,
  PartRecordResponse,
  RoughSize,
  RoughSizeConflict,
  SetLengthSourceRequest,
} from '@crafter/schema/api';
import { partKinds, type PartKind } from '@crafter/schema/closed-sets';
import {
  Button,
  DimensionField,
  ErrorLine,
  LayerLabel,
  Link,
  MaterialLabel,
  MaterialPicker,
  MissingValue,
  Notice,
  PanelGroup,
  PropertyList,
  RadioGroup,
  Select,
  SourceMark,
  Text,
  ValueStack,
  type Property,
} from '@crafter/ui';
import { useState } from 'react';
import { formatLengthMm, formatTwlMm } from '../../app/format.ts';
import { kindDescription, kindName, layerChoices, layerOf } from '../../app/labels.ts';
import { formatSizeMm } from '../../viewer/format.ts';
import {
  dimensionsText,
  grainChoices,
  grainNotUsed,
  parseMm,
  plainOption,
  woodOption,
  type PartRecord,
} from './record.ts';

/** A command the server refused, kept to show beside the field it was about. */
export interface Refusal {
  readonly field: 'material' | 'kind' | 'layer' | 'grain' | 'rough-size' | 'length';
  readonly message: string;
  readonly conflicts?: readonly RoughSizeConflict[];
}

export interface RecordCallbacks {
  readonly onMaterial: (materialCode: string | null) => void;
  readonly onKind: (kind: PartKind) => void;
  readonly onLayer: (layerCode: string) => void;
  readonly onGrain: (direction: readonly [number, number, number] | null) => void;
  readonly onRoughSize: (size: RoughSize | null) => void;
  readonly onLengthSource: (source: SetLengthSourceRequest['source']) => void;
  readonly onAddMaterial: () => void;
}

export interface RecordSectionProps extends RecordCallbacks {
  readonly part: PartRecord;
  readonly lengthParameters: PartRecordResponse['lengthParameters'];
  /** Null while the materials are being read. */
  readonly materials: readonly Material[] | null;
  readonly editing: boolean;
  readonly saving: boolean;
  readonly refusal: Refusal | null;
  readonly onEdit: () => void;
  readonly onDone: () => void;
  /** "Your record, kept" for a part missing from the model (H5). */
  readonly title: string;
  readonly caption: string;
}

/** Ids of the fields, so a "fix" elsewhere in the panel can move focus to them. */
export const fieldIds = {
  material: 'part-field-material',
  kind: 'part-field-kind',
  layer: 'part-field-layer',
  grain: 'part-field-grain',
  roughSize: 'part-field-rough',
  length: 'part-field-length',
} as const;

function materialValue(part: PartRecord, materials: readonly Material[] | null) {
  const chosen = part.record.material;
  if (chosen === null) return undefined;
  const full = materials?.find((m) => m.code === chosen.code);
  const wood = full === undefined ? null : woodOption(full);
  return wood ?? { name: chosen.name };
}

function readItems(part: PartRecord): Property[] {
  const { record, resolved } = part;
  const items: Property[] = [];
  const wood =
    record.material !== null && record.material.isWood
      ? woodOption({ ...emptyMaterial, ...record.material })
      : null;
  items.push(
    record.material === null
      ? { term: 'Material', kind: 'missing', value: 'None' }
      : {
          term: 'Material',
          kind: 'plain',
          value:
            wood === null ? (
              <Text style="body">{record.material.name}</Text>
            ) : (
              <MaterialLabel wood={wood.wood}>
                <Text style="body">{record.material.name}</Text>
              </MaterialLabel>
            ),
        },
  );
  items.push(
    record.kind === null
      ? { term: 'Kind', kind: 'missing', value: 'Not set' }
      : { term: 'Kind', kind: 'plain', value: <Text style="body">{kindName(record.kind)}</Text> },
  );
  const notUsed = grainNotUsed(part);
  if (resolved.hasGrainAndRoughSize && resolved.lengthSource.isBoxTheSize) {
    const { grain } = resolved;
    items.push({
      term: 'Grain along',
      kind: 'plain',
      value:
        grain.state === 'default' || grain.state === 'chosen' ? (
          <ValueStack>
            <Text style="dimension">{formatLengthMm(grain.lengthMm)}</Text>
            {grain.state === 'default' ? (
              <Text style="caption" muted>
                The longest size, until you choose
              </Text>
            ) : null}
          </ValueStack>
        ) : grain.state === 'to-choose' ? (
          <MissingValue
            word="Not chosen"
            reason="The longest side is less than twice the next, so Crafter does not guess."
          />
        ) : grain.state === 'to-choose-again' ? (
          <MissingValue
            word="Choose again"
            reason="The direction chosen before is none of its directions now."
          />
        ) : (
          <Text style="body" muted>
            Not known until the part has a size
          </Text>
        ),
    });
    items.push(
      resolved.roughSize.state === 'entered'
        ? {
            term: 'Rough size',
            kind: 'dimension',
            value: formatTwlMm(
              resolved.roughSize.size.thicknessMm,
              resolved.roughSize.size.widthMm,
              resolved.roughSize.size.lengthMm,
            ),
          }
        : { term: 'Rough size', kind: 'missing', value: 'Not set' },
    );
  } else if (notUsed !== null && resolved.lengthSource.isBoxTheSize) {
    items.push({ term: 'Grain, rough size', kind: 'missing', value: notUsed });
  }
  if (!resolved.lengthSource.isBoxTheSize) {
    const { dimensions } = resolved;
    items.push({
      term: 'Length',
      kind: 'plain',
      value:
        dimensions.kind === 'length-only' ? (
          <ValueStack>
            <Text style="dimension">{formatLengthMm(dimensions.lengthMm)}</Text>
            {dimensions.source === 'parameter' && dimensions.parameterName !== null ? (
              <SourceMark source="parameter" parameter={dimensions.parameterName} />
            ) : (
              <SourceMark source="typed" />
            )}
          </ValueStack>
        ) : (
          <MissingValue
            word="No length"
            reason="Its box is not its size. Take its length from a parameter, or type it."
          />
        ),
    });
  }
  const layer = layerOf(part.layerCode);
  items.push({
    term: 'Layer',
    kind: 'plain',
    value:
      layer === undefined ? (
        <Text style="body">{part.layerCode}</Text>
      ) : (
        <LayerLabel layer={layer.layer} name={layer.name} />
      ),
  });
  return items;
}

/** The fields of a Material the picker reads, for a material known only by its reference. */
const emptyMaterial: Material = {
  code: 'none',
  name: '',
  isWood: false,
  addedAt: null,
  latinName: null,
  czechName: null,
  isCommon: null,
  densityKgM3: null,
  hardnessKn: null,
  steamBendingRating: null,
  outdoorRating: null,
  durabilityClassMin: null,
  durabilityClassMax: null,
  outdoorNote: null,
  cautionNote: null,
  typicalUses: [],
};

function matchesSearch(material: Material, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (needle === '') return true;
  return [material.name, material.latinName, material.czechName].some(
    (text) => text !== null && text.toLowerCase().includes(needle),
  );
}

function MaterialField({
  part,
  materials,
  onMaterial,
  onAddMaterial,
  refusal,
}: Pick<RecordSectionProps, 'part' | 'materials' | 'onMaterial' | 'onAddMaterial'> & {
  refusal: Refusal | null;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const list = (materials ?? []).filter((m) => matchesSearch(m, search));
  const woods = list.map(woodOption).filter((o) => o !== null);
  const plain = list.map(plainOption).filter((o) => o !== null);
  const chosen = part.record.material;
  const chosenWood = woods.find((w) => w.wood === chosen?.code);
  return (
    <div id={fieldIds.material} className="app-field-stack">
      <MaterialPicker
        label="Material"
        value={materialValue(part, materials)}
        ids={{ label: 'part-material-label', value: 'part-material-value' }}
        open={open}
        onToggle={() => {
          setOpen(!open);
        }}
        onOpenChange={setOpen}
        popover={{
          search: {
            label: 'Find a material',
            placeholder: 'Name, Latin or Czech',
            value: search,
            onChange: setSearch,
          },
          legend: `Woods · ${woods.length}`,
          name: 'part-material',
          options: woods,
          value: chosenWood?.wood,
          onChange: (wood) => {
            setOpen(false);
            onMaterial(wood);
          },
          plain: {
            legend: `Your materials · ${plain.length}`,
            options: plain,
            value: chosen !== null && !chosen.isWood ? chosen.code : undefined,
            onChange: (id) => {
              setOpen(false);
              onMaterial(id);
            },
          },
          footer: (
            <div className="app-pop-foot">
              <Link
                label="Add a material…"
                size="body"
                onClick={() => {
                  setOpen(false);
                  onAddMaterial();
                }}
              />
              {chosen === null ? null : (
                <Link
                  label="Set no material"
                  size="body"
                  onClick={() => {
                    setOpen(false);
                    onMaterial(null);
                  }}
                />
              )}
            </div>
          ),
        }}
      />
      {refusal?.field === 'material' ? <ErrorLine>{refusal.message}</ErrorLine> : null}
      <Text style="caption" muted>
        The 18 woods, then the materials you added. A material you add is never a wood, so it has no grain.
      </Text>
    </div>
  );
}

/**
 * The layer, chosen from the six (FR-31, FR-37). Six options are a select in the design system; a
 * native select can show only words, so the chosen layer is also named below it with its swatch
 * and icon, as the design system wants a layer always shown. It saves when chosen.
 */
function LayerField({
  part,
  onLayer,
  refusal,
}: Pick<RecordSectionProps, 'part' | 'onLayer'> & { refusal: Refusal | null }) {
  const layer = layerOf(part.layerCode);
  return (
    <div id={fieldIds.layer} className="app-field-stack">
      <Select
        label="Layer"
        value={part.layerCode}
        options={layerChoices.map((choice) => ({ value: choice.code, label: choice.name }))}
        onChange={onLayer}
      />
      {layer === undefined ? null : <LayerLabel layer={layer.layer} name={layer.name} />}
      {refusal?.field === 'layer' ? <ErrorLine>{refusal.message}</ErrorLine> : null}
      <Text style="caption" muted>
        {part.group.role === 'leader'
          ? `The trade's layer it belongs to. Its ${part.group.memberCodes.length - 1} identical parts move with it.`
          : part.layerCode === 'safety'
            ? 'The trade’s layer it belongs to. The safety layer is always shown in the model view.'
            : 'The trade’s layer it belongs to.'}
      </Text>
    </div>
  );
}

function GrainField({
  part,
  onGrain,
  refusal,
}: Pick<RecordSectionProps, 'part' | 'onGrain'> & { refusal: Refusal | null }) {
  const { grain, dimensions } = part.resolved;
  const choices = grainChoices(part);
  const axes = part.fromModel?.finishedSize?.axes;
  const value = grain.state === 'default' || grain.state === 'chosen' ? String(grain.sizeIndex) : undefined;
  const longest = choices[0];
  const next = choices[1];
  return (
    <div id={fieldIds.grain}>
      <RadioGroup
        legend="Grain runs along"
        name="part-grain"
        value={value}
        options={choices.map((choice) => ({
          value: String(choice.sizeIndex),
          label: formatLengthMm(choice.lengthMm),
          figure: true,
          ...(grain.state === 'default' && choice.sizeIndex === grain.sizeIndex
            ? { description: 'The longest. Crafter’s choice until you make one' }
            : {}),
        }))}
        onChange={(index) => {
          const axis = axes?.[Number(index)];
          if (axis !== undefined) onGrain(axis);
        }}
      >
        {grain.state === 'to-choose' && longest !== undefined && next !== undefined ? (
          <Notice tone="open" icon="status-open" title="Choose the grain direction">
            {`The longest side, ${formatLengthMm(longest.lengthMm)}, is less than twice the next, ${formatLengthMm(next.lengthMm)}, so Crafter does not guess. Choose the figure the grain runs along; until then the part is incomplete.`}
          </Notice>
        ) : grain.state === 'to-choose-again' ? (
          <Notice tone="open" icon="status-open" title="Choose the grain direction again">
            The direction chosen before is none of the part&apos;s directions after the last import.
          </Notice>
        ) : dimensions.kind === 'measured' ? (
          <Notice
            tone="quiet"
            title={`Cut list: ${formatTwlMm(dimensions.thicknessMm, dimensions.widthMm, dimensions.lengthMm)}`}
          >
            Thickness × width × length. The length is the size along the grain, so it is the figure you choose
            here.
          </Notice>
        ) : null}
        {grain.state === 'chosen' ? (
          <div>
            <Link
              label="Clear the choice"
              size="body"
              onClick={() => {
                onGrain(null);
              }}
            />
          </div>
        ) : null}
        {refusal?.field === 'grain' ? <ErrorLine>{refusal.message}</ErrorLine> : null}
      </RadioGroup>
    </div>
  );
}

const roughText = (value: number | undefined) => (value === undefined ? '' : String(value));

function RoughSizeField({
  part,
  onRoughSize,
  refusal,
  saving,
}: Pick<RecordSectionProps, 'part' | 'onRoughSize' | 'saving'> & { refusal: Refusal | null }) {
  const stored = part.record.roughSize;
  const [thickness, setThickness] = useState(roughText(stored?.thicknessMm));
  const [width, setWidth] = useState(roughText(stored?.widthMm));
  const [length, setLength] = useState(roughText(stored?.lengthMm));
  const [typing, setTyping] = useState<string | null>(null);
  const { roughSize, dimensions } = part.resolved;
  const conflicts =
    refusal?.field === 'rough-size'
      ? (refusal.conflicts ?? [])
      : roughSize.state === 'entered'
        ? roughSize.conflicts
        : [];
  const conflictOf = (direction: RoughSizeConflict['direction']) =>
    conflicts.find((c) => c.direction === direction);
  const field = (
    label: string,
    direction: RoughSizeConflict['direction'],
    value: string,
    onChange: (v: string) => void,
  ) => {
    const conflict = conflictOf(direction);
    return conflict === undefined ? (
      <DimensionField label={label} unit="mm" value={value} onChange={onChange} width="auto" />
    ) : (
      <DimensionField
        label={label}
        unit="mm"
        value={value}
        onChange={onChange}
        width="auto"
        error={`At least ${formatLengthMm(conflict.finishedMm)}`}
      />
    );
  };
  const save = () => {
    const t = parseMm(thickness);
    const w = parseMm(width);
    const l = parseMm(length);
    if (t === null || w === null || l === null) {
      setTyping('Type all three figures in millimetres, each more than 0.');
      return;
    }
    setTyping(null);
    onRoughSize({ thicknessMm: t, widthMm: w, lengthMm: l });
  };
  const finished = dimensionsText(dimensions);
  return (
    <fieldset className="cr-group" id={fieldIds.roughSize}>
      <legend>Rough size</legend>
      <div className="app-dims">
        {field('Thickness', 'thickness', thickness, setThickness)}
        {field('Width', 'width', width, setWidth)}
        {field('Length', 'length', length, setLength)}
      </div>
      {typing === null ? null : <ErrorLine>{typing}</ErrorLine>}
      {refusal?.field === 'rough-size' ? <ErrorLine>{refusal.message}</ErrorLine> : null}
      <Text style="caption" muted as="p">
        {finished === null
          ? 'The blank before planing, with the length along the grain.'
          : `The blank before planing, with the length along the grain. Finished: ${finished}`}
      </Text>
      <div className="app-inline-actions">
        <Button variant="secondary" label="Save rough size" disabled={saving} onClick={save} />
        {stored === null ? null : (
          <Link
            label="Clear the rough size"
            size="body"
            onClick={() => {
              setThickness('');
              setWidth('');
              setLength('');
              onRoughSize(null);
            }}
          />
        )}
      </div>
    </fieldset>
  );
}

function LengthField({
  part,
  lengthParameters,
  onLengthSource,
  refusal,
  saving,
}: Pick<RecordSectionProps, 'part' | 'lengthParameters' | 'onLengthSource' | 'saving'> & {
  refusal: Refusal | null;
}) {
  const source = part.resolved.lengthSource;
  const [mode, setMode] = useState<'parameter' | 'typed' | undefined>(
    source.source === 'parameter' || source.source === 'typed' ? source.source : undefined,
  );
  const [typed, setTyped] = useState(source.typedLengthMm === null ? '' : String(source.typedLengthMm));
  const [typing, setTyping] = useState<string | null>(null);
  const firstParameter = lengthParameters[0];
  const chosenParameter = lengthParameters.find((p) => p.name === source.parameterName);
  return (
    <div id={fieldIds.length}>
      <RadioGroup
        legend="Length"
        name="part-length"
        value={mode}
        options={[
          {
            value: 'parameter' as const,
            label: 'From a parameter of the model',
            ...(firstParameter === undefined
              ? { disabled: true, description: 'The model has no parameter in millimetres' }
              : { description: 'Read again at every import, so it follows the model' }),
          },
          { value: 'typed' as const, label: 'Typed in', description: 'Shown as typed wherever it shows' },
        ]}
        onChange={(next) => {
          setMode(next);
          if (next === 'parameter' && firstParameter !== undefined)
            onLengthSource({ kind: 'parameter', parameterName: (chosenParameter ?? firstParameter).name });
        }}
      >
        {mode === 'parameter' && firstParameter !== undefined ? (
          <div className="app-field-stack">
            <Select
              label="Parameter"
              value={(chosenParameter ?? firstParameter).name}
              options={lengthParameters.map((p) => ({
                value: p.name,
                label: `${p.name} · ${formatLengthMm(p.valueMm)}`,
              }))}
              onChange={(name) => {
                onLengthSource({ kind: 'parameter', parameterName: name });
              }}
            />
            {chosenParameter?.comment == null ? null : (
              <Text style="caption" muted>
                {`“${chosenParameter.comment}”, in Params.`}
              </Text>
            )}
          </div>
        ) : null}
        {mode === 'typed' ? (
          <div className="app-inline-actions">
            <DimensionField label="Typed length" unit="mm" value={typed} onChange={setTyped} />
            <Button
              variant="secondary"
              label="Save length"
              disabled={saving}
              onClick={() => {
                const lengthMm = parseMm(typed);
                if (lengthMm === null) {
                  setTyping('Type the length in millimetres, more than 0.');
                  return;
                }
                setTyping(null);
                onLengthSource({ kind: 'typed', lengthMm });
              }}
            />
          </div>
        ) : null}
        {typing === null ? null : <ErrorLine>{typing}</ErrorLine>}
        {refusal?.field === 'length' ? <ErrorLine>{refusal.message}</ErrorLine> : null}
      </RadioGroup>
    </div>
  );
}

export function RecordSection(props: RecordSectionProps) {
  const { part, editing, refusal, saving, title, caption } = props;
  const { resolved } = part;
  if (!editing) {
    return (
      <PanelGroup
        title={title}
        caption={caption}
        {...(part.record.isOwn
          ? { action: { variant: 'secondary', label: 'Edit record', icon: 'edit', onClick: props.onEdit } }
          : {})}
      >
        <PropertyList items={readItems(part)} />
      </PanelGroup>
    );
  }
  const box = part.fromModel?.finishedSize;
  return (
    <PanelGroup title={title} caption="Each change is saved and checked as you make it.">
      <div className="app-fields" aria-label="Your record, being edited">
        <MaterialField
          part={part}
          materials={props.materials}
          onMaterial={props.onMaterial}
          onAddMaterial={props.onAddMaterial}
          refusal={refusal}
        />
        <div id={fieldIds.kind}>
          <RadioGroup
            legend="Kind"
            name="part-kind"
            value={part.record.kind ?? undefined}
            options={partKinds.map((kind) => ({
              value: kind,
              label: kindName(kind),
              description: kindDescription(kind),
            }))}
            onChange={props.onKind}
          >
            {refusal?.field === 'kind' ? <ErrorLine>{refusal.message}</ErrorLine> : null}
          </RadioGroup>
        </div>
        <LayerField part={part} onLayer={props.onLayer} refusal={refusal} />
        {!resolved.lengthSource.isBoxTheSize ? (
          <LengthField
            part={part}
            lengthParameters={props.lengthParameters}
            onLengthSource={props.onLengthSource}
            refusal={refusal}
            saving={saving}
          />
        ) : null}
        {resolved.hasGrainAndRoughSize && resolved.lengthSource.isBoxTheSize && box != null ? (
          <>
            <GrainField part={part} onGrain={props.onGrain} refusal={refusal} />
            <RoughSizeField part={part} onRoughSize={props.onRoughSize} refusal={refusal} saving={saving} />
          </>
        ) : null}
        {resolved.grain.state === 'material-unknown' && resolved.lengthSource.isBoxTheSize ? (
          <Text style="caption" muted as="p">
            Grain and rough size are asked for once the material is a wood.
          </Text>
        ) : null}
        {box == null ? null : (
          <Text style="caption" muted as="p">
            {`Measured box: ${formatSizeMm(box.sizesMm)}. Sizes come from the model and cannot be typed here.`}
          </Text>
        )}
        <div className="cr-panel-foot">
          {saving ? (
            <Text style="caption" muted>
              Saving
            </Text>
          ) : null}
          <Button variant="primary" label="Done" onClick={props.onDone} />
        </div>
      </div>
    </PanelGroup>
  );
}
