// The React twins of the specialised previews: the viewer and the part panel, and paper.
// Part of the specimen lists of src/previews.tsx; read its header first.

import type { CSSProperties, ReactElement } from 'react';
import { DraftMark } from './DraftMark.tsx';
import { GrainMark } from './GrainMark.tsx';
import { MaterialLabel } from './Labels.tsx';
import { Legend } from './Legend.tsx';
import { MaterialPicker, MaterialPopover, type MaterialOption } from './MaterialPicker.tsx';
import { MissingValue, PaperMissingValue } from './MissingValue.tsx';
import { PaperTable, PaperTableHeader, type PaperColumn } from './PaperTable.tsx';
import { PartPreview } from './PartPreview.tsx';
import type { PreviewRow, PreviewSpecimen } from './previews.tsx';
import { PropertyList } from './PropertyList.tsx';
import { Sheet } from './Sheet.tsx';
import { SourceMark } from './SourceMark.tsx';
import { Cell, CellStack, Table, TableHead, TableRow } from './Table.tsx';
import { Text, ValueStack } from './Text.tsx';
import { TickBox } from './TickBox.tsx';
import { TitleBlock, type TitleBlockProps } from './TitleBlock.tsx';
import { paintClass, ViewerFrame, type ViewerPaint } from './Viewer.tsx';
import { WritingLines } from './WritingLine.tsx';

const noop = () => undefined;
const stage = (
  items: readonly ReactElement[],
  options: { top?: boolean; style?: CSSProperties } = {},
): PreviewRow => ({
  kind: 'stage',
  ...options,
  items,
});
const paper: CSSProperties = { background: 'var(--print-ground)' };

/** The box the previews draw: three faces and their edges. */
const faces = ['M4 8L20 3L36 8L20 13Z', 'M4 8L20 13L20 21L4 16Z', 'M20 13L36 8L36 16L20 21Z'] as const;
const edges = 'M4 8L20 3L36 8L20 13Z M4 8L4 16L20 21L36 16L36 8 M20 13L20 21';

function Box({ face, edge, transform }: { face: ViewerPaint; edge: ViewerPaint; transform: string }) {
  return (
    <g transform={transform}>
      {faces.map((d) => (
        <path key={d} className={paintClass(face)} d={d} />
      ))}
      <path className={paintClass(edge)} d={edges} />
    </g>
  );
}

const viewerDrawing = (
  <svg
    className="cr-vw"
    viewBox="0 0 560 300"
    role="img"
    aria-label="Parts in each state: dimmed, selected, same shape, hidden inside, a placeholder, a solid with no ID and a cable"
  >
    <Box face="face-dim" edge="edge-dim" transform="translate(10 40) scale(3)" />
    <Box face="face-sel" edge="edge" transform="translate(140 20) scale(3)" />
    <path className={paintClass('dimline-sel')} d="M152 108L200 92M146 104L158 112M194 88L206 96" />
    <text className={paintClass('dimtext')} x="140" y="140">
      473.4
    </text>
    <Box face="face-match" edge="edge" transform="translate(270 40) scale(3)" />
    <g transform="translate(400 20) scale(3)">
      {faces.map((d) => (
        <path key={d} className={paintClass('face-dim')} d={d} />
      ))}
      <path className={paintClass('edge-dim')} d={edges} />
      <path
        className={paintClass('through')}
        d="M12 10L20 7.5L28 10L20 12.5Z M12 10L12 14L20 16.5L28 14L28 10"
      />
    </g>
    <path className={paintClass('placeholder')} d="M30 190H150V260H30Z" />
    <g transform="translate(190 175) scale(2.5)">
      <path className={paintClass('unlinked')} d={edges} />
    </g>
    <path className={paintClass('line-dim')} d="M330 250C380 200 430 280 540 230" />
    <path className={paintClass('line')} d="M330 200C390 170 440 220 540 190" />
  </svg>
);

