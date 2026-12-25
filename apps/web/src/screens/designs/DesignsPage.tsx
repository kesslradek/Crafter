// Designs (artboard A): every design of the library with its model's state, how many parts the
// plan holds and what to do next. The page reads; `DesignsTable` only draws.
import type { DesignSummary, ModelState } from '@crafter/schema/api';
import {
  Badge,
  Button,
  Cell,
  CellStack,
  EmptyState,
  Link,
  Shell,
  Table,
  TableHead,
  TableRow,
  TableWrap,
  Text,
} from '@crafter/ui';
import { useEffect } from 'react';
import { useDesignDetails, useDesigns, useReconciliations } from '../../api/designs.ts';
import { modelStateBadge } from '../../app/labels.ts';
import { navigate } from '../../app/navigation.ts';
import { ReadFailure } from '../../app/notices.tsx';
import { planPartCount, settleSummary } from '../../app/settle.ts';
import { designPath, designsPath, newDesignPath, reconcilePath } from '../../pages.ts';
import { useSelection } from '../../state/selection.ts';
import { count, formatDateTime } from '../../app/format.ts';

export interface DesignRowData {
  readonly design: DesignSummary;
  /** Undefined while it is being read, null when it could not be. */
  readonly modelState: ModelState | null | undefined;
  readonly partCount: number | null;
  readonly toSettle: number | null;
  /** When the model was last imported; null when never (or not recorded), undefined while reading. */
  readonly importedAt: string | null | undefined;
}

function NextStep({ row }: { row: DesignRowData }) {
  const { code } = row.design;
  if (row.toSettle !== null && row.toSettle > 0) {
    return <Link label={`${row.toSettle} to settle`} href={reconcilePath(code)} size="body" />;
  }
  switch (row.modelState) {
    case undefined:
    case null:
      return null;
    case 'none':
      return <Link label="Attach a model" href={designPath(code)} size="body" />;
    case 'not-imported':
      return <Link label="Import the model" href={designPath(code)} size="body" />;
    case 'changed-since-import':
      return <Link label="Import it again" href={designPath(code)} size="body" />;
    case 'imported':
      return (
        <Text style="body" muted>
          Nothing to settle
        </Text>
      );
  }
}

/** The table of designs. Takes data; fetches nothing. */
export function DesignsTable({ rows }: { rows: readonly DesignRowData[] }) {
  return (
    <TableWrap>
      <Table>
        <TableHead>
          <tr>
            <Cell header="col" widthPercent={10}>
              Code
            </Cell>
            <Cell header="col" widthPercent={32}>
              Design
            </Cell>
            <Cell header="col" widthPercent={19}>
              Model
            </Cell>
            <Cell header="col" widthPercent={19}>
              Last import
            </Cell>
            <Cell header="col" widthPercent={7}>
              Parts
            </Cell>
            <Cell header="col" widthPercent={13}>
              Next
            </Cell>
          </tr>
        </TableHead>
        <tbody>
          {rows.map((row) => (
            <TableRow key={row.design.code}>
              <Cell kind="code">{row.design.code}</Cell>
              <Cell header="row">
                <CellStack>
                  <Link label={row.design.name} href={designPath(row.design.code)} size="body" />
                  {row.design.intendedUse === null ? null : (
                    <Text style="caption" muted>
                      {row.design.intendedUse}
                    </Text>
                  )}
                </CellStack>
              </Cell>
              <Cell>
                {row.modelState === undefined ? (
                  <Text style="caption" muted>
                    Reading
                  </Text>
                ) : row.modelState === null ? (
                  <Text style="caption" muted>
                    Could not be read
                  </Text>
                ) : (
                  <Badge {...modelStateBadge(row.modelState)} />
                )}
              </Cell>
              <Cell>
                {row.importedAt === undefined ? null : row.importedAt === null ? (
                  <Text style="body" muted>
                    Never
                  </Text>
                ) : (
                  formatDateTime(row.importedAt)
                )}
              </Cell>
              <Cell kind="dimension">{row.partCount === null ? 'None' : row.partCount}</Cell>
              <Cell>
                <NextStep row={row} />
              </Cell>
            </TableRow>
          ))}
        </tbody>
      </Table>
    </TableWrap>
  );
}

const createDesign = () => {
  navigate(newDesignPath);
};

export function DesignsPage() {
  const list = useDesigns();
  const select = useSelection((state) => state.select);
  // The selection belongs to one design: leaving its pages for the list ends it.
  useEffect(() => {
    select(null);
  }, [select]);
  const designs = list.data?.ok === true ? list.data.value.designs : [];
  const details = useDesignDetails(designs.map((d) => d.code));
  const states = details.map((query) =>
    query.data === undefined ? undefined : query.data.ok ? query.data.value.model.state : null,
  );
  const reconciliations = useReconciliations(
    designs.map((d, i) => ({
      code: d.code,
      enabled: states[i] === 'imported' || states[i] === 'changed-since-import',
    })),
  );
  const rows: DesignRowData[] = designs.map((design, i) => {
    const reconciliation = reconciliations[i]?.data;
    const value = reconciliation?.ok === true ? reconciliation.value.reconciliation : undefined;
    const detail = details[i]?.data;
    return {
      design,
      modelState: states[i],
      partCount: value === undefined ? null : planPartCount(value),
      toSettle: value === undefined ? null : settleSummary(value).toSettle,
      importedAt:
        detail === undefined ? undefined : detail.ok ? (detail.value.draft?.importedAt ?? null) : null,
    };
  });

  const body = () => {
    if (list.data === undefined)
      return (
        <p className="cr-t-body cr-muted" role="status">
          Reading the designs of this library.
        </p>
      );
    if (!list.data.ok) return <ReadFailure what="the list of designs" failure={list.data} />;
    if (rows.length === 0) {
      return (
        <EmptyState
          icon="design"
          title="No designs yet"
          body="A design is one fitting: its FreeCAD model, the record of each part and its cut list. Create the first one, and attach its model."
          action={{ label: 'Create design', icon: 'add', onClick: createDesign }}
          level="h2"
        />
      );
    }
    return (
      <>
        <DesignsTable rows={rows} />
        <Text style="caption" muted as="p">
          A design&apos;s code and its folder in the library are permanent.
        </Text>
      </>
    );
  };

  return (
    <>
      <Shell appBar={{ homeHref: designsPath, crumbs: [], current: 'Designs' }} />
      <main className="app-page app-page-narrow">
        <div className="app-page-head">
          <div className="cr-val">
            <Text style="display" as="h1">
              Designs
            </Text>
            {list.data?.ok === true && rows.length > 0 ? (
              <Text style="body" muted as="p">
                {`${count(rows.length, 'design', 'designs')} in this library. Each has one draft revision.`}
              </Text>
            ) : null}
          </div>
          {rows.length > 0 ? (
            <Button variant="primary" label="Create design" icon="add" onClick={createDesign} />
          ) : null}
        </div>
        {body()}
      </main>
    </>
  );
}
