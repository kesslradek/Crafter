// The cut list on screen (roadmap V1.10, DT.5, FR-05, FR-04; D13 to D21, D25): the content below
// the shell. Every rule is the server's; this page only lays the list out. The selection is the
// one store's, shared with the model view (FR-55), and kept in the address (`?part=`); "Show in
// model" opens the model view with the same part.
import type { CutList, CutListResponse, CutListRow } from '@crafter/schema/api';
import {
  Badge,
  Button,
  Cell,
  CellStack,
  Dialog,
  DimensionField,
  GrainMark,
  Link,
  MaterialLabel,
  MissingValue,
  Notice,
  RowButton,
  Section,
  SectionDescription,
  SectionHead,
  SourceMark,
  Table,
  TableHead,
  TableRow,
  TableWrap,
  Text,
  TextField,
  woodNames,
  type WoodName,
} from '@crafter/ui';
import { useEffect, useState, type ReactNode } from 'react';
import type { ApiResult } from '../../api/client.ts';
import { useCutList } from '../../api/cut-list.ts';
import { useDesign, useImportModel, useLastImport, useUpdateDesignDetails } from '../../api/designs.ts';
import { useAuthor, useSetAuthor } from '../../api/settings.ts';
import { navigate } from '../../app/navigation.ts';
import { useSelectionInAddress } from '../../app/selection-address.ts';
import { cutListPrintPath, designPath, modelPartPath, reconcilePath } from '../../pages.ts';
import { useSelection } from '../../state/selection.ts';
import { FeedbackNotice, type NoticeActions } from '../../app/FeedbackNotice.tsx';
import { commandFailureNotice, readFailureNotice } from '../reconcile/wording.ts';
import {
  dimensionsView,
  fixLabels,
  grainView,
  groupTitle,
  missingWord,
  notOnListSentence,
  roughText,
  sameSizeOtherShape,
  whyNotCut,
  type CutListGroup,
} from './rows.ts';
import '../reconcile/reconcile.css';
import './cut-list.css';
import { count, formatCodesLabel, formatDateTime, formatMm } from '../../app/format.ts';

const fileName = 'model.FCStd';

const isWood = (code: string): code is WoodName => (woodNames as readonly string[]).includes(code);

/** The cut list of one design. */
export function CutListPage({ designCode }: { designCode: string }) {
  const read = useCutList(designCode);
  const importModel = useImportModel();
  const lastImport = useLastImport(designCode);
  const author = useAuthor();
  useSelectionInAddress(designCode);
  const selected = useSelection((state) => state.selectedId);
  const select = useSelection((state) => state.select);
  const showMatches = useSelection((state) => state.showMatches);
  /** A row selects its leading part; a row of several shows the others with it, in the model view too. */
  const choose = (row: CutListRow | null) => {
    select(row === null ? null : row.leaderCode);
    if (row !== null && row.codes.length > 1) showMatches(row.codes);
  };
  const [dialog, setDialog] = useState<'moisture' | 'author' | null>(null);

  const actions: NoticeActions = {
    onImportAgain: () => {
      if (lastImport.state !== 'running') importModel.mutate({ designCode });
    },
    onReadAgain: () => {
      void read.refetch();
    },
  };
  const print = () => {
    const known = author.data?.ok === true ? author.data.value.author : null;
    if (known === null) setDialog('author');
    else navigate(cutListPrintPath(designCode));
  };

  const content = ((): ReactNode => {
    if (read.data === undefined)
      return (
        <Notice tone="quiet" title="Working out the cut list" role="status">
          Crafter is reading the parts of {designCode} and their sizes from the last import.
        </Notice>
      );
    if (!read.data.ok) return <ReadFailure designCode={designCode} failure={read.data} actions={actions} />;
    return (
      <List
        designCode={designCode}
        response={read.data.value}
        selected={selected}
        onSelect={choose}
        onPrint={print}
        onSetMoisture={() => {
          setDialog('moisture');
        }}
        actions={actions}
      />
    );
  })();

  return (
    <section className="rc-page" aria-labelledby="cl-title">
      <Text style="title" as="h1" id="cl-title">
        Cut list
      </Text>
      {content}
      {dialog === 'moisture' ? (
        <MoistureDialog
          designCode={designCode}
          onClose={() => {
            setDialog(null);
          }}
        />
      ) : null}
      {dialog === 'author' ? (
        <AuthorDialog
          onClose={() => {
            setDialog(null);
          }}
          onSaved={() => {
            navigate(cutListPrintPath(designCode));
          }}
        />
      ) : null}
    </section>
  );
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
  if (failure.reason === 'no-model' || failure.reason === 'not-imported') {
    return (
      <Notice
        tone="raised"
        title={failure.reason === 'no-model' ? 'No model attached' : 'The model is not imported yet'}
        actions={[
          failure.reason === 'no-model'
            ? {
                variant: 'primary',
                label: 'Open the model view',
                onClick: () => {
                  navigate(designPath(designCode));
                },
              }
            : { variant: 'primary', label: 'Import the model', onClick: actions.onImportAgain },
        ]}
      >
        The cut list takes every size from the model, so it needs an import of {fileName} first.
      </Notice>
    );
  }
  if (failure.reason === 'import-stopped') {
    return (
      <Notice
        tone="danger"
        badge="Import stopped"
        title="The last import stopped on IDs carried by more than one object"
        actions={[
          {
            variant: 'secondary',
            label: 'Open the reconcile screen',
            onClick: () => {
              navigate(reconcilePath(designCode));
            },
          },
        ]}
      >
        Until each ID is on one object Crafter cannot tell which part a size belongs to. Settle it on the
        reconcile screen; the cut list follows.
      </Notice>
    );
  }
  return <FeedbackNotice content={readFailureNotice(designCode, failure)} actions={actions} />;
}