const paintRows = [
  ['Every other part', 'part-dim, part-edge-dim', 'cr-vw-face-dim, cr-vw-edge-dim'],
  ['Selected part, with its length', 'part-selected, part-edge, accent', 'cr-vw-face-sel, cr-vw-dimline-sel'],
  ['Same shape as the selection', 'part-match, part-edge', 'cr-vw-face-match'],
  ['Selected, hidden inside a part', 'part-selected, outline', 'cr-vw-through'],
  ['Placeholder, solid with no ID', 'accent-text, dashed', 'cr-vw-placeholder, cr-vw-unlinked'],
  ['A cable at rest and dimmed', 'part, part-dim', 'cr-vw-line, cr-vw-line-dim'],
] as const;

const woods: readonly MaterialOption[] = [
  { wood: 'oak', name: 'Oak, European', facts: '680 kg/m³ · 5.0 kN' },
  { wood: 'ash', name: 'Ash, European', facts: '680 kg/m³ · 6.6 kN' },
  { wood: 'walnut', name: 'Walnut, European', facts: '640 kg/m³ · 5.4 kN' },
];

const popover = {
  search: { label: 'Find a material', placeholder: 'Name, Latin or Czech', value: '', onChange: noop },
  legend: 'Woods · 18',
  name: 'mp',
  options: woods,
  value: 'oak',
  onChange: noop,
} as const;

/** The columns of the cut list's paper tables, as the PaperTable and Sheet previews give them. */
const cutListColumns: readonly PaperColumn[] = [
  { label: 'Cut', widthPercent: 4 },
  { label: 'Qty', widthPercent: 5, numeric: true },
  { label: 'Part', widthPercent: 16 },
  { label: 'Finished T × W × L', widthPercent: 27 },
  { label: 'Rough size', widthPercent: 25 },
  { label: 'Grain along', widthPercent: 10 },
  { label: 'Measured or note', widthPercent: 13 },
];

const tick = <TickBox label="Box to tick when cut" />;
const lines = <WritingLines count={2} />;
const grainAlong = <GrainMark direction="along" stacked figure="473.4 mm" label="Grain along the length" />;

function PaperRow({
  box,
  qty,
  part,
  finished,
  rough,
  grain,
}: {
  box: ReactElement;
  qty: string;
  part: ReactElement;
  finished: ReactElement;
  rough: ReactElement;
  grain: ReactElement;
}) {
  return (
    <TableRow>
      <Cell>{box}</Cell>
      <Cell numeric>
        <Text style="dimension-lg">{qty}</Text>
      </Cell>
      <Cell header="row">{part}</Cell>
      <Cell>{finished}</Cell>
      <Cell>{rough}</Cell>
      <Cell>{grain}</Cell>
      <Cell>{lines}</Cell>
    </TableRow>
  );
}

const oakTable = (
  <PaperTable
    columns={cutListColumns}
    caption={
      <MaterialLabel wood="oak">
        <Text style="heading">
          Oak, European, <Text style="dimension">45 mm</Text> thick
        </Text>
        <Text style="body">
          · <Text style="dimension">6</Text> pieces
        </Text>
      </MaterialLabel>
    }
  >
    <PaperRow
      box={tick}
      qty="1"
      part={
        <CellStack>
          <Text style="code-md">P-001</Text>
          <Text style="body">Ring segment 1</Text>
          <Text style="caption">Cable entry hole: not like P-002 to P-006</Text>
        </CellStack>
      }
      finished={<Text style="dimension-lg">45 × 60 × 473.4 mm</Text>}
      rough={<Text style="dimension-lg">50 × 65 × 500 mm</Text>}
      grain={grainAlong}
    />
    <PaperRow
      box={tick}
      qty="5"
      part={
        <CellStack>
          <Text style="code-md">P-002 to P-006</Text>
          <Text style="body">Ring segment 2</Text>
        </CellStack>
      }
      finished={<Text style="dimension-lg">45 × 60 × 473.4 mm</Text>}
      rough={<Text style="dimension-lg">50 × 65 × 500 mm</Text>}
      grain={grainAlong}
    />
  </PaperTable>
);

const titleBlock: TitleBlockProps = {
  design: 'Hex pendant',
  code: 'HX-001',
  revision: 'R01',
  sheet: '1 of 2',
  document: 'Cut list',
  status: { draft: true, incomplete: false },
  issued: '2026-12-24 16:48',
  author: 'Radek',
  units: 'mm',
  tolerance: 'Not stated yet',
};

