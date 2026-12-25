// The cut list on paper (roadmap V1.10, DT.5, FR-01, FR-05; D3, D18, D19, D20): the whole printable
// document, A4 landscape, no shell. The browser prints it when the owner presses Print (D3). The
// page first lays every row out once, out of sight, measures it, and then places whole rows on
// sheets (`paginate`), so that "sheet n of m" is true; it checks the sheets it drew and lays them out
// again if one overflows.
import type { CutListPrintResponse, CutListRow } from '@crafter/schema/api';
import {
  Button,
  Cell,
  CellStack,
  GrainMark,
  Link,
  MaterialLabel,
  Notice,
  PaperMissingValue,
  PaperTable,
  PaperTableHeader,
  Sheet,
  SourceMark,
  TableRow,
  Text,
  TextField,
  TickBox,
  WritingLines,
  woodNames,
  type PaperColumn,
  type WoodName,
} from '@crafter/ui';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useCutListPrint } from '../../api/cut-list.ts';
import { useSetAuthor } from '../../api/settings.ts';
import { readFailureNotice } from '../reconcile/wording.ts';
import { FeedbackNotice } from '../../app/FeedbackNotice.tsx';
import { draftSentence, paginate, type PaginationInput, type SheetLayout } from './paginate.ts';
import { navigate } from '../../app/navigation.ts';
import { cutListPath } from '../../pages.ts';
import {
  dimensionsView,
  grainView,
  groupTitle,
  notOnListSentence,
  roughText,
  type CutListGroup,
} from './rows.ts';
import './cut-list-print.css';
import { formatCodesLabel, formatIsoMinute, formatMm } from '../../app/format.ts';

const columns: readonly PaperColumn[] = [
  { label: 'Cut', widthPercent: 4 },
  { label: 'Qty', widthPercent: 5, numeric: true },
  { label: 'Part', widthPercent: 16 },
  { label: 'Finished T × W × L', widthPercent: 27 },
  { label: 'Rough size', widthPercent: 25 },
  { label: 'Grain along', widthPercent: 10 },
  { label: 'Measured or note', widthPercent: 13 },
];

const isWood = (code: string): code is WoodName => (woodNames as readonly string[]).includes(code);
const revisionOf = (n: number) => `R${String(n).padStart(2, '0')}`;

/** The printable sheets of one design's cut list. */
export function CutListPrintPage({ designCode }: { designCode: string }) {
  const read = useCutListPrint(designCode);
  if (read.data === undefined) {
    return (
      <main className="clp-page">
        <Notice tone="quiet" title="Laying out the cut list" role="status">
          Crafter is reading the cut list of {designCode} and its title block.
        </Notice>
      </main>
    );
  }
  if (!read.data.ok) {
    return (
      <main className="clp-page">
        <FeedbackNotice
          content={readFailureNotice(designCode, read.data)}
          actions={{
            onImportAgain: () => {
              navigate(cutListPath(designCode));
            },
            onReadAgain: () => {
              void read.refetch();
            },
          }}
        />
      </main>
    );
  }
  return <Printable designCode={designCode} data={read.data.value} />;
}

