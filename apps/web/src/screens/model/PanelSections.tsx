// The part panel's other groups (artboards D, F, G1, G2, H4, H5): what the model says, what
// changed, the identical parts, the cut list row and what is missing. Each takes data and
// callbacks; none fetches.
import type { PartCompletenessReason, Reconciliation } from '@crafter/schema/api';
import {
  Badge,
  Button,
  Cell,
  CellActions,
  Checkbox,
  MaterialLabel,
  MissingValue,
  Notice,
  PanelGroup,
  PropertyList,
  SourceMark,
  Table,
  TableHead,
  TableRow,
  Text,
  ValueStack,
  WasValue,
  woodNames,
  type Property,
  type WoodName,
} from '@crafter/ui';
import { useState } from 'react';
import { missingReason } from '../../app/labels.ts';
import { dimensionsText, type PartRecord } from './record.ts';
import {
  count,
  formatCodesLabel,
  formatDateTime,
  formatLengthMm,
  formatList,
  formatMm,
  formatSizesMm,
  formatVolumeMm3,
  theImportOf,
} from '../../app/format.ts';

const isWoodName = (code: string): code is WoodName => (woodNames as readonly string[]).includes(code);

/** "From the model" (D, F): never editable; sizes measured at each import. */
export function FromModelSection({ part }: { part: PartRecord }) {
  const model = part.fromModel;
  if (model === null) return null;
  const isBox = part.resolved.lengthSource.isBoxTheSize;
  const items: Property[] = [
    {
      term: 'Name in the model',
      kind: 'plain',
      value: (
        <ValueStack>
          <Text style="body">{model.label}</Text>
          <Text style="code" muted>
            {model.objectName}
          </Text>
        </ValueStack>
      ),
    },
    model.finishedSize === null
      ? { term: 'Finished size', kind: 'missing', value: 'No solid, so no size' }
      : isBox
        ? {
            term: 'Finished size',
            kind: 'plain',
            value: (
              <ValueStack>
                <Text style="dimension">{formatSizesMm(model.finishedSize.sizesMm)}</Text>
                <Text style="caption" muted>
                  Measured along the part, not along the model&apos;s axes
                </Text>
              </ValueStack>
            ),
          }
        : {
            term: 'Box',
            kind: 'plain',
            value: (
              <span className="cr-val-row">
                <Text style="dimension">{formatSizesMm(model.finishedSize.sizesMm)}</Text>
                <Badge status="neutral" label="Box only" />
              </span>
            ),
          },
  ];
  if (model.volumeMm3 !== null)
    items.push({ term: 'Volume', kind: 'dimension', value: formatVolumeMm3(model.volumeMm3) });
  return (
    <PanelGroup title="From the model" caption="Measured at each import. Change them in FreeCAD.">
      <PropertyList items={items} />
      {isBox ? null : (
        <Notice tone="raised" title="This box is right, and it is not a length">
          The solid fills less than a tenth of its box, as a band or a bent strip does, so the box is a
          footprint. Its length comes from your record: a parameter of the model, or a length you type.
        </Notice>
      )}
    </PanelGroup>
  );
}

type ShapeChanged = Extract<Reconciliation, { status: 'reconciled' }>['shapeChanged'][number];
type Moved = Extract<Reconciliation, { status: 'reconciled' }>['moved'][number];

