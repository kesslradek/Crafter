// The groups of the reconcile screen (DT.1, guidelines 7.4, FR-61). Each takes data and callbacks.
import type { BadgeProps } from '@crafter/ui';
import type {
  ConventionFinding,
  MissingPart,
  ModelCheck,
  MovedPart,
  ParameterChange,
  PartToAdopt,
  ReconciliationResponse,
  ShapeChangedPart,
  Shift,
  UnchangedPart,
  UnlinkedSolidFinding,
} from '@crafter/schema/api';
import {
  Badge,
  Button,
  Cell,
  CellActions,
  CellStack,
  Checkbox,
  IconSlot,
  LayerSwatch,
  layerIcon,
  Link,
  Section,
  SectionDescription,
  SectionHead,
  Select,
  Table,
  TableHead,
  TableRow,
  TableWrap,
  Text,
  WasValue,
} from '@crafter/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { defaultLayerCode, layerChoices, layerOf } from '../../app/labels.ts';
import { planPartCount, settleSummary } from '../../app/settle.ts';
import { modelPartPath } from '../../pages.ts';
import { codesInOrder, keptOrder, moved } from './order.ts';
import { findingSentence, findingSubject, problemWords, unsupportedSentence } from './wording.ts';
import { count, formatCodes, formatDateTime, formatList, formatVolumeMm3 } from '../../app/format.ts';
import { formatFinishedSize, formatParameterChange, formatShift, shiftParts } from './format.ts';

type Reconciled = Extract<ReconciliationResponse['reconciliation'], { status: 'reconciled' }>;

/** The status words and badges of the brand book's "Statuses" table, one per case. */
export const badges = {
  unchanged: { status: 'good', icon: 'check', label: 'Unchanged' },
  changed: { status: 'neutral', icon: 'revision', label: 'Geometry changed' },
  unlinked: { status: 'open', icon: 'status-open', label: 'Not linked' },
  missing: { status: 'reserved', icon: 'status-reserved', label: 'Geometry missing' },
  toAdopt: { status: 'open', icon: 'status-open', label: 'To adopt' },
  stopped: { status: 'danger', icon: 'status-fail', label: 'Import stopped' },
  blocking: { status: 'danger', icon: 'status-fail', label: 'Blocking' },
  warning: { status: 'neutral', label: 'Warning' },
} as const satisfies Record<string, BadgeProps>;

const fileName = 'model.FCStd';

// ---------------------------------------------------------------------------
// The head: what was read, from which file, with which FreeCAD
// ---------------------------------------------------------------------------

function Fact({ term, value, note }: { term: string; value: ReactNode; note?: string }) {
  return (
    <div className="rc-fact">
      <dt>{term}</dt>
      <dd>{value}</dd>
      {note === undefined ? null : <dd className="cr-t-caption cr-muted">{note}</dd>}
    </div>
  );
}

const firstChange = (changes: readonly ParameterChange[]): ParameterChange =>
  changes[0] ?? { name: '', before: null, after: null };

