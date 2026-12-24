// The React twin of each design-system preview, row by row: what `src/preview.test.tsx`
// compares with the preview's markup, what the test page in apps/web shows beside the
// preview, and what e2e/ui.spec.ts compares computed styles with. One list, so all three
// see the same specimens.
//
// Layout values that a preview writes inline (a width, a flex basis) are repeated here,
// written with tokens, so that both columns of the test page lay out alike. The markup
// comparison ignores them (packages/ui/README.md, "Same markup").

import type { CSSProperties, ReactElement } from 'react';
import { Badge } from './Badge.tsx';
import { Button } from './Button.tsx';
import { Checkbox } from './Checkbox.tsx';
import { Dialog } from './Dialog.tsx';
import { EmptyState } from './EmptyState.tsx';
import { FileField } from './FileField.tsx';
import { WoodSlot } from './Icon.tsx';
import { IconButton, Toolbar, ToolbarSeparator } from './IconButton.tsx';
import { LayerLabel, MaterialLabel } from './Labels.tsx';
import { Link } from './Link.tsx';
import { Notice } from './Notice.tsx';
import { Panel, PanelFoot, PanelGroup, PanelHead, SectionDescription, SectionHead } from './Panel.tsx';
import { PropertyList, ValueRow } from './PropertyList.tsx';
import { RadioGroup } from './Radio.tsx';
import { SegmentedControl } from './SegmentedControl.tsx';
import { Select } from './Select.tsx';
import { LinkTabs, Tabs } from './Tabs.tsx';
import { Shell } from './Shell.tsx';
import { badgePreviewRows, buttonPreviewRows } from './specimens.ts';
import {
  Cell,
  CellStack,
  RowButton,
  Table,
  TableGroupHead,
  TableHead,
  TableRow,
  TableScroll,
  TableWrap,
  WasValue,
} from './Table.tsx';
import { Text, ValueStack } from './Text.tsx';
import { DimensionField, TextField } from './TextField.tsx';
import { Tooltip } from './Tooltip.tsx';

/** One row of a preview: a `.cr-stage` and its children, or one element outside any stage (the Shell's header). */
export type PreviewRow =
  | {
      readonly kind: 'stage';
      /** `cr-stage-top`, as the preview's stage has it. */
      readonly top?: boolean;
      /** The preview stage's inline style, in tokens. */
      readonly style?: CSSProperties;
      readonly items: readonly ReactElement[];
    }
  | { readonly kind: 'bare'; readonly item: ReactElement };

export type PreviewGroup = 'Controls' | 'Layout and messages' | 'Viewer' | 'Paper';

export type PreviewSpecimen = {
  /** The folder under design-system/components/. */
  readonly component: string;
  readonly group: PreviewGroup;
  readonly rows: readonly PreviewRow[];
};

const noop = () => undefined;
const stage = (
  items: readonly ReactElement[],
  options: { top?: boolean; style?: CSSProperties } = {},
): PreviewRow => ({
  kind: 'stage',
  ...options,
  items,
});
const block: CSSProperties = { display: 'block' };
const flush: CSSProperties = { paddingTop: 0 };

/** The box the Dialog preview puts each dialog in, so its contained scrim has something to fill. */
const dialogBox: CSSProperties = {
  position: 'relative',
  flex: '1 1 var(--width-side)',
  height: 'calc(var(--space-7) * 8 + var(--space-4))',
  overflow: 'hidden',
  borderRadius: 'var(--radius-lg)',
};