/** "What changed" (H4): the sizes and volume before and after, or how far it moved. */
export function WhatChangedSection({
  changed,
  moved,
  importedAt,
  onOpenReconcile,
}: {
  changed: ShapeChanged | undefined;
  moved: Moved | undefined;
  importedAt: string | null;
  onOpenReconcile: () => void;
}) {
  const items: Property[] = [];
  if (changed !== undefined) {
    items.push({ term: 'Shape', kind: 'plain', value: <Text style="body">Changed</Text> });
    if (changed.after !== null && changed.before !== null)
      items.push({
        term: 'Finished size',
        kind: 'plain',
        value: (
          <WasValue
            value={formatSizesMm(changed.after.sizesMm)}
            was={formatSizesMm(changed.before.sizesMm)}
          />
        ),
      });
    if (changed.volumeAfterMm3 !== null && changed.volumeBeforeMm3 !== null)
      items.push({
        term: 'Volume',
        kind: 'plain',
        value: (
          <WasValue
            value={formatVolumeMm3(changed.volumeAfterMm3)}
            was={formatVolumeMm3(changed.volumeBeforeMm3)}
          />
        ),
      });
    if (changed.centreShift !== null && changed.centreShift.distanceMm > 0)
      items.push({
        term: 'Centre moved',
        kind: 'dimension',
        value: formatLengthMm(changed.centreShift.distanceMm),
      });
  }
  if (moved !== undefined) {
    items.push({ term: 'Shape', kind: 'plain', value: <Text style="body">Unchanged</Text> });
    items.push(
      moved.shift === null
        ? { term: 'Moved', kind: 'plain', value: <Text style="body">Yes</Text> }
        : { term: 'Moved', kind: 'dimension', value: formatLengthMm(moved.shift.distanceMm) },
    );
  }
  return (
    <PanelGroup
      title="What changed"
      caption={`At ${theImportOf(importedAt)}. Shown as changed until the next import of a changed model.`}
      action={{ variant: 'quiet', label: 'See all changes', onClick: onOpenReconcile }}
    >
      {items.length === 0 ? (
        <Text style="body" muted as="p">
          The reconcile screen has the details of this change.
        </Text>
      ) : (
        <PropertyList items={items} />
      )}
    </PanelGroup>
  );
}

/** "Last seen in the model" (H5): the stored geometry of a part missing from the model. */
export function LastSeenSection({ part }: { part: PartRecord }) {
  const seen = part.lastSeen;
  if (seen === null)
    return (
      <PanelGroup title="Last seen in the model">
        <Text style="body" muted as="p">
          Crafter has no record of how this part looked.
        </Text>
      </PanelGroup>
    );
  return (
    <PanelGroup title="Last seen in the model">
      <PropertyList
        items={[
          {
            term: 'Object',
            kind: 'plain',
            value: (
              <ValueStack>
                <Text style="body">{seen.label}</Text>
                <Text style="code" muted>
                  {seen.objectName}
                </Text>
              </ValueStack>
            ),
          },
          seen.finishedSize === null
            ? { term: 'Finished size', kind: 'missing', value: 'No size recorded' }
            : { term: 'Finished size', kind: 'dimension', value: formatSizesMm(seen.finishedSize.sizesMm) },
          {
            term: 'Recorded',
            kind: 'plain',
            value: <Text style="body">{formatDateTime(seen.recordedAt)}</Text>,
          },
        ]}
      />
    </PanelGroup>
  );
}

/** "To settle" (H5): a missing part's record is kept until it is reassigned or deleted. */
export function ToSettleSection({
  suggestedSolids,
  onOpenReconcile,
}: {
  suggestedSolids: readonly string[];
  onOpenReconcile: () => void;
}) {
  return (
    <PanelGroup title="To settle">
      <Text style="body" as="p">
        {`The record is kept until you reassign it to a solid or delete it, on the reconcile screen.${
          suggestedSolids.length === 0
            ? ''
            : ` ${suggestedSolids.length === 1 ? 'A solid with no ID' : 'Solids with no ID'}, ${formatList(suggestedSolids)}, ${
                suggestedSolids.length === 1 ? 'has' : 'have'
              } the same shape.`
        }`}
      </Text>
      <div>
        <Button variant="secondary" label="Open reconcile" onClick={onOpenReconcile} />
      </div>
    </PanelGroup>
  );
}

