// The list of parts beside the viewer (artboard C): the keyboard path to everything a click in
// the model does (roadmap V1.8). Each row's name is a real button that selects the part, the same
// selection the viewer shows (FR-55). Each row and each layer's head has a control that hides or
// shows its parts in the drawing (FR-38), except on the safety layer, which is always shown
// (FR-43). Takes data and callbacks; fetches nothing.
import {
  Badge,
  Cell,
  CellActions,
  CellStack,
  IconButton,
  LayerLabel,
  RowButton,
  Table,
  TableGroupHead,
  TableHead,
  TableRow,
  TableScroll,
  Text,
  TextField,
} from '@crafter/ui';
import { Fragment } from 'react';
import { partStateBadge, layerOf } from '../../app/labels.ts';
import type { HideTarget } from '../../state/selection.ts';
import { hasVisibilityControl, layerAction, layerVisibility } from '../../state/visibility.ts';
import type { LayerGroup, ListedPart } from './part-list.ts';
import { layerCaption, layerToggleLabel, partToggleLabel } from './visibility-wording.ts';

export interface PartListProps {
  readonly groups: readonly LayerGroup[];
  /** Every part of the plan, whatever the finder holds: a layer's control acts on all of its parts. */
  readonly parts: readonly ListedPart[];
  readonly find: string;
  readonly onFind: (text: string) => void;
  readonly selectedId: string | null;
  readonly onSelect: (code: string) => void;
  /** The parts hidden from the drawing now. */
  readonly hidden: ReadonlySet<string>;
  readonly onHide: (parts: readonly HideTarget[]) => void;
  readonly onShow: (codes: readonly string[]) => void;
  /** Shown instead of the rows when the plan holds no part. */
  readonly empty: string;
}

export function PartList({
  groups,
  parts,
  find,
  onFind,
  selectedId,
  onSelect,
  hidden,
  onHide,
  onShow,
  empty,
}: PartListProps) {
  const shown = groups.reduce((sum, group) => sum + group.parts.length, 0);
  const total = parts.length;
  return (
    <div className="app-model-list">
      <TextField
        label="Find a part"
        type="search"
        placeholder="Code or name"
        value={find}
        onChange={onFind}
        width="auto"
      />
      <TableScroll label={`Parts, ${total}`} height="var(--height-list)">
        {total === 0 ? (
          <p className="cr-t-body cr-muted app-list-empty">{empty}</p>
        ) : shown === 0 ? (
          <p className="cr-t-body cr-muted app-list-empty">{`No part has “${find.trim()}” in its code or name.`}</p>
        ) : (
          groups.map((group) => {
            const layer = layerOf(group.layerCode);
            const state = layerVisibility(group.layerCode, parts, hidden);
            const action = layerAction(state);
            const actionLabel = layerToggleLabel(group.layerCode, state);
            const caption = layerCaption(state);
            const layerParts = parts.filter((part) => part.layerCode === group.layerCode);
            const name =
              layer === undefined ? (
                <Text style="label">{group.layerCode}</Text>
              ) : (
                <LayerLabel layer={layer.layer} name={layer.name} />
              );
            return (
              <Fragment key={group.layerCode}>
                <TableGroupHead
                  count={group.parts.length}
                  {...(action === null || actionLabel === null
                    ? {}
                    : {
                        actions: (
                          <IconButton
                            icon={action === 'hide' ? 'show' : 'hide'}
                            label={actionLabel}
                            onClick={() => {
                              if (action === 'hide') onHide(layerParts.filter(hasVisibilityControl));
                              else onShow(layerParts.map((part) => part.code));
                            }}
                          />
                        ),
                      })}
                >
                  {caption === null ? (
                    name
                  ) : (
                    <CellStack>
                      {name}
                      <Text style="caption" muted>
                        {caption}
                      </Text>
                    </CellStack>
                  )}
                </TableGroupHead>
                <Table compact>
                  <TableHead hidden>
                    <tr>
                      <Cell header="col" widthPercent={24}>
                        ID
                      </Cell>
                      <Cell header="col" widthPercent={60}>
                        Part
                      </Cell>
                      <Cell header="col" widthPercent={16}>
                        Shown
                      </Cell>
                    </tr>
                  </TableHead>
                  <tbody>
                    {group.parts.map((part) => {
                      const selected = part.code === selectedId;
                      const isHidden = hidden.has(part.code);
                      return (
                        <TableRow
                          key={part.code}
                          {...(selected ? { state: 'selected' as const } : {})}
                          muted={isHidden}
                        >
                          <Cell kind="code">{part.code}</Cell>
                          <Cell header="row">
                            <CellStack>
                              <RowButton
                                label={part.label ?? part.code}
                                selected={selected}
                                onSelect={() => {
                                  onSelect(part.code);
                                }}
                              />
                              {isHidden ? <Text style="caption">Hidden</Text> : null}
                              {part.modelState === 'unchanged' ? null : (
                                <Badge {...partStateBadge(part.modelState)} />
                              )}
                              {part.sameAsCode === null ? null : (
                                <Text style="caption" muted>
                                  {`Same as ${part.sameAsCode}`}
                                </Text>
                              )}
                            </CellStack>
                          </Cell>
                          <Cell>
                            {hasVisibilityControl(part) ? (
                              <CellActions>
                                <IconButton
                                  icon={isHidden ? 'hide' : 'show'}
                                  label={partToggleLabel(part, isHidden)}
                                  onClick={() => {
                                    if (isHidden) onShow([part.code]);
                                    else onHide([part]);
                                  }}
                                />
                              </CellActions>
                            ) : null}
                          </Cell>
                        </TableRow>
                      );
                    })}
                  </tbody>
                </Table>
              </Fragment>
            );
          })
        )}
      </TableScroll>
      <Text style="caption" muted as="p">
        A part with no mark is unchanged since the last import. The list selects what a click in the model
        selects. Hiding a part takes it out of the drawing only, never out of the plan.
      </Text>
    </div>
  );
}
