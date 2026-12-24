// What the markup comparison cannot show: behaviour in the markup, and the combinations
// that the types forbid. `pnpm typecheck` fails if a @ts-expect-error line stops being an error.

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { snapshotTokens } from '../scripts/generate.ts';
import { Badge } from './Badge.tsx';
import { Checkbox } from './Checkbox.tsx';
import { Dialog, type DialogProps } from './Dialog.tsx';
import { FileField } from './FileField.tsx';
import { IconButton } from './IconButton.tsx';
import { Link } from './Link.tsx';
import { Notice } from './Notice.tsx';
import type { SegmentedControlProps } from './SegmentedControl.tsx';
import { Cell, TableGroupHead, TableRow } from './Table.tsx';
import { typeStyles } from './Text.tsx';
import { DimensionField, TextField } from './TextField.tsx';
import { ViewerFrame } from './Viewer.tsx';

const noop = () => undefined;

describe('type styles', () => {
  test("the list of type styles is tokens.json's", () => {
    const fromTokens = snapshotTokens().typeGroups.flatMap((g) => g.styles.map((s) => s.name));
    expect([...typeStyles]).toEqual(fromTokens);
  });
});

describe('controls', () => {
  test('a checkbox in the mixed state is marked as the preview marks it', () => {
    expect(renderToStaticMarkup(<Checkbox label="All" checked={false} mixed onChange={noop} />)).toContain(
      'data-indeterminate=""',
    );
    expect(renderToStaticMarkup(<Checkbox label="All" checked={false} onChange={noop} />)).not.toContain(
      'data-indeterminate',
    );
  });

  test('a one-off icon button carries no aria-pressed; a tool that stays on does', () => {
    expect(renderToStaticMarkup(<IconButton icon="more" label="More actions" />)).not.toContain(
      'aria-pressed',
    );
    expect(
      renderToStaticMarkup(<IconButton icon="section" label="Section view" pressed={false} />),
    ).toContain('aria-pressed="false"');
  });

  test('a column width is written as a percentage', () => {
    expect(
      renderToStaticMarkup(
        <table>
          <thead>
            <tr>
              <Cell header="col" widthPercent={12}>
                ID
              </Cell>
            </tr>
          </thead>
        </table>,
      ),
    ).toContain('style="width:12%"');
  });

  test('a dialog points its labels at its title and body', () => {
    const html = renderToStaticMarkup(
      <Dialog
        id="x"
        title="Delete P-001?"
        closeLabel="Close without deleting"
        cancel={{ label: 'Cancel' }}
        confirm={{ variant: 'danger', label: 'Delete P-001', onClick: noop }}
        onClose={noop}
      >
        The model file is not touched.
      </Dialog>,
    );
    expect(html).toContain('aria-labelledby="x-title"');
    expect(html).toContain('id="x-title"');
    expect(html).toContain('aria-describedby="x-desc"');
    expect(html).toContain('id="x-desc"');
    expect(html).toContain('class="cr-scrim"');
  });

  test('impossible combinations are type errors', () => {
    const elements = [
      // @ts-expect-error "spoon" is not an icon.
      <IconButton key={1} icon="spoon" label="Spoon" />,
      // @ts-expect-error The warning icon is kept for safety, never a notice's.
      <Notice key={2} tone="good" icon="warning" title="Done">
        Text
      </Notice>,
      // @ts-expect-error A danger notice needs its badge.
      <Notice key={3} tone="danger" title="Failed">
        Text
      </Notice>,
      // @ts-expect-error A refused file has a name.
      <FileField key={5} label="L" hint="H" buttonLabel="B" onChoose={noop} error="Wrong" />,
      // @ts-expect-error A link is a place or an action, not both.
      <Link key={6} label="Go" href="#" onClick={noop} />,
      // @ts-expect-error A dimension field has a unit.
      <DimensionField key={7} label="Length" value="1" onChange={noop} />,
      // @ts-expect-error A neutral badge may carry unlock or revision only.
      <Badge key={9} status="neutral" label="Draft" icon="check" />,
      // @ts-expect-error A field shows help or an error, not both.
      <TextField key={10} label="ID" value="P-03" help="Help" error="Used" onChange={noop} />,
    ];
    // @ts-expect-error A dialog confirms with the primary or the danger button only.
    const confirm: DialogProps['confirm'] = { variant: 'secondary', label: 'Go', onClick: noop };
    // @ts-expect-error A segmented control has at least two segments.
    const segments: SegmentedControlProps<'a'>['segments'] = [{ value: 'a', label: 'A' }];
    expect([...elements, confirm, segments]).toHaveLength(10);
  });
});

describe('the slots added for showing and hiding parts (FR-38)', () => {
  test('a group head with actions puts the count and the actions on one line after the name', () => {
    expect(renderToStaticMarkup(<TableGroupHead count={5}>Wood</TableGroupHead>)).toBe(
      '<div class="cr-table-group">Wood<span class="cr-t-code cr-muted">5</span></div>',
    );
    expect(
      renderToStaticMarkup(
        <TableGroupHead
          count={5}
          actions={<IconButton icon="show" label="Hide the 5 parts of the wood layer" />}
        >
          Wood
        </TableGroupHead>,
      ),
    ).toMatch(
      /^<div class="cr-table-group">Wood<div class="cr-cell-row"><span class="cr-t-code cr-muted">5<\/span><button class="cr-iconbtn" type="button" aria-label="Hide the 5 parts of the wood layer">/,
    );
  });

  test('a muted row carries cr-muted, beside its state; a plain row has no class', () => {
    const row = (props: { state?: 'selected'; muted?: boolean }) =>
      renderToStaticMarkup(
        <table>
          <tbody>
            <TableRow {...props}>
              <td>P-002</td>
            </TableRow>
          </tbody>
        </table>,
      );
    expect(row({})).toContain('<tr><td>');
    expect(row({ muted: true })).toContain('<tr class="cr-muted">');
    expect(row({ state: 'selected', muted: true })).toContain('<tr class="cr-row-selected cr-muted">');
  });

  test('the viewer foot carries the status line before the hint, only when given', () => {
    const frame = (status?: string) =>
      renderToStaticMarkup(
        <ViewerFrame
          onReset={noop}
          onFit={noop}
          hint="Drag to turn."
          {...(status === undefined ? {} : { status })}
        >
          drawing
        </ViewerFrame>,
      );
    expect(frame()).toContain(
      '<div class="cr-viewer-foot"><p class="cr-t-caption cr-muted">Drag to turn.</p></div>',
    );
    expect(frame('1 part is hidden.')).toContain(
      '<div class="cr-viewer-foot">1 part is hidden.<p class="cr-t-caption cr-muted">Drag to turn.</p></div>',
    );
  });
});
