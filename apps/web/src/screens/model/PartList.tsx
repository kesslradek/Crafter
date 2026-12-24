// The list of parts beside the viewer (artboard C): the keyboard path to everything a click in
// the model does (roadmap V1.8). Each row's name is a real button that selects the part, the same
// selection the viewer shows (FR-55). Takes data and callbacks; fetches nothing.
import {
  Badge,
  Cell,
  CellStack,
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
import type { LayerGroup } from './part-list.ts';

export interface PartListProps {
  readonly groups: readonly LayerGroup[];
  readonly total: number;
  readonly find: string;
  readonly onFind: (text: string) => void;
  readonly selectedId: string | null;
  readonly onSelect: (code: string) => void;
  /** Shown instead of the rows when the plan holds no part. */
  readonly empty: string;
}

export function PartList({ groups, total, find, onFind, selectedId, onSelect, empty }: PartListProps) {
  const shown = groups.reduce((sum, group) => sum + group.parts.length, 0);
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
            return (
              <Fragment key={group.layerCode}>
                <TableGroupHead count={group.parts.length}>
                  {layer === undefined ? (
                    <Text style="label">{group.layerCode}</Text>
                  ) : (
                    <LayerLabel layer={layer.layer} name={layer.name} />
                  )}
                </TableGroupHead>
                <Table compact>
                  <TableHead hidden>
                    <tr>
                      <Cell header="col" widthPercent={26}>
                        ID
                      </Cell>
                      <Cell header="col" widthPercent={74}>
                        Part
                      </Cell>
                    </tr>
                  </TableHead>
                  <tbody>
                    {group.parts.map((part) => {
                      const selected = part.code === selectedId;
                      return (
                        <TableRow key={part.code} {...(selected ? { state: 'selected' as const } : {})}>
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
        selects.
      </Text>
    </div>
  );
}