const draftSentence =
  'R01 is not released: its sizes may still change. Before you cut, check that this is the latest print.';

/** The specimens of the viewer, the part panel and the marks beside sizes (Batch B). */
export const viewerPreviews: readonly PreviewSpecimen[] = [
  {
    component: 'Viewer',
    group: 'Viewer and part panel',
    rows: [
      stage(
        [
          <ViewerFrame
            key={1}
            height="calc(var(--space-7) * 8 + var(--space-4))"
            onReset={noop}
            onFit={noop}
            hint="Drag to turn, scroll to zoom, click a part to select it."
            onClearSelection={noop}
          >
            {viewerDrawing}
          </ViewerFrame>,
        ],
        { style: { display: 'block' } },
      ),
      stage(
        [
          <Table key={1} compact>
            <TableHead>
              <tr>
                <Cell header="col" widthPercent={32}>
                  In the drawing, left to right
                </Cell>
                <Cell header="col" widthPercent={38}>
                  Paint
                </Cell>
                <Cell header="col" widthPercent={30}>
                  Class
                </Cell>
              </tr>
            </TableHead>
            <tbody>
              {paintRows.map(([what, paint, className]) => (
                <TableRow key={what}>
                  <Cell header="row">{what}</Cell>
                  <Cell kind="code">{paint}</Cell>
                  <Cell kind="code">{className}</Cell>
                </TableRow>
              ))}
            </tbody>
          </Table>,
        ],
        { style: { display: 'block', paddingTop: 0 } },
      ),
    ],
  },
  {
    component: 'PartPreview',
    group: 'Viewer and part panel',
    rows: [
      stage(
        [
          <div key={1} style={{ flex: '0 1 var(--width-panel)' }}>
            <PartPreview
              label="Ring segment 2 on its own"
              onReset={noop}
              onFit={noop}
              caption="Turns on its own, not with the model"
            >
              <svg
                className="cr-vw"
                viewBox="0 0 320 140"
                style={{ maxWidth: 'calc(var(--space-7) * 6 + var(--space-6))' }}
                aria-hidden="true"
              >
                <Box face="face" edge="edge" transform="translate(40 6) scale(6)" />
              </svg>
            </PartPreview>
          </div>,
          <div key={2} style={{ flex: '0 1 var(--width-panel)' }}>
            <PartPreview
              missing={{
                title: 'No geometry in the last import',
                reason: 'No object in model.FCStd carries P-027.',
              }}
            />
          </div>,
        ],
        { top: true },
      ),
    ],
  },
  {
    component: 'MaterialPicker',
    group: 'Viewer and part panel',
    rows: [
      stage(
        [
          <div
            key={1}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--space-4)',
              width: 'var(--width-list-max)',
            }}
          >
            <MaterialPicker
              label="Material"
              value={woods[0]}
              ids={{ label: 'mp-l1', value: 'mp-v1' }}
              open={false}
              onToggle={noop}
              onOpenChange={noop}
              popover={popover}
            />
            <MaterialPicker
              label="Material, not set"
              value={undefined}
              ids={{ label: 'mp-l2', value: 'mp-v2' }}
              open={false}
              onToggle={noop}
              onOpenChange={noop}
              popover={popover}
            />
          </div>,
          <MaterialPopover
            key={2}
            {...popover}
            inFlow
            looks={{ ash: 'hover', walnut: 'focus' }}
            onClose={noop}
          />,
        ],
        { top: true },
      ),
    ],
  },
  {
    component: 'GrainMark',
    group: 'Viewer and part panel',
    rows: [
      stage([
        <GrainMark key={1} direction="along" figure="473.4 mm" label="Grain along the length" />,
        <GrainMark
          key={2}
          direction="across"
          figure="200 mm"
          label="Grain along the length, the shorter side of the face"
        />,
        <GrainMark key={3} direction="along" stacked figure="473.4 mm" label="Grain along the length" />,
        <Text key={4} style="body" muted>
          Not wood
        </Text>,
      ]),
    ],
  },
  {
    component: 'SourceMark',
    group: 'Viewer and part panel',
    rows: [
      stage(
        [
          <PropertyList
            key={1}
            items={[
              {
                term: 'From the box',
                kind: 'plain',
                value: <Text style="dimension">45 × 60 × 473.4 mm</Text>,
              },
              {
                term: 'From a parameter',
                kind: 'plain',
                value: (
                  <ValueStack>
                    <Text style="dimension">2068.1 mm long</Text>
                    <SourceMark source="parameter" parameter="led_len" />
                  </ValueStack>
                ),
              },
              {
                term: 'Typed',
                kind: 'plain',
                value: (
                  <ValueStack>
                    <Text style="dimension">2070 mm long</Text>
                    <SourceMark source="typed" />
                  </ValueStack>
                ),
              },
            ]}
          />,
        ],
        { style: { display: 'block', maxWidth: 'var(--width-main)' } },
      ),
    ],
  },
  {
    component: 'MissingValue',
    group: 'Viewer and part panel',
    rows: [
      stage(
        [
          <div key={1} style={{ maxWidth: 'var(--width-side)' }}>
            <MissingValue
              word="No length"
              reason="Its box, 10 × 597 × 689.4 mm, is the ring it forms, not a length to cut."
              fix={{ label: 'Take its length from a parameter…', onClick: noop }}
            />
          </div>,
          <MissingValue key={2} word="Not chosen" reason="200 or 230.9 mm" />,
        ],
        { top: true },
      ),
      stage(
        [
          <div
            key={1}
            style={{
              display: 'flex',
              gap: 'var(--space-5)',
              alignItems: 'flex-start',
              padding: 'var(--space-4)',
              background: 'var(--print-ground)',
            }}
          >
            <PaperMissingValue word="No length" reason="Its box is a ring, not a length" />
            <PaperMissingValue word="Not chosen" reason="200 or 230.9 mm" />
            <Text style="body">
              Target moisture content <PaperMissingValue word="Not set" inline />
            </Text>
          </div>,
        ],
        { top: true, style: { paddingTop: 0 } },
      ),
    ],
  },
];