function Printable({ designCode, data }: { designCode: string; data: CutListPrintResponse }) {
  const { cutList: list, titleBlock } = data;
  const measureBox = useRef<HTMLDivElement>(null);
  const sheetsBox = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<PaginationInput | null>(null);
  /** Height taken off each sheet's body after a check found a sheet overflowing. */
  const [slackPx, setSlackPx] = useState(0);

  // Measure once the fonts are in: row heights depend on them.
  useLayoutEffect(() => {
    let cancelled = false;
    void document.fonts.ready.then(() => {
      const box = measureBox.current;
      if (cancelled || box === null) return;
      const body = box.querySelector<HTMLElement>('[data-clp-probe="empty"] .cr-sheet-body');
      const header = box.querySelector<HTMLElement>('[data-clp-probe="full"] .cr-ptable[aria-hidden="true"]');
      const tables = [...box.querySelectorAll<HTMLElement>('[data-clp-probe="full"] [data-clp-group]')];
      const closing = box.querySelector<HTMLElement>('[data-clp-probe="full"] .clp-closing');
      if (body === null || header === null || closing === null) return;
      setMeasured({
        bodyPx: body.clientHeight,
        headerPx: header.offsetHeight,
        groups: tables.map((table) => {
          const rows = [...table.querySelectorAll<HTMLElement>('tbody > tr')].map((tr) => tr.offsetHeight);
          return { captionPx: table.offsetHeight - rows.reduce((sum, h) => sum + h, 0), rowsPx: rows };
        }),
        // Its rule and the space above the rule are its own padding, so its height holds them.
        closingPx: closing.offsetHeight,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [data]);

  const sheets = useMemo(
    () => (measured === null ? null : paginate({ ...measured, bodyPx: measured.bodyPx - slackPx })),
    [measured, slackPx],
  );

  // Check what was drawn: if a sheet's body overflows (a draft sentence that wrapped further, a
  // rounding), lay out again with that much less room, a few times at most.
  useLayoutEffect(() => {
    const box = sheetsBox.current;
    if (sheets === null || box === null) return;
    const overflow = Math.max(
      0,
      ...[...box.querySelectorAll<HTMLElement>('.cr-sheet-body')].map((b) => b.scrollHeight - b.clientHeight),
    );
    if (overflow > 0 && slackPx < 400) setSlackPx((s) => s + overflow + 1);
  }, [sheets, slackPx]);

  const crossedPerSheet = (sheets ?? []).map((sheet) =>
    sheet.blocks.reduce(
      (sum, block) =>
        sum + block.rows.filter((r) => list.groups[block.group]?.rows[r]?.isComplete === false).length,
      0,
    ),
  );
  const revision = revisionOf(titleBlock.revisionNumber);
  const sheetCount = sheets?.length ?? 0;

  const sheetFor = (layout: SheetLayout | 'probe-full' | 'probe-empty', index: number): ReactNode => {
    const blocks =
      layout === 'probe-full'
        ? list.groups.map((group, g) => ({ group: g, rows: group.rows.map((_, r) => r), continued: false }))
        : layout === 'probe-empty'
          ? []
          : layout.blocks;
    const closing = layout === 'probe-full' || (layout !== 'probe-empty' && layout.closing);
    const sheetLabel =
      layout === 'probe-full' || layout === 'probe-empty' ? '1 of 1' : `${index + 1} of ${sheetCount}`;
    const crossedHere = blocks.some((block) =>
      block.rows.some((r) => list.groups[block.group]?.rows[r]?.isComplete === false),
    );
    const grainHere = blocks.some((block) =>
      block.rows.some((r) => {
        const row = list.groups[block.group]?.rows[r];
        return row !== undefined && grainView(row.grain, row.dimensions).kind === 'mark';
      }),
    );
    const draft = titleBlock.isDraft
      ? draftSentence(
          revision,
          layout === 'probe-full' || layout === 'probe-empty'
            ? [titleBlock.incompleteRowCount, titleBlock.incompleteRowCount]
            : crossedPerSheet,
          layout === 'probe-full' || layout === 'probe-empty' ? 1 : index,
        )
      : undefined;
    return (
      <Sheet
        head={{
          document: titleBlock.document,
          design: titleBlock.designName,
          code: titleBlock.designCode,
          revision,
          sheet: sheetLabel,
          ...(draft === undefined ? {} : { draft }),
        }}
        facts={[
          <>
            <Text style="body-strong">Target moisture content of the wood</Text>{' '}
            {list.targetMoistureContentPct === null ? (
              <PaperMissingValue word="Not set" inline />
            ) : (
              <Text style="dimension">{formatMm(list.targetMoistureContentPct)} %</Text>
            )}
          </>,
          'Finished size is T × W × L, measured along the part. L runs with the grain.',
        ]}
        legend={{
          marks: {
            tick: true,
            crossed: crossedHere || layout === 'probe-full',
            grain: grainHere || layout === 'probe-full',
          },
          modelFile: titleBlock.modelFileName,
          importedAt:
            data.importedAt === null ? (
              'a date Crafter did not record'
            ) : (
              // A date and time is one figure: never broken at its hyphens in the narrow legend.
              <span className="clp-nowrap">{formatIsoMinute(data.importedAt)}</span>
            ),
        }}
        titleBlock={{
          design: titleBlock.designName,
          code: titleBlock.designCode,
          revision,
          sheet: sheetLabel,
          document: titleBlock.document,
          status: titleBlock.isDraft
            ? { draft: true, incomplete: titleBlock.isIncomplete }
            : { draft: false, word: titleBlock.revisionStatus === 'released' ? 'Released' : 'Superseded' },
          issued: formatIsoMinute(titleBlock.issuedAt),
          author: titleBlock.author ?? 'Not set',
          units: titleBlock.units,
          tolerance: 'Not stated yet',
        }}
      >
        {blocks.length === 0 ? null : <PaperTableHeader columns={columns} />}
        {blocks.map((block) => {
          const group = list.groups[block.group];
          if (group === undefined) return null;
          return (
            <div
              key={`${block.group}-${block.continued ? 'c' : 'f'}`}
              data-clp-group={block.group}
              className="clp-group"
            >
              <PaperTable caption={<Caption group={group} continued={block.continued} />} columns={columns}>
                {block.rows.map((r) => {
                  const row = group.rows[r];
                  return row === undefined ? null : <PaperRow key={row.leaderCode} row={row} />;
                })}
              </PaperTable>
            </div>
          );
        })}
        {closing ? (
          <p className="cr-t-body clp-closing">
            {notOnListSentence(list, sheetCount <= 1 ? '1 sheet' : `${sheetCount} sheets`)}
          </p>
        ) : null}
      </Sheet>
    );
  };

  return (
    <main className="clp-page" aria-label={`Cut list of ${designCode}, to print`}>
      <PrintBar designCode={designCode} data={data} sheetCount={sheets === null ? null : sheetCount} />
      <div ref={measureBox} className="clp-measure" aria-hidden="true">
        <div data-clp-probe="full">{sheetFor('probe-full', 0)}</div>
        <div data-clp-probe="empty">{sheetFor('probe-empty', 0)}</div>
      </div>
      <div ref={sheetsBox} className="clp-sheets">
        {(sheets ?? []).map((sheet, i) => (
          <section key={i} className="clp-sheet" aria-label={`Sheet ${i + 1} of ${sheetCount}`}>
            {sheetFor(sheet, i)}
          </section>
        ))}
      </div>
    </main>
  );
}

function Caption({ group, continued }: { group: CutListGroup; continued: boolean }) {
  const title = groupTitle(group);
  const heading = group.heading;
  const wood = heading.kind === 'wood' && isWood(heading.material.code) ? heading.material.code : undefined;
  return (
    <MaterialLabel {...(wood === undefined ? {} : { wood })}>
      {heading.kind === 'no-material' ? (
        <PaperMissingValue word="No material yet: do not cut these" inline />
      ) : (
        <Text style="heading">
          {title.name}
          {title.thickness === null ? null : (
            <>
              , <Text style="dimension">{title.thickness}</Text> thick
            </>
          )}
        </Text>
      )}
      <Text style="body">
        · <Text style="dimension">{group.pieceCount}</Text> {group.pieceCount === 1 ? 'piece' : 'pieces'}
        {continued ? ', continued' : ''}
      </Text>
    </MaterialLabel>
  );
}

function PaperRow({ row }: { row: CutListRow }) {
  const dims = dimensionsView(row.dimensions);
  const grain = grainView(row.grain, row.dimensions);
  const rough = roughText(row.roughSize);
  const other = row.sameSizeOtherShapeAs[0];
  return (
    <TableRow>
      <Cell>
        <TickBox
          crossed={!row.isComplete}
          label={row.isComplete ? 'Box to tick when cut' : 'Crossed out: incomplete, do not cut'}
        />
      </Cell>
      <Cell numeric>
        <Text style="dimension-lg">{row.quantity}</Text>
      </Cell>
      <Cell header="row">
        <CellStack>
          <Text style="code-md">{formatCodesLabel(row.codesLabel)}</Text>
          <Text style="body">{row.name}</Text>
          {other === undefined ? null : (
            <Text style="caption">Same blank as {formatCodesLabel(other.codesLabel)}, other shape</Text>
          )}
        </CellStack>
      </Cell>
      <Cell>
        {dims.kind === 'figure' ? (
          <Text style="dimension-lg">{dims.text}</Text>
        ) : dims.kind === 'length' ? (
          <CellStack>
            <Text style="dimension-lg">{dims.text}</Text>
            {dims.source === 'parameter' ? (
              <SourceMark source="parameter" parameter={dims.parameter ?? ''} />
            ) : (
              <SourceMark source="typed" />
            )}
          </CellStack>
        ) : (
          <PaperMissingValue word={dims.word} reason={dims.paperReason} />
        )}
      </Cell>
      <Cell>
        {rough.isFigure ? (
          <Text style="dimension-lg">{rough.text}</Text>
        ) : (
          <Text style="body">{rough.text}</Text>
        )}
      </Cell>
      <Cell>
        {grain.kind === 'mark' ? (
          <GrainMark direction="along" figure={grain.figure} label="Grain along the length" stacked />
        ) : grain.kind === 'words' ? (
          <Text style="caption">{grain.text}</Text>
        ) : (
          <PaperMissingValue word={grain.word} reason={grain.paperReason} />
        )}
      </Cell>
      <Cell>
        <WritingLines count={2} />
      </Cell>
    </TableRow>
  );
}

/** Above the sheets on screen only: what will print, the author when none is set (D20), and Print. */
function PrintBar({
  designCode,
  data,
  sheetCount,
}: {
  designCode: string;
  data: CutListPrintResponse;
  sheetCount: number | null;
}) {
  const setAuthor = useSetAuthor();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const author = data.titleBlock.author;
  const save = async () => {
    if (name.trim() === '') {
      setError('The title block needs a name: write the one to print as the author.');
      return;
    }
    const result = await setAuthor.mutateAsync(name.trim());
    if (!result.ok) setError(result.failure.message);
  };
  return (
    <div className="clp-bar">
      <div className="clp-bar-row">
        <Text style="title" as="h1">
          Cut list, to print
        </Text>
        <Link label="Back to the cut list" size="body" href={cutListPath(designCode)} />
      </div>
      <Text style="body" as="p">
        {sheetCount === null
          ? 'Laying the rows out on A4 sheets…'
          : `${sheetCount} ${sheetCount === 1 ? 'sheet' : 'sheets'} of A4 landscape, each marked Draft${data.titleBlock.isIncomplete ? ' and Incomplete' : ''}. Print them with your browser at 100 %, with no margins added.`}
      </Text>
      {author === null ? (
        <Notice tone="open" title="Who is the author of these sheets?">
          Every printed sheet names its author in the title block. Crafter asks once and keeps the name in the
          library settings for every print after this one.
        </Notice>
      ) : null}
      <div className="clp-bar-row">
        {author === null ? (
          <>
            <TextField
              label="Author"
              value={name}
              onChange={(next) => {
                setName(next);
                setError(null);
              }}
              {...(error === null ? {} : { error })}
            />
            <Button
              variant="secondary"
              label={setAuthor.isPending ? 'Saving…' : 'Save the author'}
              onClick={() => {
                if (!setAuthor.isPending) void save();
              }}
            />
          </>
        ) : null}
        <Button
          variant="primary"
          icon="print"
          label="Print"
          disabled={author === null || sheetCount === null}
          onClick={() => {
            window.print();
          }}
        />
      </div>
    </div>
  );
}