function Fact({ term, children, note }: { term: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="rc-fact">
      <dt>{term}</dt>
      <dd>{children}</dd>
      {note === undefined ? null : <dd className="cr-t-caption cr-muted">{note}</dd>}
    </div>
  );
}

const notOnListKinds = (list: CutList): string => {
  const kinds = new Set(list.notOnList.map((p) => p.kind));
  if (kinds.size === 2) return 'Bought or natural, not cut';
  return kinds.has('natural') ? 'Natural, chosen against limits' : 'Bought, used as they come';
};

function List({
  designCode,
  response,
  selected,
  onSelect,
  onPrint,
  onSetMoisture,
  actions,
}: {
  designCode: string;
  response: CutListResponse;
  selected: string | null;
  onSelect: (row: CutListRow | null) => void;
  onPrint: () => void;
  onSetMoisture: () => void;
  actions: NoticeActions;
}) {
  const list = response.cutList;
  const { counts } = list;
  const moistureMissing = list.listReasons.includes('moisture-content-not-set');
  return (
    <>
      <div className="rc-head-row">
        <dl className="rc-facts">
          <Fact
            term="Target moisture content, wood"
            note={
              list.targetMoistureContentPct === null ? (
                <Link label="Set it for the design…" size="caption" onClick={onSetMoisture} />
              ) : (
                'One value for the design'
              )
            }
          >
            {list.targetMoistureContentPct === null ? (
              <Badge status="open" icon="status-open" label="Not set" />
            ) : (
              <Text style="dimension">{formatMm(list.targetMoistureContentPct)} %</Text>
            )}
          </Fact>
          <Fact
            term="Sizes from"
            note={
              response.importedAt === null
                ? 'Import time not recorded'
                : `Imported ${formatDateTime(response.importedAt)}`
            }
          >
            <Text style="code">{fileName}</Text>
          </Fact>
          <Fact
            term="On this list"
            note={
              counts.incompleteRowCount === 0
                ? 'Every row has what it needs'
                : `${count(counts.incompleteRowCount, 'row is', 'rows are')} incomplete`
            }
          >
            <Text style="dimension">{counts.onListPartCount}</Text>{' '}
            {counts.onListPartCount === 1 ? 'part' : 'parts'} in{' '}
            <Text style="dimension">{counts.rowCount}</Text> {counts.rowCount === 1 ? 'row' : 'rows'}
          </Fact>
          <Fact
            term="Not on this list"
            note={list.notOnList.length === 0 ? 'Every part is cut' : notOnListKinds(list)}
          >
            {list.notOnList.length === 0 ? (
              'None'
            ) : (
              <a className="cr-link" href="#cl-not-on-list">
                <Text style="dimension">{counts.notOnListPartCount}</Text>{' '}
                {counts.notOnListPartCount === 1 ? 'part' : 'parts'}
              </a>
            )}
          </Fact>
        </dl>
        <div className="cl-print">
          <Button variant="primary" icon="print" label="Print cut list" onClick={onPrint} />
          <Text style="caption" muted>
            A4 landscape, each sheet marked Draft{list.isComplete ? '' : ' and Incomplete'}
          </Text>
        </div>
      </div>
      <SectionDescription>
        Finished size is thickness × width × length of each part&apos;s own box, measured along the part, so a
        tilted part is never listed short. Length is the size that runs with the grain. Rows are grouped by
        material and, for wood, by thickness, so that one machine set-up serves each group. Identical parts
        share a row.
      </SectionDescription>
      {response.modelState === 'changed-since-import' ? (
        <FeedbackNotice
          content={{
            tone: 'open',
            title: `${fileName} changed since the import`,
            body: 'It was saved in FreeCAD after Crafter read it, so these sizes are of the import before. Import again to take the sizes from the file as it is now.',
            action: 'import-again',
          }}
          actions={actions}
        />
      ) : null}
      {list.isComplete ? null : (
        <>
          <ul className="rc-summary" aria-label="What the list still needs">
            {list.incompleteReasons.map((item) => (
              <li key={item.reason}>
                <span className="rc-summary-link">
                  <Badge status="open" icon="status-open" label={missingWord(item.reason)} />
                  <Text style="dimension">{item.rowCount}</Text>
                </span>
              </li>
            ))}
            {moistureMissing ? (
              <li>
                <span className="rc-summary-link">
                  <Badge status="open" icon="status-open" label="Moisture content not set" />
                  <Text style="dimension">1</Text>
                </span>
              </li>
            ) : null}
            <li className="cr-t-body cr-muted rc-summary-note">
              Nothing is guessed. Each row says what it needs.
            </li>
          </ul>
          <Notice tone="raised" title="An incomplete list can be printed">
            Each incomplete row prints with its tick box crossed out and the missing value in a dashed box,
            and every sheet says how many rows are incomplete and on which sheets. Cut the complete rows;
            leave the crossed ones until the list is complete.
          </Notice>
        </>
      )}
      {list.groups.map((group, i) => (
        <GroupSection
          key={`${i}-${groupTitle(group).name}`}
          id={`cl-group-${i}`}
          designCode={designCode}
          group={group}
          selected={selected}
          onSelect={onSelect}
        />
      ))}
      {list.notOnList.length === 0 ? null : <NotOnList designCode={designCode} list={list} />}
    </>
  );
}