/** The specimens of paper (Batch B). */
export const paperPreviews: readonly PreviewSpecimen[] = [
  {
    component: 'Sheet',
    group: 'Paper',
    rows: [
      {
        kind: 'bare',
        item: (
          <Sheet
            head={{
              document: 'Cut list',
              design: 'Hex pendant',
              code: 'HX-001',
              revision: 'R01',
              sheet: '1 of 2',
              draft: draftSentence,
            }}
            facts={[
              <>
                <Text style="body-strong">Target moisture content of the wood</Text>{' '}
                <Text style="dimension">9 %</Text>
              </>,
              'Finished size is T × W × L, measured along the part. L runs with the grain.',
            ]}
            legend={{
              marks: { tick: true, crossed: false, grain: true },
              modelFile: 'model.FCStd',
              importedAt: '2026-12-24 16:42',
            }}
            titleBlock={titleBlock}
          >
            <PaperTableHeader columns={cutListColumns} />
            {oakTable}
            <PaperTable
              columns={cutListColumns}
              caption={
                <MaterialLabel>
                  <Text style="heading">2-core cable, 24 V side</Text>
                  <Text style="body">
                    · <Text style="dimension">1</Text> piece
                  </Text>
                </MaterialLabel>
              }
            >
              <PaperRow
                box={tick}
                qty="1"
                part={
                  <CellStack>
                    <Text style="code-md">P-028</Text>
                    <Text style="body">Feed cable</Text>
                  </CellStack>
                }
                finished={<Text style="dimension-lg">4 × 4 × 647.1 mm</Text>}
                rough={<Text style="dimension-lg">4 × 4 × 800 mm</Text>}
                grain={<Text style="caption">Not wood</Text>}
              />
            </PaperTable>
          </Sheet>
        ),
      },
    ],
  },
  {
    component: 'TitleBlock',
    group: 'Paper',
    rows: [stage([<TitleBlock key={1} {...titleBlock} />], { style: paper })],
  },
  {
    component: 'DraftMark',
    group: 'Paper',
    rows: [
      stage(
        [
          // The DraftMark preview's head is a <div> with a <p> title; the Sheet's (SheetHead) is a <header> with an <h1>.
          <div key={1} className="cr-sheet-head">
            <div className="cr-val" style={{ gap: 'var(--space-1)' }}>
              <Text style="title" as="p">
                Cut list
              </Text>
              <Text style="body" as="p">
                Hex pendant · <Text style="code-md">HX-001</Text> · revision <Text style="code-md">R01</Text>{' '}
                · sheet <Text style="code-md">1 of 2</Text>
              </Text>
            </div>
            <DraftMark>{draftSentence}</DraftMark>
          </div>,
        ],
        { style: { display: 'block', background: 'var(--print-ground)' } },
      ),
    ],
  },
  {
    component: 'TickBox',
    group: 'Paper',
    rows: [
      stage(
        [
          <TickBox key={1} label="Box to tick when cut" />,
          <TickBox key={2} crossed label="Crossed out: incomplete, do not cut" />,
        ],
        { style: paper },
      ),
    ],
  },
  {
    component: 'WritingLine',
    group: 'Paper',
    rows: [
      stage(
        [
          <div key={1} style={{ width: 'calc(var(--space-1) * 36.5)' }}>
            <WritingLines count={2} />
          </div>,
        ],
        { style: paper },
      ),
    ],
  },
  {
    component: 'Legend',
    group: 'Paper',
    rows: [
      stage(
        [
          <Legend
            key={1}
            marks={{ tick: true, crossed: true, grain: true }}
            modelFile="model.FCStd"
            importedAt="2026-12-24 16:42"
          />,
        ],
        { style: paper },
      ),
    ],
  },
  {
    component: 'PaperTable',
    group: 'Paper',
    rows: [
      stage(
        [
          <PaperTableHeader key={1} columns={cutListColumns} />,
          <PaperTable
            key={2}
            columns={cutListColumns}
            caption={
              <MaterialLabel wood="oak">
                <Text style="heading">
                  Oak, European, <Text style="dimension">45 mm</Text> thick
                </Text>
                <Text style="body">
                  · <Text style="dimension">6</Text> pieces
                </Text>
              </MaterialLabel>
            }
          >
            <PaperRow
              box={tick}
              qty="1"
              part={
                <CellStack>
                  <Text style="code-md">P-001</Text>
                  <Text style="body">Ring segment 1</Text>
                  <Text style="caption">Cable entry hole: not like P-002 to P-006</Text>
                </CellStack>
              }
              finished={<Text style="dimension-lg">45 × 60 × 473.4 mm</Text>}
              rough={<Text style="dimension-lg">50 × 65 × 500 mm</Text>}
              grain={grainAlong}
            />
            <PaperRow
              box={tick}
              qty="5"
              part={
                <CellStack>
                  <Text style="code-md">P-002 to P-006</Text>
                  <Text style="body">Ring segment 2</Text>
                </CellStack>
              }
              finished={<Text style="dimension-lg">45 × 60 × 473.4 mm</Text>}
              rough={<Text style="dimension-lg">50 × 65 × 500 mm</Text>}
              grain={grainAlong}
            />
          </PaperTable>,
          <PaperTable
            key={3}
            columns={cutListColumns}
            caption={
              <MaterialLabel>
                <Text style="heading">LED strip, 24 V</Text>
                <Text style="body">
                  · <Text style="dimension">1</Text> piece
                </Text>
              </MaterialLabel>
            }
          >
            <PaperRow
              box={<TickBox crossed label="Crossed out: incomplete, do not cut" />}
              qty="1"
              part={
                <CellStack>
                  <Text style="code-md">P-020</Text>
                  <Text style="body">LED strip</Text>
                </CellStack>
              }
              finished={<PaperMissingValue word="No length" reason="Its box is a ring, not a length" />}
              rough={<Text style="body">Not entered</Text>}
              grain={<Text style="caption">Not known</Text>}
            />
          </PaperTable>,
        ],
        { style: { display: 'block', background: 'var(--print-ground)' } },
      ),
    ],
  },
];