export interface IdenticalSectionProps {
  readonly part: PartRecord;
  readonly labelOf: (code: string) => string;
  readonly showing: boolean;
  readonly onShow: (codes: readonly string[]) => void;
  readonly confirming: boolean;
  readonly refusal: string | null;
  readonly onConfirm: (codes: readonly string[]) => void;
  readonly onSplit: (code: string) => void;
}

/** "Identical parts" (D, G1, G2; guidelines 6.4, D22): proposed, confirmed, or standing alone. */
export function IdenticalSection({
  part,
  labelOf,
  showing,
  onShow,
  confirming,
  refusal,
  onConfirm,
  onSplit,
}: IdenticalSectionProps) {
  const { group } = part;
  const [reviewing, setReviewing] = useState(false);
  const proposal = group.role === 'none' ? group.proposal : null;
  const [included, setIncluded] = useState<readonly string[]>(proposal?.codes ?? []);
  const showButton = (codes: readonly string[]) => ({
    variant: 'quiet' as const,
    label: showing ? 'Stop showing them' : 'Show them in the model',
    onClick: () => {
      onShow(showing ? [] : codes);
    },
  });

  if (group.role === 'leader' || group.role === 'follower') {
    const members = group.memberCodes;
    const groupRowName = part.cutListRow?.name ?? part.notOnCutList?.name ?? null;
    return (
      <PanelGroup title="Identical parts">
        <div className="cr-val-row">
          <Badge status="good" icon="check" label="Confirmed" />
        </div>
        <Text style="body" as="p">
          {`${members.length} parts, counted as one row with quantity ${members.length} in the cut list.`}
        </Text>
        {groupRowName === null ? null : (
          <Text style="caption" muted as="p">
            {`Named “${groupRowName}” on the cut list, on screen and on paper.`}
          </Text>
        )}
        <Table compact fixed>
          <TableHead>
            <tr>
              <Cell header="col" widthPercent={22}>
                ID
              </Cell>
              <Cell header="col" widthPercent={42}>
                Part
              </Cell>
              <Cell header="col" widthPercent={36}>
                <span className="cr-sr-only">Actions</span>
              </Cell>
            </tr>
          </TableHead>
          <tbody>
            {members.map((code) => (
              <TableRow key={code} {...(code === part.code ? { state: 'selected' as const } : {})}>
                <Cell kind="code">{code}</Cell>
                <Cell header="row">
                  <Text style="body">{labelOf(code)}</Text>
                </Cell>
                <Cell>
                  <CellActions>
                    {code === group.leaderCode ? (
                      <Text style="caption" muted>
                        Leads
                      </Text>
                    ) : null}
                    <Button
                      variant="secondary"
                      label="Split out…"
                      onClick={() => {
                        onSplit(code);
                      }}
                    />
                  </CellActions>
                </Cell>
              </TableRow>
            ))}
          </tbody>
        </Table>
        <div className="app-inline-actions">
          <Button {...showButton(members)} />
        </div>
      </PanelGroup>
    );
  }

  if (proposal === null) {
    if (!group.isStandingAlone) return null;
    return (
      <PanelGroup title="Identical parts">
        <div className="cr-val-row">
          <Badge status="neutral" label="Stands alone" />
        </div>
        <Text style="body" as="p">
          Split out of its identical group, so Crafter does not propose it again.
        </Text>
      </PanelGroup>
    );
  }

  const others = proposal.codes.filter((code) => code !== part.code);
  const chosen = proposal.codes.filter((code) => included.includes(code));
  const leader = proposal.joinsLeaderCode ?? chosen[0] ?? part.code;
  if (!reviewing) {
    return (
      <PanelGroup title="Identical parts">
        <div className="cr-val-row">
          <Badge status="open" icon="status-open" label="Proposed" />
        </div>
        <Text style="body" as="p">
          {proposal.joinsLeaderCode === null
            ? `${formatList(others)} ${others.length === 1 ? 'has' : 'have'} the same shape. Confirmed, the cut list counts ${proposal.codes.length} and one record is used for all of them.`
            : `It has the same shape as the group ${proposal.joinsLeaderCode} leads. Confirmed, it joins that group and uses its record.`}
        </Text>
        <div className="app-inline-actions">
          <Button
            variant="secondary"
            label="Review the group…"
            onClick={() => {
              setReviewing(true);
              onShow(proposal.codes);
            }}
          />
          <Button {...showButton(proposal.codes)} />
        </div>
      </PanelGroup>
    );
  }
  return (
    <PanelGroup title="Identical parts">
      <div className="cr-val-row">
        <Badge status="open" icon="status-open" label="Proposed" />
      </div>
      <Text style="body" as="p">
        {`Crafter found ${proposal.codes.length} parts of the same shape: volume, area, faces, edges and finished size all match.${showing ? ' They are shown in the model.' : ''}`}
      </Text>
      <Table compact fixed>
        <TableHead>
          <tr>
            <Cell header="col" widthPercent={14}>
              <span className="cr-sr-only">Include</span>
            </Cell>
            <Cell header="col" widthPercent={22}>
              ID
            </Cell>
            <Cell header="col" widthPercent={64}>
              Part
            </Cell>
          </tr>
        </TableHead>
        <tbody>
          {proposal.codes.map((code) => (
            <TableRow key={code} {...(code === part.code ? { state: 'selected' as const } : {})}>
              <Cell>
                <Checkbox
                  label={`Include ${code}`}
                  labelHidden
                  checked={included.includes(code)}
                  onChange={(checked) => {
                    setIncluded(checked ? [...included, code] : included.filter((c) => c !== code));
                  }}
                />
              </Cell>
              <Cell kind="code">{code}</Cell>
              <Cell header="row">
                <ValueStack>
                  <Text style="body">{labelOf(code)}</Text>
                  {code === leader ? (
                    <Text style="caption" muted>
                      Leads the group: its record is used for all
                    </Text>
                  ) : null}
                </ValueStack>
              </Cell>
            </TableRow>
          ))}
        </tbody>
      </Table>
      <Notice tone="quiet" title="A mirror image has the same shape">
        Check in the model that none of these is the left or right hand of another before you confirm.
      </Notice>
      {refusal === null ? null : (
        <Notice tone="danger" badge="Not grouped" title="The group was not confirmed">
          {refusal}
        </Notice>
      )}
      <div className="app-inline-actions">
        <Button
          variant="primary"
          label={confirming ? 'Confirming…' : `Confirm group of ${chosen.length}`}
          disabled={confirming || chosen.length < 2}
          onClick={() => {
            onConfirm(chosen);
          }}
        />
        <Button
          variant="quiet"
          label="Not now"
          onClick={() => {
            setReviewing(false);
            onShow([]);
          }}
        />
      </div>
    </PanelGroup>
  );
}