const columns = [
  { label: 'Qty', widthPercent: 6, numeric: true },
  { label: 'ID', widthPercent: 12 },
  { label: 'Part', widthPercent: 21 },
  { label: 'Finished T × W × L', widthPercent: 19 },
  { label: 'Rough size', widthPercent: 16 },
  { label: 'Grain along', widthPercent: 11 },
] as const;

function GroupSection({
  id,
  designCode,
  group,
  selected,
  onSelect,
}: {
  id: string;
  designCode: string;
  group: CutListGroup;
  selected: string | null;
  onSelect: (row: CutListRow | null) => void;
}) {
  const title = groupTitle(group);
  const heading = group.heading;
  const wood = heading.kind === 'wood' && isWood(heading.material.code) ? heading.material.code : undefined;
  return (
    <div id={id} className="rc-anchor">
      <Section>
        <div className="cr-section-head">
          <Text style="heading" as="h2">
            <MaterialLabel {...(wood === undefined ? {} : { wood })}>
              {title.name}
              {title.thickness === null ? null : (
                <>
                  , <Text style="dimension">{title.thickness}</Text> thick
                </>
              )}
            </MaterialLabel>
          </Text>
          {heading.kind === 'no-material' ? (
            <Badge status="open" icon="status-open" label="No material" />
          ) : null}
          <Text style="body" muted>
            <Text style="dimension">{group.pieceCount}</Text> {group.pieceCount === 1 ? 'piece' : 'pieces'}
          </Text>
        </div>
        {heading.kind === 'no-material' ? (
          <SectionDescription>
            Nobody can tell what to cut these from. Once a material is chosen, the row moves to that
            material&apos;s group.
          </SectionDescription>
        ) : null}
        <TableWrap>
          <Table fixed>
            <TableHead>
              <TableRow>
                {columns.map((column) => (
                  <Cell
                    key={column.label}
                    header="col"
                    widthPercent={column.widthPercent}
                    numeric={'numeric' in column}
                  >
                    {column.label}
                  </Cell>
                ))}
                <Cell header="col" widthPercent={15}>
                  <span className="cr-sr-only">Actions</span>
                </Cell>
              </TableRow>
            </TableHead>
            <tbody>
              {group.rows.map((row) => (
                <Row
                  key={row.leaderCode}
                  designCode={designCode}
                  row={row}
                  isSelected={selected !== null && row.codes.includes(selected)}
                  onSelect={onSelect}
                />
              ))}
            </tbody>
          </Table>
        </TableWrap>
      </Section>
    </div>
  );
}