export function ImportHead({
  response,
  parameterChanges,
}: {
  response: ReconciliationResponse;
  /** What the latest import of this page load changed in Params; absent when it changed nothing or none ran. */
  parameterChanges?: readonly ParameterChange[];
}) {
  const { lastImport, reconciliation } = response;
  const reconciled = reconciliation.status === 'reconciled' ? reconciliation : null;
  const partCount =
    reconciled === null
      ? null
      : reconciled.counts.unchanged +
        reconciled.counts.shapeChanged +
        reconciled.counts.moved +
        reconciled.counts.toAdopt;
  return (
    <div className="rc-head">
      <dl className="rc-facts">
        <Fact
          term="Model file"
          value={<Text style="code">{lastImport.modelFileName}</Text>}
          note="In the design's model folder"
        />
        <Fact
          term={reconciliation.status === 'stopped' ? 'Last import that went through' : 'Read'}
          value={
            lastImport.importedAt !== null
              ? formatDateTime(lastImport.importedAt)
              : lastImport.freecadVersion === null
                ? 'None yet'
                : 'Not recorded'
          }
          {...(lastImport.importedAt !== null
            ? {}
            : lastImport.freecadVersion === null
              ? { note: 'No import of this model has gone through' }
              : { note: 'Imported before Crafter kept the time' })}
        />
        <Fact
          term="FreeCAD"
          value={<Text style="code">{lastImport.freecadVersion ?? 'Not known'}</Text>}
          note="Headless, as installed"
        />
        {reconciled === null || partCount === null ? null : (
          <Fact
            term="Found in the model"
            value={`${partCount === 0 ? 'No parts' : count(partCount, 'part')}, ${
              reconciled.counts.unlinked === 0
                ? 'no unlinked solids'
                : count(reconciled.counts.unlinked, 'unlinked solid')
            }`}
            note={
              lastImport.helperCount === null || lastImport.helperCount === 0
                ? 'No helper shapes'
                : `${count(lastImport.helperCount, 'helper shape')} ignored`
            }
          />
        )}
        {parameterChanges === undefined || parameterChanges.length === 0 ? (
          lastImport.parameterCount === null ? null : (
            <Fact
              term="Parameters"
              value={
                lastImport.parameterCount === 0
                  ? 'None read'
                  : `${lastImport.parameterCount} read from Params`
              }
            />
          )
        ) : (
          <Fact
            term="Parameters changed"
            value={<Text style="dimension">{formatParameterChange(firstChange(parameterChanges))}</Text>}
            note={`${
              parameterChanges.length === 1
                ? ''
                : `and ${formatList(parameterChanges.slice(1, 4).map(formatParameterChange))}${parameterChanges.length > 4 ? ' and more' : ''}. `
            }${parameterChanges.length} of ${lastImport.parameterCount ?? 0}.`}
          />
        )}
      </dl>
    </div>
  );
}