export interface CutListSectionProps {
  readonly part: PartRecord;
  readonly onFix: (reason: PartCompletenessReason) => void;
  readonly onShowCutList: () => void;
}

const fixLabel = (reason: PartCompletenessReason): string | null => {
  switch (reason) {
    case 'kind-not-set':
      return 'Choose the kind';
    case 'no-material':
      return 'Choose the material';
    case 'grain-not-chosen':
    case 'grain-to-choose-again':
      return 'Choose the grain';
    case 'no-length':
    case 'length-parameter-missing':
      return 'Choose the length';
    case 'rough-size-too-small':
      return 'Change the rough size';
    case 'no-geometry':
      return 'Open reconcile';
    case 'group-shapes-differ':
      return null;
  }
};

/** "In the cut list" (D, F): the part's row, or why it is not on the list, and what it still needs. */
export function CutListSection({ part, onFix, onShowCutList }: CutListSectionProps) {
  const row = part.cutListRow;
  const off = part.notOnCutList;
  const missing = part.resolved.missing;
  const items: Property[] = [];
  if (row !== null) {
    items.push({ term: 'Quantity', kind: 'dimension', value: String(row.quantity) });
    if (row.quantity > 1)
      items.push({ term: 'Parts', kind: 'code', value: formatCodesLabel(row.codesLabel) });
    const size = dimensionsText(row.dimensions);
    switch (row.dimensions.kind) {
      case 'measured':
        items.push({ term: 'T × W × L', kind: 'dimension', value: size ?? '' });
        break;
      case 'unordered':
        items.push({
          term: 'Sizes',
          kind: 'plain',
          value: (
            <ValueStack>
              <Text style="dimension">{size ?? ''}</Text>
              <Text style="caption" muted>
                In no order until the grain is chosen
              </Text>
            </ValueStack>
          ),
        });
        break;
      case 'length-only':
        items.push({
          term: 'Length',
          kind: 'plain',
          value: (
            <ValueStack>
              <Text style="dimension">{size ?? ''}</Text>
              {row.dimensions.source === 'parameter' && row.dimensions.parameterName !== null ? (
                <SourceMark source="parameter" parameter={row.dimensions.parameterName} />
              ) : (
                <SourceMark source="typed" />
              )}
            </ValueStack>
          ),
        });
        break;
      case 'no-length':
      case 'no-geometry':
        break;
    }
    if (row.roughSize.state === 'entered')
      items.push({
        term: 'Rough',
        kind: 'dimension',
        value: `${formatMm(row.roughSize.size.thicknessMm)} × ${formatMm(row.roughSize.size.widthMm)} × ${formatMm(row.roughSize.size.lengthMm)} mm`,
      });
    if (row.material !== null) {
      const code = row.material.code;
      items.push({
        term: 'Material',
        kind: 'plain',
        value:
          row.material.isWood && isWoodName(code) ? (
            <MaterialLabel wood={code}>
              <Text style="body">{row.material.name}</Text>
            </MaterialLabel>
          ) : (
            <Text style="body">{row.material.name}</Text>
          ),
      });
    }
    items.push({
      term: 'Row',
      kind: 'plain',
      value: row.isComplete ? (
        <Badge status="good" icon="check" label="Complete" />
      ) : (
        <ValueStack>
          <span>
            <Badge status="open" icon="status-open" label="Incomplete" />
          </span>
          <Text style="caption" muted>
            {`${count(row.missing.length, 'thing', 'things')} missing, below`}
          </Text>
        </ValueStack>
      ),
    });
  } else if (off !== null) {
    items.push({
      term: 'On the list',
      kind: 'plain',
      value: (
        <ValueStack>
          <Text style="body">No</Text>
          <Text style="caption" muted>
            {`A ${off.kind} part is not cut. The cut list names it once, at the end${off.quantity > 1 ? `, with quantity ${off.quantity}` : ''}.`}
          </Text>
        </ValueStack>
      ),
    });
  }
  return (
    <PanelGroup
      title="In the cut list"
      caption="Worked out from the model and your record. Nothing here is typed."
      action={{ variant: 'quiet', label: 'Show in cut list', onClick: onShowCutList }}
    >
      {items.length === 0 ? null : <PropertyList items={items} />}
      {row !== null && row.sameSizeOtherShapeAs.length > 0 ? (
        <Text style="caption" muted as="p">
          {`Same size as ${formatList(row.sameSizeOtherShapeAs.map((other) => formatCodesLabel(other.codesLabel)))}, other shape.`}
        </Text>
      ) : null}
      {missing.length === 0 ? null : (
        <div className="app-missing-list">
          {missing.map((reason) => {
            const words = missingReason(reason);
            const label = fixLabel(reason);
            return (
              <MissingValue
                key={reason}
                word={words.word}
                reason={words.why}
                {...(label === null
                  ? {}
                  : {
                      fix: {
                        label,
                        onClick: () => {
                          onFix(reason);
                        },
                      },
                    })}
              />
            );
          })}
        </div>
      )}
    </PanelGroup>
  );
}