function Row({
  designCode,
  row,
  isSelected,
  onSelect,
}: {
  designCode: string;
  row: CutListRow;
  isSelected: boolean;
  onSelect: (row: CutListRow | null) => void;
}) {
  const dims = dimensionsView(row.dimensions);
  const grain = grainView(row.grain, row.dimensions);
  const rough = roughText(row.roughSize);
  const sameBlank = sameSizeOtherShape(row);
  const fix = fixLabels(row.missing).map((label) => (
    <Link key={label} label={label} size="body" href={modelPartPath(designCode, row.leaderCode)} />
  ));
  return (
    <TableRow {...(isSelected ? { state: 'selected' } : {})}>
      <Cell numeric>
        <Text style="dimension">{row.quantity}</Text>
      </Cell>
      <Cell kind="code">{formatCodesLabel(row.codesLabel)}</Cell>
      <Cell header="row">
        <CellStack>
          <RowButton
            label={row.name}
            selected={isSelected}
            onSelect={() => {
              onSelect(isSelected ? null : row);
            }}
          />
          {sameBlank === null ? null : (
            <Text style="caption" muted>
              {sameBlank}
            </Text>
          )}
          {row.grain.state === 'to-choose' ? (
            <Text style="caption" muted>
              Its two long sizes are close, so Crafter does not assume the longest runs with the grain.
            </Text>
          ) : null}
          {isSelected && row.quantity > 1 ? (
            <Text style="caption">All {row.quantity} are selected; the model view shows them together.</Text>
          ) : null}
        </CellStack>
      </Cell>
      <Cell>
        {dims.kind === 'figure' ? (
          <CellStack>
            <Text style="dimension">{dims.text}</Text>
            {dims.note === undefined ? null : (
              <Text style="caption" muted>
                {dims.note}
              </Text>
            )}
          </CellStack>
        ) : dims.kind === 'length' ? (
          <CellStack>
            <Text style="dimension">{dims.text}</Text>
            {dims.source === 'parameter' ? (
              <SourceMark source="parameter" parameter={dims.parameter ?? ''} />
            ) : (
              <SourceMark source="typed" />
            )}
          </CellStack>
        ) : (
          <MissingValue word={dims.word} reason={dims.reason} />
        )}
      </Cell>
      <Cell>
        {rough.isFigure ? (
          <Text style="dimension">{rough.text}</Text>
        ) : (
          <Text style="body" muted>
            {rough.text}
          </Text>
        )}
      </Cell>
      <Cell>
        {grain.kind === 'mark' ? (
          <GrainMark direction="along" figure={grain.figure} label="Grain along the length" />
        ) : grain.kind === 'words' ? (
          <Text style="body" muted>
            {grain.text}
          </Text>
        ) : (
          <MissingValue word={grain.word} reason={grain.reason} />
        )}
      </Cell>
      <Cell>
        <CellStack>
          {isSelected ? (
            <Link label="Show in model" size="body" href={modelPartPath(designCode, row.leaderCode)} />
          ) : null}
          {fix}
        </CellStack>
      </Cell>
    </TableRow>
  );
}