/** The counts as links to their groups (design A's summary row). */
export function Summary({ reconciliation }: { reconciliation: Reconciled }) {
  const { counts } = reconciliation;
  // The same counts as the shell's Reconcile destination and the model view's notice.
  const { toSettle, changed } = settleSummary(reconciliation);
  const planIsEmpty = planPartCount(reconciliation) === 0;
  const items: { href: string; badge: BadgeProps; n: number }[] = [
    { href: '#rc-missing', badge: badges.missing, n: counts.missing },
    { href: '#rc-adopt', badge: badges.toAdopt, n: counts.toAdopt },
    { href: '#rc-unlinked', badge: badges.unlinked, n: counts.unlinked },
    { href: '#rc-changed', badge: badges.changed, n: changed },
    { href: '#rc-unchanged', badge: badges.unchanged, n: counts.unchanged },
  ].filter((item) => item.n > 0);
  const sentence =
    items.length === 0
      ? 'The model has no parts and no solids Crafter could take as parts.'
      : planIsEmpty
        ? 'No parts in the plan yet.'
        : toSettle === 0 && changed === 0
          ? 'The model and the plan agree. Nothing to do.'
          : toSettle === 0
            ? 'Nothing has to be decided now: records are kept.'
            : 'Records are kept until you settle each case.';
  return (
    <ul className="rc-summary" aria-label="Result of this import">
      {items.map((item) => (
        <li key={item.href}>
          <a className="rc-summary-link" href={item.href}>
            <Badge {...item.badge} />
            <Text style="dimension">{item.n}</Text>
          </a>
        </li>
      ))}
      <li className="cr-t-body cr-muted rc-summary-note">{sentence}</li>
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Parts missing from the model
// ---------------------------------------------------------------------------

export function MissingSection({
  missing,
  unlinked,
  onReassign,
  onDelete,
}: {
  missing: readonly MissingPart[];
  unlinked: readonly UnlinkedSolidFinding[];
  onReassign: (code: string) => void;
  onDelete: (code: string) => void;
}) {
  return (
    <div id="rc-missing" className="rc-anchor">
      <Section>
        <SectionHead title="Parts missing from the model" badge={badges.missing} count={missing.length} />
        <SectionDescription>
          In the plan, but no object in the model carries the ID. The record is kept until you reassign it to
          a solid with no ID or delete it; you may also leave it as it is. Crafter never deletes it on its
          own.
        </SectionDescription>
        <TableWrap>
          <Table>
            <TableHead>
              <TableRow>
                <Cell header="col" widthPercent={9}>
                  ID
                </Cell>
                <Cell header="col" widthPercent={27}>
                  Part
                </Cell>
                <Cell header="col" widthPercent={19}>
                  Last finished size
                </Cell>
                <Cell header="col" widthPercent={21}>
                  Possible match
                </Cell>
                <Cell header="col" widthPercent={24}>
                  <span className="cr-sr-only">Actions</span>
                </Cell>
              </TableRow>
            </TableHead>
            <tbody>
              {missing.map((part) => {
                const matches = unlinked.filter((solid) => part.suggestedSolids.includes(solid.objectName));
                return (
                  <TableRow key={part.code}>
                    <Cell kind="code">{part.code}</Cell>
                    <Cell header="row">
                      <CellStack>
                        <Text style="body">{part.lastLabel ?? 'No name recorded'}</Text>
                        {part.lastObjectName === null ? null : (
                          <Text style="caption" muted>
                            Was <Text style="code">{part.lastObjectName}</Text> when last seen.
                          </Text>
                        )}
                      </CellStack>
                    </Cell>
                    <Cell kind="dimension">{formatFinishedSize(part.lastFinishedSize)}</Cell>
                    <Cell>
                      {matches.length === 0 ? (
                        <Text style="body" muted>
                          None of the same shape
                        </Text>
                      ) : (
                        <CellStack>
                          <Text style="code">{formatList(matches.map((m) => m.objectName))}</Text>
                          <Text style="caption" muted>
                            Not linked. Same shape: a suggestion only.
                          </Text>
                        </CellStack>
                      )}
                    </Cell>
                    <Cell>
                      <CellActions>
                        <Button
                          variant="secondary"
                          label="Reassign…"
                          disabled={unlinked.length === 0}
                          onClick={() => {
                            onReassign(part.code);
                          }}
                        />
                        <Button
                          variant="quiet"
                          icon="delete"
                          label="Delete record…"
                          onClick={() => {
                            onDelete(part.code);
                          }}
                        />
                      </CellActions>
                    </Cell>
                  </TableRow>
                );
              })}
            </tbody>
          </Table>
        </TableWrap>
        {unlinked.length === 0 ? (
          <Text style="caption" muted as="p">
            No solid without an ID is in the model, so there is nothing to reassign to yet.
          </Text>
        ) : null}
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// IDs the plan does not know: to adopt
// ---------------------------------------------------------------------------

const hintsOf = (part: PartToAdopt): string => {
  const hints = [part.hints.layer, part.hints.material, part.hints.kind].filter(
    (h): h is string => h !== null,
  );
  return hints.length === 0 ? 'No hints' : hints.join(' · ');
};

export function ToAdoptSection({
  toAdopt,
  busy,
  onAdopt,
}: {
  toAdopt: readonly PartToAdopt[];
  busy: boolean;
  onAdopt: (codes: readonly string[]) => void;
}) {
  const adoptable = toAdopt.filter((part) => part.hasValidCode).map((part) => part.code);
  return (
    <div id="rc-adopt" className="rc-anchor">
      <Section>
        <SectionHead title="IDs the plan does not know" badge={badges.toAdopt} count={toAdopt.length} />
        <SectionDescription>
          These objects already carry a CrafterId: a model made with IDs, or IDs written while a command did
          not finish. Adopting makes each one a part of the plan with the code it carries, and fills its
          record from the model&apos;s hints where they match. Nothing is written to {fileName}.
        </SectionDescription>
        <TableWrap>
          <Table compact>
            <TableHead>
              <TableRow>
                <Cell header="col" widthPercent={10}>
                  ID
                </Cell>
                <Cell header="col" widthPercent={30}>
                  Part
                </Cell>
                <Cell header="col" widthPercent={22}>
                  Finished size
                </Cell>
                <Cell header="col" widthPercent={38}>
                  Hints in the model
                </Cell>
              </TableRow>
            </TableHead>
            <tbody>
              {toAdopt.map((part) => (
                <TableRow key={`${part.code}-${part.objectName}`}>
                  <Cell kind="code">{part.code === '' ? 'Empty' : part.code}</Cell>
                  <Cell header="row">
                    <CellStack>
                      <Text style="body">{part.label}</Text>
                      <Text style="code" muted>
                        {part.objectName}
                      </Text>
                    </CellStack>
                  </Cell>
                  <Cell kind="dimension">{formatFinishedSize(part.finishedSize)}</Cell>
                  <Cell>
                    <CellStack>
                      <Text style="body">{hintsOf(part)}</Text>
                      {part.hasValidCode ? null : (
                        <Text style="caption" muted>
                          Not adoptable: its CrafterId is not a part code such as P-001. Remove the property
                          in FreeCAD, save, and import again; it is then listed as a solid with no ID.
                        </Text>
                      )}
                      {part.problems.length === 0 ? null : (
                        <Text style="caption" muted>
                          Not one valid solid: {formatList(part.problems.map(problemWords))}.
                        </Text>
                      )}
                    </CellStack>
                  </Cell>
                </TableRow>
              ))}
            </tbody>
          </Table>
        </TableWrap>
        <div className="rc-actions">
          <Button
            variant="primary"
            label={busy ? 'Adopting…' : `Adopt ${count(adoptable.length, 'part')}`}
            disabled={adoptable.length === 0}
            onClick={() => {
              if (!busy) onAdopt(adoptable);
            }}
          />
          <Text style="caption" muted>
            Writes the plan only. The codes stay as the model has them.
          </Text>
        </div>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Solids with no ID: confirm, in an order the owner chooses (D10); never dismissed (D8)
// ---------------------------------------------------------------------------

function comparedWithPlan(solid: UnlinkedSolidFinding): string {
  const sentences: string[] = [];
  if (solid.suggestedPartCodes.length > 0)
    sentences.push(
      `Same shape as ${formatCodes(solid.suggestedPartCodes)}, ${
        solid.suggestedPartCodes.length === 1 ? 'which is' : 'which are'
      } missing.`,
    );
  if (solid.sameShapeAs.length > 0) sentences.push(`Same shape as ${formatList(solid.sameShapeAs)}.`);
  return sentences.length === 0 ? 'No match' : sentences.join(' ');
}

export function UnlinkedSection({
  unlinked,
  nextPartCodes,
  selectAllAtFirst,
  onAdd,
  onReassignTo,
}: {
  unlinked: readonly UnlinkedSolidFinding[];
  nextPartCodes: readonly string[];
  /** A first import of a model with no IDs: every solid is offered ticked (design D). */
  selectAllAtFirst: boolean;
  /** The ticked solids, in list order, and the layer chosen for each. */
  onAdd: (objectNames: readonly string[], layerCodes: Readonly<Record<string, string>>) => void;
  onReassignTo: (partCode: string) => void;
}) {
  const listed = unlinked.map((solid) => solid.objectName);
  const [order, setOrder] = useState<readonly string[]>(listed);
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(selectAllAtFirst ? listed : []),
  );
  const [lastMove, setLastMove] = useState<{ name: string; by: -1 | 1; n: number } | null>(null);
  // The layer each new part goes on (FR-31, FR-37). The import reads no hints from a solid with no
  // ID, so nothing suggests one: every row starts on the wood layer, where the server would put it.
  const [layers, setLayers] = useState<Readonly<Record<string, string>>>({});
  const layerFor = (name: string) => layers[name] ?? defaultLayerCode;
  const body = useRef<HTMLTableSectionElement>(null);

  // A read again keeps the owner's order and ticks for the solids still listed.
  const shown = keptOrder(order, listed);
  const ticked = new Set([...selected].filter((name) => listed.includes(name)));
  const codes = codesInOrder(shown, ticked, nextPartCodes);
  const byName = new Map(unlinked.map((solid) => [solid.objectName, solid]));

  // After a move, focus stays on the moved row: on the same button, or on the other one when the
  // row reached the end and the button it was on is gone.
  useEffect(() => {
    if (lastMove === null) return;
    const row = body.current?.querySelector(`[data-rc-row="${CSS.escape(lastMove.name)}"]`);
    const buttons = row === null || row === undefined ? [] : [...row.querySelectorAll('button')];
    const up = buttons.find((button) => button.textContent === 'Move up');
    const down = buttons.find((button) => button.textContent === 'Move down');
    const wanted = lastMove.by === -1 ? up : down;
    const other = lastMove.by === -1 ? down : up;
    (wanted ?? other)?.focus();
  }, [lastMove]);

  const move = (name: string, by: -1 | 1) => {
    setOrder(moved(shown, name, by));
    setLastMove((previous) => ({ name, by, n: (previous?.n ?? 0) + 1 }));
  };
  const toggle = (name: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(name);
    else next.delete(name);
    setSelected(next);
  };
  const allTicked = ticked.size === listed.length;
  const chosen = shown.filter((name) => ticked.has(name));

  return (
    <div id="rc-unlinked" className="rc-anchor">
      <Section>
        <SectionHead title="Solids with no ID" badge={badges.unlinked} count={unlinked.length} />
        <SectionDescription>
          Each is one valid solid that nothing else in the model is built from, so it may be a part, or a
          helper left loose. Tick the ones that are parts: Crafter gives each the next free code, in the order
          of this list, and writes it into {fileName}. Move a row up or down to change which code it gets;
          once written, a code is permanent. Crafter cannot set a solid aside for good, because it has no ID
          to remember it by: one you leave stays out of the plan and is listed again at every import, until it
          has an ID or is removed from the model.
        </SectionDescription>
        <TableWrap>
          <Table>
            <TableHead>
              <TableRow>
                <Cell header="col" widthPercent={6}>
                  <Checkbox
                    label="Tick all solids with no ID"
                    labelHidden
                    checked={allTicked && listed.length > 0}
                    mixed={!allTicked && ticked.size > 0}
                    onChange={(on) => {
                      setSelected(new Set(on ? listed : []));
                    }}
                  />
                </Cell>
                <Cell header="col" widthPercent={19}>
                  Object
                </Cell>
                <Cell header="col" widthPercent={14}>
                  Finished size
                </Cell>
                <Cell header="col" widthPercent={18}>
                  Compared with the plan
                </Cell>
                <Cell header="col" widthPercent={8}>
                  Will get
                </Cell>
                <Cell header="col" widthPercent={21}>
                  Layer
                </Cell>
                <Cell header="col" widthPercent={14}>
                  Order
                </Cell>
              </TableRow>
            </TableHead>
            <tbody ref={body}>
              {shown.map((name, i) => {
                const solid = byName.get(name);
                if (solid === undefined) return null;
                const code = codes.get(name);
                const reassignable = solid.suggestedPartCodes[0];
                return (
                  <tr key={name} data-rc-row={name}>
                    <Cell>
                      <Checkbox
                        label={`Add ${name} as a new part`}
                        labelHidden
                        checked={ticked.has(name)}
                        onChange={(on) => {
                          toggle(name, on);
                        }}
                      />
                    </Cell>
                    <Cell header="row">
                      <CellStack>
                        <Text style="code">{solid.objectName}</Text>
                        <Text style="body">{solid.label}</Text>
                        <Text style="code" muted>
                          {solid.typeId}
                        </Text>
                      </CellStack>
                    </Cell>
                    <Cell kind="dimension">{formatFinishedSize(solid.finishedSize)}</Cell>
                    <Cell>
                      <CellStack>
                        <Text style="body">{comparedWithPlan(solid)}</Text>
                        {reassignable === undefined ? null : (
                          <span>
                            <Link
                              label={`Reassign ${reassignable} to it…`}
                              size="body"
                              onClick={() => {
                                onReassignTo(reassignable);
                              }}
                            />
                          </span>
                        )}
                      </CellStack>
                    </Cell>
                    <Cell kind="code">{code ?? <span className="cr-muted cr-t-body">None</span>}</Cell>
                    <Cell>
                      <LayerChoice
                        objectName={name}
                        value={layerFor(name)}
                        onChange={(layerCode) => {
                          setLayers({ ...layers, [name]: layerCode });
                        }}
                      />
                    </Cell>
                    <Cell>
                      {/* A control that can never act on this row is not drawn: in its place the
                          row's position, in words. A disabled button would be the design system's
                          sunken ground, heavy in a column of them, for something that is never
                          possible here rather than not possible yet. */}
                      <span className="rc-order">
                        {i === 0 ? (
                          <Text style="caption" muted>
                            {shown.length === 1 ? 'The only one' : `First of ${shown.length}`}
                          </Text>
                        ) : (
                          <Button
                            variant="quiet"
                            label="Move up"
                            onClick={() => {
                              move(name, -1);
                            }}
                          />
                        )}
                        {i === shown.length - 1 ? (
                          shown.length === 1 ? null : (
                            <Text style="caption" muted>
                              {`Last of ${shown.length}`}
                            </Text>
                          )
                        ) : (
                          <Button
                            variant="quiet"
                            label="Move down"
                            onClick={() => {
                              move(name, 1);
                            }}
                          />
                        )}
                      </span>
                    </Cell>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableWrap>
        <div className="rc-actions">
          <Button
            variant={chosen.length === 0 ? 'secondary' : 'primary'}
            label={chosen.length === 0 ? 'Add selected as new parts…' : `Add ${chosen.length} as new parts…`}
            disabled={chosen.length === 0}
            onClick={() => {
              onAdd(chosen, Object.fromEntries(chosen.map((name) => [name, layerFor(name)])));
            }}
          />
          <Text style="caption" muted>
            {chosen.length === 0
              ? `None selected. You confirm before Crafter writes to ${fileName}.`
              : `${chosen.length} of ${listed.length} selected. Next you confirm before Crafter writes ${count(chosen.length, 'ID')} to ${fileName}.`}
          </Text>
        </div>
      </Section>
    </div>
  );
}

/**
 * A new part's layer, in its row: the six as a select (the design system's control for six
 * options), labelled for screen readers only under the column head. A native select shows only
 * words, so the chosen layer's swatch and icon stand before it: colour, icon and name together.
 */
function LayerChoice({
  objectName,
  value,
  onChange,
}: {
  objectName: string;
  value: string;
  onChange: (layerCode: string) => void;
}) {
  const layer = layerOf(value);
  return (
    <span className="rc-layer-choice">
      {layer === undefined ? null : (
        <span className="rc-layer-mark" aria-hidden="true">
          <LayerSwatch layer={layer.layer} />
          <IconSlot name={layerIcon(layer.layer)} />
        </span>
      )}
      <Select
        label={`Layer of ${objectName}`}
        labelHidden
        value={value}
        options={layerChoices.map((choice) => ({ value: choice.code, label: choice.name }))}
        onChange={onChange}
      />
    </span>
  );
}

// ---------------------------------------------------------------------------
// Geometry changed since the import before (D6, D11)
// ---------------------------------------------------------------------------

type ChangedRow =
  | { readonly kind: 'shape'; readonly part: ShapeChangedPart }
  | { readonly kind: 'moved'; readonly part: MovedPart };

export function ChangedSection({
  designCode,
  shapeChanged,
  movedParts,
}: {
  designCode: string;
  shapeChanged: readonly ShapeChangedPart[];
  movedParts: readonly MovedPart[];
}) {
  const rows: ChangedRow[] = [
    ...shapeChanged.map((part) => ({ kind: 'shape' as const, part })),
    ...movedParts.map((part) => ({ kind: 'moved' as const, part })),
  ].sort((a, b) => a.part.code.localeCompare(b.part.code, 'en', { numeric: true }));
  return (
    <div id="rc-changed" className="rc-anchor">
      <Section>
        <SectionHead title="Parts whose geometry changed" badge={badges.changed} count={rows.length} />
        <SectionDescription>
          Changed since the import before this one. Crafter has taken note of the new geometry; each part
          shows here for this import only. Nothing here needs a decision: the records are kept as they are.
        </SectionDescription>
        <TableWrap>
          <Table>
            <TableHead>
              <TableRow>
                <Cell header="col" widthPercent={9}>
                  ID
                </Cell>
                <Cell header="col" widthPercent={24}>
                  Part
                </Cell>
                <Cell header="col" widthPercent={20}>
                  What changed
                </Cell>
                <Cell header="col" widthPercent={31}>
                  Finished size
                </Cell>
                <Cell header="col" widthPercent={16}>
                  <span className="cr-sr-only">Actions</span>
                </Cell>
              </TableRow>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <TableRow key={row.part.code}>
                  <Cell kind="code">{row.part.code}</Cell>
                  <Cell header="row">
                    <CellStack>
                      <Text style="body">{row.part.label}</Text>
                      <Text style="code" muted>
                        {row.part.objectName}
                      </Text>
                    </CellStack>
                  </Cell>
                  <Cell>
                    {row.kind === 'shape' ? (
                      <CellStack>
                        <Text style="body">Shape</Text>
                        {row.part.volumeAfterMm3 === null || row.part.volumeBeforeMm3 === null ? null : (
                          <Text style="caption" muted>
                            Volume {formatVolumeMm3(row.part.volumeAfterMm3)}, was{' '}
                            {formatVolumeMm3(row.part.volumeBeforeMm3)}
                          </Text>
                        )}
                        {row.part.centreShift === null || row.part.centreShift.distanceMm < 0.05 ? null : (
                          <Text style="caption" muted>
                            Centre {formatShift(row.part.centreShift)}
                          </Text>
                        )}
                      </CellStack>
                    ) : (
                      <CellStack>
                        <Text style="body">Position</Text>
                        <ShiftValue shift={row.part.shift} />
                      </CellStack>
                    )}
                  </Cell>
                  <Cell>
                    {row.kind === 'shape' ? (
                      <WasValue
                        value={formatFinishedSize(row.part.after)}
                        was={formatFinishedSize(row.part.before)}
                      />
                    ) : (
                      <Text style="dimension">{formatFinishedSize(row.part.finishedSize)}</Text>
                    )}
                  </Cell>
                  <Cell>
                    <Link label="Show in model" size="body" href={modelPartPath(designCode, row.part.code)} />
                  </Cell>
                </TableRow>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Unchanged parts, collapsed so they do not drown the rest
// ---------------------------------------------------------------------------

export function UnchangedSection({
  designCode,
  unchanged,
}: {
  designCode: string;
  unchanged: readonly UnchangedPart[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div id="rc-unchanged" className="rc-anchor">
      <Section>
        <SectionHead
          title="Unchanged parts"
          badge={badges.unchanged}
          count={unchanged.length}
          disclosure={{
            expanded: open,
            onToggle: () => {
              setOpen(!open);
            },
          }}
        />
        {open ? (
          <TableWrap>
            <Table compact>
              <TableHead>
                <TableRow>
                  <Cell header="col" widthPercent={10}>
                    ID
                  </Cell>
                  <Cell header="col" widthPercent={34}>
                    Part
                  </Cell>
                  <Cell header="col" widthPercent={22}>
                    FreeCAD object
                  </Cell>
                  <Cell header="col" widthPercent={22}>
                    Finished size
                  </Cell>
                  <Cell header="col" widthPercent={12}>
                    <span className="cr-sr-only">Actions</span>
                  </Cell>
                </TableRow>
              </TableHead>
              <tbody>
                {unchanged.map((part) => (
                  <TableRow key={part.code}>
                    <Cell kind="code">{part.code}</Cell>
                    <Cell header="row">{part.label}</Cell>
                    <Cell>
                      <Text style="code" muted>
                        {part.objectName}
                      </Text>
                    </Cell>
                    <Cell kind="dimension">{formatFinishedSize(part.finishedSize)}</Cell>
                    <Cell>
                      <Link label="Show in model" size="body" href={modelPartPath(designCode, part.code)} />
                    </Cell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        ) : (
          <SectionDescription>
            {formatCodes(unchanged.map((p) => p.code))}: the same shape and position as at the import before.
            Nothing to do.
          </SectionDescription>
        )}
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// "Check my model": what the import noticed about how the model is built (V1.5)
// ---------------------------------------------------------------------------

function FindingTable({ findings }: { findings: readonly ConventionFinding[] }) {
  return (
    <TableWrap>
      <Table compact>
        <TableHead>
          <TableRow>
            <Cell header="col" widthPercent={24}>
              Object or cell
            </Cell>
            <Cell header="col" widthPercent={76}>
              What Crafter found, and what to do
            </Cell>
          </TableRow>
        </TableHead>
        <tbody>
          {findings.map((finding, i) => (
            <TableRow key={`${finding.code}-${i}`}>
              <Cell header="row">
                {findingSubject(finding).isCode ? (
                  <Text style="code">{findingSubject(finding).text}</Text>
                ) : (
                  findingSubject(finding).text
                )}
              </Cell>
              <Cell>{findingSentence(finding)}</Cell>
            </TableRow>
          ))}
        </tbody>
      </Table>
    </TableWrap>
  );
}

export function ModelCheckSection({ modelCheck }: { modelCheck: ModelCheck }) {
  const blocking = modelCheck.conventionFindings.filter((f) => f.severity === 'blocking');
  const warnings = modelCheck.conventionFindings.filter((f) => f.severity === 'warning');
  const unsupported = modelCheck.unsupportedObjects;
  const total = blocking.length + warnings.length + unsupported.length;
  return (
    <div id="rc-check" className="rc-anchor">
      <Section>
        <SectionHead title="Check my model" {...(total === 0 ? {} : { count: total })} />
        {total === 0 ? (
          <SectionDescription>
            The import found nothing in how the model is built that Crafter would read wrongly.
          </SectionDescription>
        ) : (
          <SectionDescription>
            What the import noticed about how the model is built (the modelling guide&apos;s rules). Blocking:
            a size, shape or position Crafter reads would be wrong, or a piece is not read at all. Warning: it
            works, but a parameter change, an import or the cut list will not do what you expect. Fix them in
            FreeCAD, save, and import again.
          </SectionDescription>
        )}
        {blocking.length + unsupported.length === 0 ? null : (
          <div className="rc-subgroup">
            <div className="rc-subgroup-head">
              <Badge {...badges.blocking} />
              <Text style="code" muted>
                {blocking.length + unsupported.length}
              </Text>
            </div>
            {unsupported.length === 0 ? null : (
              <TableWrap>
                <Table compact>
                  <TableHead>
                    <TableRow>
                      <Cell header="col" widthPercent={24}>
                        Object not read as a part
                      </Cell>
                      <Cell header="col" widthPercent={16}>
                        FreeCAD type
                      </Cell>
                      <Cell header="col" widthPercent={60}>
                        What Crafter found, and what to do
                      </Cell>
                    </TableRow>
                  </TableHead>
                  <tbody>
                    {unsupported.map((object) => (
                      <TableRow key={object.objectName}>
                        <Cell header="row">
                          <CellStack>
                            <Text style="code">{object.objectName}</Text>
                            {object.label === object.objectName ? null : (
                              <Text style="body">{object.label}</Text>
                            )}
                          </CellStack>
                        </Cell>
                        <Cell>
                          <Text style="code" muted>
                            {object.typeId}
                          </Text>
                        </Cell>
                        <Cell>{unsupportedSentence(object)}</Cell>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            )}
            {blocking.length === 0 ? null : <FindingTable findings={blocking} />}
          </div>
        )}
        {warnings.length === 0 ? null : (
          <div className="rc-subgroup">
            <div className="rc-subgroup-head">
              <Badge {...badges.warning} />
              <Text style="code" muted>
                {warnings.length}
              </Text>
            </div>
            <FindingTable findings={warnings} />
          </div>
        )}
      </Section>
    </div>
  );
}

/**
 * How far a part moved: the figure in the `dimension` style, the direction in words after it in
 * the caption style, so a long direction wraps as words and never splits the figure.
 */
function ShiftValue({ shift }: { shift: Shift | null }) {
  const { figure, words } = shiftParts(shift);
  return (
    <span className="rc-shift">
      {figure === null ? null : (
        <Text style="dimension" muted>
          {figure}
        </Text>
      )}
      {words === null ? null : (
        <Text style="caption" muted>
          {words}
        </Text>
      )}
    </span>
  );
}
