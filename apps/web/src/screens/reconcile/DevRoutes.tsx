// Development routes for the reconcile and cut-list pages, until the real router and shell exist
// (another branch builds them; the main session wires the real routes when the branches meet):
// `/dev/reconcile/:code`, `/dev/cut-list/:code`, `/dev/cut-list/:code/print`. A stand-in shell made
// of the design system's `Shell`, fed only from reads that exist. Scaffolding: delete with the routes.
import type { ModelState } from '@crafter/schema/api';
import type { BadgeProps } from '@crafter/ui';
import { Shell } from '@crafter/ui';
import type { ReactNode } from 'react';
import { useDevDesign, useImportModel, useReconciliation } from '../../api/reconcile.ts';
import { devCutListPrefix, devReconcilePrefix } from './dev-paths.ts';
import { formatDateTime } from './format.ts';
import { CutListPage } from '../cut-list/CutListPage.tsx';
import { CutListPrintPage } from '../cut-list/CutListPrintPage.tsx';
import { ReconcilePage } from './ReconcilePage.tsx';

type DevRoute =
  | { readonly page: 'reconcile'; readonly code: string }
  | { readonly page: 'cut-list'; readonly code: string }
  | { readonly page: 'cut-list-print'; readonly code: string }
  | { readonly page: 'unknown' };

export function devRouteOf(pathname: string): DevRoute {
  const path = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  const parts = path.split('/').filter((part) => part !== '');
  const [, screen, code, rest] = parts;
  if (code === undefined || parts.length > 4) return { page: 'unknown' };
  const decoded = decodeURIComponent(code);
  if (screen === 'reconcile' && rest === undefined) return { page: 'reconcile', code: decoded };
  if (screen === 'cut-list' && rest === undefined) return { page: 'cut-list', code: decoded };
  if (screen === 'cut-list' && rest === 'print') return { page: 'cut-list-print', code: decoded };
  return { page: 'unknown' };
}

const modelBadge = (state: ModelState | undefined): BadgeProps => {
  switch (state) {
    case 'imported':
      return { status: 'good', icon: 'check', label: 'Imported' };
    case 'changed-since-import':
      return { status: 'open', icon: 'status-open', label: 'Changed in FreeCAD' };
    case 'not-imported':
      return { status: 'open', icon: 'status-open', label: 'Not imported' };
    case 'none':
    case undefined:
      return { status: 'neutral', label: 'No model' };
  }
};

function DevShell({
  code,
  current,
  children,
}: {
  code: string;
  current: 'reconcile' | 'cut-list';
  children: ReactNode;
}) {
  const design = useDevDesign(code);
  const reconciliation = useReconciliation(code);
  const importModel = useImportModel(code);
  const detail = design.data?.ok === true ? design.data.value : null;
  const name = detail?.design.name ?? code;
  const revision =
    detail?.draft === null || detail?.draft === undefined
      ? 'R01'
      : `R${String(detail.draft.number).padStart(2, '0')}`;
  const read = reconciliation.data?.ok === true ? reconciliation.data.value : null;
  const importedAt = read?.lastImport.importedAt ?? null;
  const toSettle =
    read === null
      ? undefined
      : read.reconciliation.status === 'stopped'
        ? read.reconciliation.duplicateIds.length
        : read.reconciliation.counts.missing +
          read.reconciliation.counts.toAdopt +
          read.reconciliation.counts.unlinked;
  return (
    <>
      <Shell
        appBar={{ homeHref: '/', crumbs: [{ label: 'Designs', href: '/' }], current: `${code} ${name}` }}
        designBar={{
          name,
          code,
          revision,
          revisionBadge: { status: 'neutral', icon: 'unlock', label: 'Draft' },
          model: {
            badge: modelBadge(detail?.model.state),
            time: importedAt === null ? 'Not imported' : `Imported ${formatDateTime(importedAt)}`,
            action: {
              label: importModel.isPending ? 'Importing…' : 'Import again',
              onClick: () => {
                if (!importModel.isPending) importModel.mutate();
              },
            },
          },
        }}
        destinations={{
          label: name,
          tabs: [
            { label: 'Model', href: `/designs/${encodeURIComponent(code)}` },
            {
              label: 'Reconcile',
              href: `${devReconcilePrefix}${encodeURIComponent(code)}`,
              current: current === 'reconcile',
              ...(toSettle === undefined || toSettle === 0
                ? {}
                : { count: toSettle, countLabel: `${toSettle} to settle` }),
            },
            {
              label: 'Cut list',
              href: `${devCutListPrefix}${encodeURIComponent(code)}`,
              current: current === 'cut-list',
            },
          ],
        }}
      />
      {children}
    </>
  );
}

/** The page for one of the development routes. */
export function DevScreen({ pathname }: { pathname: string }) {
  const route = devRouteOf(pathname);
  switch (route.page) {
    case 'reconcile':
      return (
        <DevShell code={route.code} current="reconcile">
          <ReconcilePage designCode={route.code} />
        </DevShell>
      );
    case 'cut-list':
      return (
        <DevShell code={route.code} current="cut-list">
          <CutListPage designCode={route.code} />
        </DevShell>
      );
    case 'cut-list-print':
      return <CutListPrintPage designCode={route.code} />;
    case 'unknown':
      return <p className="app-placeholder">There is no development page at {pathname}.</p>;
  }
}