function NotOnList({ designCode, list }: { designCode: string; list: CutList }) {
  const [open, setOpen] = useState(false);
  // Following the "Not on this list" link opens the section it points at.
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash === '#cl-not-on-list') setOpen(true);
    };
    onHash();
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
    };
  }, []);
  return (
    <div id="cl-not-on-list" className="rc-anchor">
      <Section>
        <SectionHead
          title="Not on the cut list"
          count={list.counts.notOnListPartCount}
          disclosure={{
            expanded: open,
            onToggle: () => {
              setOpen(!open);
            },
          }}
        />
        {open ? (
          <>
            <SectionDescription>
              A part is on the cut list when its kind is Made: cut or shaped in the workshop, whatever the
              stock it comes from. Bought parts are used as they come, and natural pieces are chosen against
              limits rather than cut to a size, so they are listed here instead.{' '}
              {notOnListSentence(list, 'list')} To move a part, change its kind in its record.
            </SectionDescription>
            <TableWrap>
              <Table fixed>
                <TableHead>
                  <TableRow>
                    <Cell header="col" widthPercent={6} numeric>
                      Qty
                    </Cell>
                    <Cell header="col" widthPercent={12}>
                      ID
                    </Cell>
                    <Cell header="col" widthPercent={20}>
                      Part
                    </Cell>
                    <Cell header="col" widthPercent={9}>
                      Kind
                    </Cell>
                    <Cell header="col" widthPercent={17}>
                      Size in the model
                    </Cell>
                    <Cell header="col" widthPercent={25}>
                      Why it is not cut
                    </Cell>
                    <Cell header="col" widthPercent={11}>
                      <span className="cr-sr-only">Actions</span>
                    </Cell>
                  </TableRow>
                </TableHead>
                <tbody>
                  {list.notOnList.map((part) => (
                    <TableRow key={part.leaderCode}>
                      <Cell numeric>
                        <Text style="dimension">{part.quantity}</Text>
                      </Cell>
                      <Cell kind="code">{formatCodesLabel(part.codesLabel)}</Cell>
                      <Cell header="row">{part.name}</Cell>
                      <Cell>{part.kind === 'bought' ? 'Bought' : 'Natural'}</Cell>
                      <Cell kind="dimension">
                        {part.sizesMm === null ? 'No size' : part.sizesMm.map(formatMm).join(' × ') + ' mm'}
                      </Cell>
                      <Cell>{whyNotCut(part)}</Cell>
                      <Cell>
                        <Link
                          label="Open part"
                          size="body"
                          href={modelPartPath(designCode, part.leaderCode)}
                        />
                      </Cell>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          </>
        ) : (
          <SectionDescription>{notOnListSentence(list, 'list')}</SectionDescription>
        )}
      </Section>
    </div>
  );
}

/** D21: the target moisture content, one value for the design. The other two details are kept as they are. */
function MoistureDialog({ designCode, onClose }: { designCode: string; onClose: () => void }) {
  const details = useDesign(designCode);
  const update = useUpdateDesignDetails();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const design = details.data?.ok === true ? details.data.value.design : null;
  const save = async () => {
    const pct = Number(value.replace(',', '.'));
    if (value.trim() === '' || !Number.isFinite(pct) || pct < 3 || pct > 30) {
      setError(
        `${value.trim() === '' ? 'Nothing' : value} is not a moisture content Crafter takes: give a figure from 3 to 30 %.`,
      );
      return;
    }
    if (design === null || update.isPending) return;
    const result = await update.mutateAsync({
      designCode,
      intendedUse: design.intendedUse,
      roomConditions: design.roomConditions,
      targetMoistureContentPct: pct,
    });
    if (result.ok) onClose();
    else setError(commandFailureNotice(designCode, result.failure).body);
  };
  return (
    <Dialog
      id="cl-moisture"
      title="Set the target moisture content"
      cancel={{ label: 'Cancel' }}
      confirm={{
        variant: 'primary',
        label: update.isPending ? 'Saving…' : 'Save moisture content',
        onClick: () => {
          void save();
        },
      }}
      closeLabel="Close without saving"
      onClose={onClose}
      details={
        <DimensionField
          label="Target moisture content of the wood"
          unit="%"
          value={value}
          onChange={(next) => {
            setValue(next);
            setError(null);
          }}
          {...(error === null
            ? { help: 'From 3 to 30 %. Indoors in a heated room, usually 8 to 10 %.' }
            : { error })}
        />
      }
    >
      One value for the whole design, printed on every sheet of the cut list. The wood should be at this
      moisture content when it is cut. The design&apos;s intended use and room conditions are kept as they
      are.
    </Dialog>
  );
}

/** D20: one author for the library, asked for once before the first print. */
function AuthorDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const setAuthor = useSetAuthor();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (name.trim() === '') {
      setError('The title block needs a name: write the one to print as the author.');
      return;
    }
    if (setAuthor.isPending) return;
    const result = await setAuthor.mutateAsync(name.trim());
    if (result.ok) onSaved();
    else setError(result.failure.message);
  };
  return (
    <Dialog
      id="cl-author"
      title="Who is the author of these sheets?"
      cancel={{ label: 'Cancel' }}
      confirm={{
        variant: 'primary',
        label: setAuthor.isPending ? 'Saving…' : 'Save and print',
        onClick: () => {
          void save();
        },
      }}
      closeLabel="Close without printing"
      onClose={onClose}
      details={
        <TextField
          label="Author"
          value={name}
          onChange={(next) => {
            setName(next);
            setError(null);
          }}
          width="auto"
          {...(error === null
            ? { help: 'Kept in the library settings, and used for every print after this one.' }
            : { error })}
        />
      }
    >
      Every printed sheet names its author in the title block. Crafter asks once and keeps the name for every
      design in this library.
    </Dialog>
  );
}