/** The specimens of the general controls (Batch A). */
export const controlPreviews: readonly PreviewSpecimen[] = [
  {
    component: 'Button',
    group: 'Controls',
    rows: buttonPreviewRows.map((row, r) =>
      stage(
        row.map((props, i) => <Button key={i} {...props} />),
        r === 0 ? {} : { style: flush },
      ),
    ),
  },
  {
    component: 'Badge',
    group: 'Controls',
    rows: badgePreviewRows.map((row, r) =>
      stage(
        row.map((props, i) => <Badge key={i} {...props} />),
        r === 0 ? {} : { style: flush },
      ),
    ),
  },
  {
    component: 'Checkbox',
    group: 'Controls',
    rows: [
      stage([
        <Checkbox key={1} label="Dry fit done" checked onChange={noop} />,
        <Checkbox key={2} label="Glue-up done" checked={false} onChange={noop} />,
        <Checkbox key={3} label="All checks" checked={false} mixed onChange={noop} />,
        <Checkbox key={4} label="Electrical test" checked={false} disabled onChange={noop} />,
      ]),
    ],
  },
  {
    component: 'Radio',
    group: 'Controls',
    rows: [
      stage([
        <RadioGroup
          key={1}
          legend="Cutting"
          name="cut"
          options={[
            { value: 'size', label: 'Cut to size' },
            { value: 'fit', label: 'Cut to fit' },
          ]}
          value="size"
          onChange={noop}
        />,
      ]),
    ],
  },
  {
    component: 'TextField',
    group: 'Controls',
    rows: [
      stage(
        [
          <TextField
            key={1}
            label="Design name"
            value="Pinwheel floor lamp"
            help="Shown on every sheet."
            onChange={noop}
          />,
          <DimensionField
            key={2}
            label="Plank length"
            value="1400"
            unit="mm"
            help="Key dimension"
            width="calc(var(--space-6) * 5)"
            onChange={noop}
          />,
          <TextField
            key={3}
            label="Part ID"
            value="P-03"
            error="P-03 is already used."
            width="calc(var(--space-5) * 7.5)"
            onChange={noop}
          />,
          <TextField
            key={4}
            label="Supplier"
            value=""
            placeholder="Not set"
            width="calc(var(--space-5) * 7.5)"
            onChange={noop}
          />,
        ],
        { top: true },
      ),
    ],
  },
  {
    component: 'Select',
    group: 'Controls',
    rows: [
      stage(
        [
          <Select
            key={1}
            label="Material"
            options={[
              { value: 'Oak, European', label: 'Oak, European' },
              { value: 'Ash', label: 'Ash' },
              { value: 'Birch', label: 'Birch' },
            ]}
            value="Oak, European"
            onChange={noop}
          />,
          <Select
            key={2}
            label="Grain direction"
            options={[
              { value: 'Along the length', label: 'Along the length' },
              { value: 'Across the width', label: 'Across the width' },
            ]}
            value="Along the length"
            onChange={noop}
          />,
          <Select
            key={3}
            label="Finish"
            options={[{ value: 'Left bare', label: 'Left bare' }]}
            value="Left bare"
            disabled
            onChange={noop}
          />,
        ],
        { top: true },
      ),
    ],
  },
  {
    component: 'Tabs',
    group: 'Controls',
    rows: [
      stage(
        [
          <Tabs
            key={1}
            label="Plan"
            tabs={[
              { id: 'parts', label: 'Parts', count: 12 },
              { id: 'joints', label: 'Joints', count: 8 },
              { id: 'materials', label: 'Materials' },
              { id: 'steps', label: 'Steps' },
              { id: 'checks', label: 'Checks' },
            ]}
            selected="parts"
            onSelect={noop}
          />,
        ],
        { style: block },
      ),
    ],
  },
  {
    component: 'IconButton',
    group: 'Controls',
    rows: [
      stage([
        <Toolbar key={1} label="View">
          <IconButton icon="rotate" label="Reset view" />
          <IconButton icon="zoom-fit" label="Fit model" />
          <ToolbarSeparator />
          <IconButton icon="section" label="Section view" pressed />
          <IconButton icon="explode" label="Exploded view" pressed={false} />
          <IconButton icon="isolate" label="Isolate part" pressed={false} />
        </Toolbar>,
        <IconButton key={2} icon="more" label="More actions" />,
        <IconButton key={3} icon="close" label="Close panel" />,
        <IconButton key={4} icon="undo" label="Undo" disabled />,
        <IconButton key={5} icon="photo" label="Add photo" touch />,
      ]),
    ],
  },
  {
    component: 'Tooltip',
    group: 'Controls',
    rows: [
      stage([
        <Tooltip key={1} label="Section view" shortcut="S" />,
        <Tooltip key={2} label="Isolate part" shortcut="I" />,
        <Tooltip key={3} label="Fit model" />,
      ]),
    ],
  },
  {
    component: 'SegmentedControl',
    group: 'Controls',
    rows: [
      stage([
        <SegmentedControl
          key={1}
          label="Model view"
          name="view"
          segments={[
            { value: 'assembled', label: 'Assembled' },
            { value: 'exploded', label: 'Exploded' },
            { value: 'section', label: 'Section' },
          ]}
          value="assembled"
          onChange={noop}
        />,
        <SegmentedControl
          key={2}
          label="Show"
          name="show"
          segments={[
            { value: 'parts', label: 'Parts', icon: 'part' },
            { value: 'drawings', label: 'Drawings', icon: 'drawing' },
          ]}
          value="parts"
          onChange={noop}
        />,
      ]),
    ],
  },
  {
    component: 'Link',
    group: 'Controls',
    rows: [
      stage([
        <Text key={1} style="body" as="p">
          Read <Link label="how to model for Crafter" href="#" /> before the first import.
        </Text>,
        <Link key={2} label="Take its length from a parameter…" size="body" onClick={noop} />,
        <Link key={3} label="Show in cut list" size="caption" onClick={noop} />,
        <Link key={4} label="Keyboard focus" size="body" onClick={noop} />,
      ]),
    ],
  },
  {
    component: 'Labels',
    group: 'Controls',
    rows: [
      stage([
        <LayerLabel key={1} layer="wood" name="Wood" />,
        <LayerLabel key={2} layer="electrical" name="Electrical" />,
        <LayerLabel key={3} layer="base" name="Shared base" />,
      ]),
      stage(
        [
          <MaterialLabel key={1} wood="oak">
            <Text style="heading">
              Oak, European, <Text style="dimension">45 mm</Text> thick
            </Text>
            <Text style="body">
              · <Text style="dimension">6</Text> pieces
            </Text>
          </MaterialLabel>,
          <MaterialLabel key={2} wood="walnut">
            <Text style="body">Walnut, European</Text>
          </MaterialLabel>,
        ],
        { style: flush },
      ),
    ],
  },
  {
    component: 'Table',
    group: 'Layout and messages',
    rows: [
      stage(
        [
          <TableWrap key={1}>
            <Table>
              <TableHead>
                <tr>
                  <Cell header="col" widthPercent={7}>
                    <Checkbox label="Select all" labelHidden checked={false} onChange={noop} />
                  </Cell>
                  <Cell header="col" widthPercent={12}>
                    ID
                  </Cell>
                  <Cell header="col" widthPercent={30}>
                    Part
                  </Cell>
                  <Cell header="col" widthPercent={30}>
                    Finished size
                  </Cell>
                  <Cell header="col" numeric widthPercent={21}>
                    Volume
                  </Cell>
                </tr>
              </TableHead>
              <tbody>
                {(
                  [
                    [
                      'P-008',
                      'LED profile 1',
                      'Profile1',
                      '7 × 16 × 346.4 mm',
                      '18,650 mm³',
                      undefined,
                      false,
                    ],
                    ['P-014', 'Diffuser 1', 'Diffuser1', '1.5 × 13 × 340.1 mm', '6,632 mm³', 'hover', true],
                    ['P-001', 'Ring segment 1', 'Segment1', undefined, '1,044,170 mm³', 'selected', true],
                    ['P-020', 'LED strip', 'LEDStrip', '10 × 597 × 689.4 mm', '20,681 mm³', undefined, false],
                  ] as const
                ).map(([id, name, object, size, volume, state, ticked]) => (
                  <TableRow key={id} {...(state === undefined ? {} : { state })}>
                    <Cell>
                      <Checkbox label={`Select ${id}`} labelHidden checked={ticked} onChange={noop} />
                    </Cell>
                    <Cell kind="code">{id}</Cell>
                    <Cell header="row">
                      <CellStack>
                        <RowButton label={name} selected={state === 'selected'} onSelect={noop} />
                        <Text style="code" muted>
                          {object}
                        </Text>
                      </CellStack>
                    </Cell>
                    {size === undefined ? (
                      <Cell>
                        <WasValue value="50 × 60 × 473.4 mm" was="45 × 60 × 473.4 mm" />
                      </Cell>
                    ) : (
                      <Cell kind="dimension">{size}</Cell>
                    )}
                    <Cell kind="dimension" numeric>
                      {volume}
                    </Cell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableWrap>,
        ],
        { style: block },
      ),
      stage(
        [
          <TableScroll
            key={1}
            label="Parts, 9"
            width="var(--width-list-max)"
            height="calc(var(--space-7) * 5)"
          >
            <TableGroupHead count={2}>
              <LayerLabel layer="wood" name="Wood" />
            </TableGroupHead>
            <Table compact>
              <TableHead hidden>
                <tr>
                  <Cell header="col">ID</Cell>
                  <Cell header="col">Part</Cell>
                </tr>
              </TableHead>
              <tbody>
                <TableRow>
                  <Cell kind="code">P-001</Cell>
                  <Cell header="row">
                    <RowButton label="Ring segment 1" selected={false} onSelect={noop} />
                  </Cell>
                </TableRow>
                <TableRow state="selected">
                  <Cell kind="code">P-002</Cell>
                  <Cell header="row">
                    <RowButton label="Ring segment 2" selected onSelect={noop} />
                  </Cell>
                </TableRow>
              </tbody>
            </Table>
            <TableGroupHead count={3}>
              <LayerLabel layer="base" name="Shared base" />
            </TableGroupHead>
            <Table compact>
              <TableHead hidden>
                <tr>
                  <Cell header="col">ID</Cell>
                  <Cell header="col">Part</Cell>
                </tr>
              </TableHead>
              <tbody>
                <TableRow>
                  <Cell kind="code">P-025</Cell>
                  <Cell header="row">
                    <RowButton label="Cable gripper 1" selected={false} onSelect={noop} />
                  </Cell>
                </TableRow>
                <TableRow>
                  <Cell kind="code">P-026</Cell>
                  <Cell header="row">
                    <RowButton label="Cable gripper 2" selected={false} onSelect={noop} />
                  </Cell>
                </TableRow>
                <TableRow>
                  <Cell kind="code">P-027</Cell>
                  <Cell header="row">
                    <CellStack>
                      <RowButton label="Cable gripper 3" selected={false} onSelect={noop} />
                      <span>
                        <Badge status="reserved" icon="status-reserved" label="Geometry missing" />
                      </span>
                    </CellStack>
                  </Cell>
                </TableRow>
              </tbody>
            </Table>
          </TableScroll>,
        ],
        { top: true, style: flush },
      ),
    ],
  },
  {
    component: 'Panel',
    group: 'Layout and messages',
    rows: [
      stage(
        [
          <Panel key={1} flex="2 1 calc(var(--space-7) * 8.75)">
            <SectionHead
              title="Solids with no ID"
              badge={{ status: 'open', icon: 'status-open', label: 'Not linked' }}
              count={2}
              actions={[{ variant: 'secondary', label: 'Add selected as new parts…' }]}
            />
            <SectionHead
              title="Unchanged parts"
              disclosure={{ expanded: false, onToggle: noop }}
              badge={{ status: 'good', icon: 'check', label: 'Unchanged' }}
              count={13}
            />
            <SectionHead
              title="Changed parts"
              disclosure={{ expanded: true, onToggle: noop }}
              badge={{ status: 'neutral', icon: 'revision', label: 'Geometry changed' }}
              count={1}
            />
            <SectionDescription>
              Crafter has reopened the checks that depend on a changed part. Nothing here needs an answer.
            </SectionDescription>
          </Panel>,
          <Panel key={2} flex="1 1 calc(var(--space-7) * 6.25)">
            <PanelHead code="P-027" name="Cable gripper 3" closeLabel="Close details" onClose={noop} />
            <PanelGroup title="Last seen in the model" caption="At the import of 14:51.">
              <PropertyList
                items={[
                  { term: 'Object', kind: 'code', value: 'Gripper3' },
                  { term: 'Finished size', kind: 'dimension', value: '10 × 10 × 14 mm' },
                ]}
              />
            </PanelGroup>
            <PanelFoot
              cancel={{ label: 'Cancel', onClick: noop }}
              confirm={{ label: 'Reassign…', onClick: noop }}
            />
          </Panel>,
        ],
        { top: true },
      ),
    ],
  },
  {
    component: 'PropertyList',
    group: 'Layout and messages',
    rows: [
      stage(
        [
          <PropertyList
            key={1}
            items={[
              {
                term: 'Name in the model',
                kind: 'plain',
                value: (
                  <ValueStack>
                    <Text style="body">Ring segment 2</Text>
                    <Text style="code" muted>
                      Segment2 · Part::Cut
                    </Text>
                  </ValueStack>
                ),
              },
              {
                term: 'Finished size',
                kind: 'plain',
                value: (
                  <ValueStack>
                    <Text style="dimension">45 × 60 × 473.4 mm</Text>
                    <Text style="caption" muted>
                      Measured along the part, not along the model&apos;s axes
                    </Text>
                  </ValueStack>
                ),
              },
              {
                term: 'Material',
                kind: 'plain',
                value: (
                  <ValueRow>
                    <WoodSlot wood="oak" />
                    Oak, European
                  </ValueRow>
                ),
              },
              { term: 'Rough size', kind: 'missing', value: 'Not set' },
              { term: 'Layer', kind: 'plain', value: <LayerLabel layer="wood" name="Wood" /> },
            ]}
          />,
        ],
        { style: { display: 'block', maxWidth: 'calc(var(--space-7) * 8.75)' } },
      ),
    ],
  },
  {
    component: 'Notice',
    group: 'Layout and messages',
    rows: [
      stage(
        [
          <Notice key={1} tone="quiet" title="1 object was not up to date when the model was read">
            FreeCAD marked <Text style="code">Box</Text> as touched. Crafter read its shape as last saved. To
            be sure of it, recompute in FreeCAD, save, and import again.
          </Notice>,
          <Notice key={2} tone="raised" title="If model.FCStd is open in FreeCAD">
            Reload it there afterwards with File › Revert, before you save in FreeCAD again.
          </Notice>,
          <Notice key={3} tone="good" icon="check" title="P-029 and P-030 are written into model.FCStd">
            Crafter kept the previous file in model/backup/ and imported the model again.
          </Notice>,
          <Notice
            key={4}
            tone="open"
            icon="status-open"
            title="model.FCStd was saved in FreeCAD at 17:12, after this import"
            actions={[{ variant: 'secondary', label: 'Import again' }]}
          >
            This list may be out of date, and Crafter writes nothing to the file until you import again.
          </Notice>,
          <Notice
            key={5}
            tone="danger"
            badge="Import failed"
            title="FreeCAD was not found"
            actions={[{ variant: 'secondary', label: 'Open settings' }]}
          >
            Install FreeCAD 26.3, or choose where its freecadcmd is in Settings. Nothing in the plan changed.
          </Notice>,
        ],
        {
          top: true,
          style: {
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(var(--width-side), 100%), 1fr))',
          },
        },
      ),
    ],
  },
  {
    component: 'Dialog',
    group: 'Layout and messages',
    rows: [
      stage(
        [
          <div key={1} style={dialogBox}>
            <Dialog
              id="dw"
              contained
              title="Write 2 IDs into model.FCStd?"
              closeLabel="Close without writing"
              cancel={{ label: 'Cancel' }}
              confirm={{ variant: 'primary', label: 'Write 2 IDs', onClick: noop }}
              onClose={noop}
            >
              Crafter gives <Text style="code">Box001</Text> the code P-029 and{' '}
              <Text style="code">Box002</Text> the code P-030, keeps the previous file in model/backup/, and
              imports the model again.
            </Dialog>
          </div>,
          <div key={2} style={dialogBox}>
            <Dialog
              id="dd"
              contained
              title="Delete the record of P-027, Cable gripper 3?"
              closeLabel="Close without deleting"
              cancel={{ label: 'Cancel' }}
              confirm={{ variant: 'danger', label: 'Delete P-027', icon: 'delete', onClick: noop }}
              onClose={noop}
            >
              This deletes the record and its note from draft R01. The code P-027 is never given out again.
              The model file is not touched.
            </Dialog>
          </div>,
        ],
        { top: true },
      ),
    ],
  },
  {
    component: 'EmptyState',
    group: 'Layout and messages',
    rows: [
      stage(
        [
          <EmptyState
            key={1}
            icon="model"
            title="No model attached"
            body="Crafter reads the parts and their sizes from a FreeCAD model. Attach the design's .FCStd file to see it here."
            action={{ label: 'Attach FreeCAD file…', onClick: noop }}
            help={{ label: 'How to model for Crafter', href: '#' }}
          />,
        ],
        { top: true },
      ),
    ],
  },
  {
    component: 'FileField',
    group: 'Layout and messages',
    rows: [
      stage(
        [
          <FileField
            key={1}
            label="FreeCAD model"
            hint="A FreeCAD file, .FCStd"
            emptyText="No file chosen"
            buttonLabel="Choose FreeCAD file…"
            onChoose={noop}
          />,
          <FileField
            key={2}
            label="FreeCAD model"
            hint="A FreeCAD file, .FCStd"
            file={{ name: 'wall_sconce.FCStd', description: '386 KB, a FreeCAD file' }}
            buttonLabel="Choose another file…"
            onChoose={noop}
          />,
          <FileField
            key={3}
            label="FreeCAD model"
            hint="A FreeCAD file, .FCStd"
            file={{ name: 'sconce_sketch.png' }}
            error="sconce_sketch.png is not a FreeCAD file. Choose a file that ends in .FCStd."
            buttonLabel="Choose another file…"
            onChoose={noop}
          />,
        ],
        {
          top: true,
          style: {
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(var(--width-side), 100%), 1fr))',
          },
        },
      ),
    ],
  },
  {
    component: 'Shell',
    group: 'Layout and messages',
    rows: [
      {
        kind: 'bare',
        item: (
          <Shell
            appBar={{
              homeHref: '#',
              crumbs: [{ label: 'Designs', href: '#' }],
              current: 'HX-001 Hex pendant',
            }}
            designBar={{
              name: 'Hex pendant',
              code: 'HX-001',
              revision: 'R01',
              revisionBadge: { status: 'neutral', icon: 'unlock', label: 'Draft' },
              model: {
                badge: { status: 'good', icon: 'check', label: 'Imported' },
                time: '24 December 2026, 16:42',
                action: { label: 'Import again' },
              },
            }}
            destinations={{
              label: 'Hex pendant',
              tabs: [
                { label: 'Model', href: '#', current: true },
                { label: 'Reconcile', href: '#', count: 3, countLabel: '3 to settle' },
                { label: 'Cut list', href: '#' },
              ],
            }}
          />
        ),
      },
      stage([
        <LinkTabs
          key={1}
          tabs={[
            { label: 'Model', href: '#', current: true },
            { label: 'Reconcile', href: '#', count: 3 },
            { label: 'Cut list', href: '#' },
          ]}
        />,
        <Text key={2} style="caption" muted as="p">
          Current, hover, keyboard focus.
        </Text>,
      ]),
    ],
  },
];

/**
 * The snapshot's component folders that have no React twin yet, and why. A test requires
 * every folder to be either in a specimen list above or here.
 */
export const notPortedReasons: Readonly<Record<string, string>> = {
  Chip: 'No V1 screen uses a chip.',
  Cover: 'The design system’s cover page, not a control.',
  DosAndDonts: 'Brand-book illustrations, not a control.',
  Slider: 'No V1 screen uses a slider.',
  Toggle: 'No V1 screen uses a toggle.',
  WoodTypes: 'The wood reference table of the brand book, not a control.',
  Viewer: 'Batch B.',
  PartPreview: 'Batch B.',
  MaterialPicker: 'Batch B.',
  GrainMark: 'Batch B.',
  SourceMark: 'Batch B.',
  MissingValue: 'Batch B.',
  Sheet: 'Batch B.',
  TitleBlock: 'Batch B.',
  DraftMark: 'Batch B.',
  TickBox: 'Batch B.',
  WritingLine: 'Batch B.',
  Legend: 'Batch B.',
  PaperTable: 'Batch B.',
};

export const notPorted: readonly string[] = Object.keys(notPortedReasons);
