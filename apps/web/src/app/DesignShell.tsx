// The frame round every screen of a design (design system, "Screens"; roadmap V1 section 5): the
// app bar with its breadcrumb, the design bar with the design, its revision and the model's
// state with "Import again", and the three destinations, Reconcile counting what is left to
// settle. It reads the design and its reconciliation, runs the import and holds the design
// details dialog (D21); the screen inside it gets the design's detail.
import type { DesignDetail } from '@crafter/schema/api';
import { Notice, Shell, type DesignBarProps } from '@crafter/ui';
import { useState, type ReactNode } from 'react';
import { useDesign, useImportModel, useReconciliation, useUpdateDesignDetails } from '../api/designs.ts';
import { cutListPath, designPath, designsPath, reconcilePath, type Destination } from '../pages.ts';
import { DesignDetailsDialog } from './DesignDetailsDialog.tsx';
import { modelFilePath } from './format.ts';
import { modelStateBadge, revisionBadge, revisionLabel } from './labels.ts';
import { navigate, useAppLocation } from './navigation.ts';
import { importFailureNotice, isImportStop, ReadFailure } from './notices.tsx';
import { settleSummary } from './settle.ts';

export interface DesignShellProps {
  readonly code: string;
  readonly current: Destination;
  readonly children: (design: DesignView) => ReactNode;
}

/** What a screen inside the shell gets: the design, and the shell's import. */
export interface DesignView {
  readonly detail: DesignDetail;
  readonly importModel: () => void;
  readonly importing: boolean;
}

const appBarFor = (current: string) => ({
  homeHref: designsPath,
  crumbs: [{ label: 'Designs', href: designsPath }],
  current,
});

function modelTime(detail: DesignDetail): string | undefined {
  switch (detail.model.state) {
    case 'changed-since-import':
      return 'Saved in FreeCAD since the last import';
    case 'none':
    case 'not-imported':
    case 'imported':
      return undefined;
  }
}

export function DesignShell({ code, current, children }: DesignShellProps) {
  const design = useDesign(code);
  const detail = design.data?.ok === true ? design.data.value : undefined;
  const state = detail?.model.state;
  const hasImport = state === 'imported' || state === 'changed-since-import';
  const reconciliation = useReconciliation(code, hasImport);
  const importer = useImportModel();
  const details = useUpdateDesignDetails();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { flash } = useAppLocation();

  if (design.data === undefined) {
    return (
      <>
        <Shell appBar={appBarFor(code)} />
        <main className="app-page">
          <p className="cr-t-body cr-muted" role="status">
            Reading {code} from the library.
          </p>
        </main>
      </>
    );
  }
  if (!design.data.ok || detail === undefined) {
    return (
      <>
        <Shell appBar={appBarFor(code)} />
        <main className="app-page">
          <ReadFailure
            what={`the design ${code}`}
            failure={design.data.ok ? { reason: 'unexpected-response', message: '' } : design.data}
            action={{
              variant: 'secondary',
              label: 'Open the list of designs',
              onClick: () => {
                navigate(designsPath);
              },
            }}
          />
        </main>
      </>
    );
  }

  const summary =
    reconciliation.data?.ok === true ? settleSummary(reconciliation.data.value.reconciliation) : undefined;
  const importing = importer.isPending;
  const importModel = () => {
    importer.mutate({ designCode: code });
  };
  const failure = importer.data?.ok === false ? importer.data.failure : undefined;
  const failureNotice = failure === undefined ? undefined : importFailureNotice(failure);

  const designBar: DesignBarProps = {
    name: detail.design.name,
    code: detail.design.code,
    revision: detail.draft === null ? 'no draft' : revisionLabel(detail.draft.number),
    revisionBadge:
      detail.draft === null ? { status: 'neutral', label: 'No draft' } : revisionBadge(detail.draft.status),
    model: {
      badge: modelStateBadge(detail.model.state),
      ...(modelTime(detail) === undefined ? {} : { time: modelTime(detail) }),
      ...(hasImport
        ? {
            action: {
              label: importing ? 'Importing…' : 'Import again',
              disabled: importing,
              onClick: importModel,
            },
          }
        : {}),
    },
    details: {
      label: 'Edit design details…',
      onClick: () => {
        details.reset();
        setDetailsOpen(true);
      },
    },
  };

  const toSettle = summary?.toSettle ?? 0;
  const tabs = [
    { label: 'Model', href: designPath(code), current: current === 'model' },
    {
      label: 'Reconcile',
      href: reconcilePath(code),
      current: current === 'reconcile',
      ...(toSettle > 0 ? { count: toSettle, countLabel: `${toSettle} to settle` } : {}),
    },
    { label: 'Cut list', href: cutListPath(code), current: current === 'cut-list' },
  ];

  return (
    <>
      <Shell
        appBar={appBarFor(`${detail.design.code} ${detail.design.name}`)}
        designBar={designBar}
        destinations={{ label: detail.design.name, tabs }}
      />
      <main className="app-page">
        {flash === null ? null : flash.tone === 'good' ? (
          <Notice tone="good" icon="check" title={flash.title}>
            {flash.message}
          </Notice>
        ) : (
          <Notice tone="danger" badge={flash.badge ?? 'Failed'} title={flash.title}>
            {flash.message}
          </Notice>
        )}
        {importing ? (
          <Notice tone="quiet" title={`FreeCAD is importing ${code}`} role="status">
            It reads the parts and their sizes from the model file and changes nothing in it. This takes a few
            seconds.
          </Notice>
        ) : null}
        {failure === undefined || failureNotice === undefined ? null : (
          <Notice
            tone="danger"
            badge={failureNotice.badge}
            title={failureNotice.title}
            {...(isImportStop(failure)
              ? {
                  actions: [
                    {
                      variant: 'secondary',
                      label: 'Open reconcile',
                      onClick: () => {
                        navigate(reconcilePath(code));
                      },
                    },
                  ] as const,
                }
              : {})}
          >
            {failureNotice.message}
          </Notice>
        )}
        {children({ detail, importModel, importing })}
      </main>
      {detailsOpen ? (
        <DesignDetailsDialog
          code={code}
          values={{
            intendedUse: detail.design.intendedUse,
            roomConditions: detail.design.roomConditions,
            targetMoistureContentPct: detail.design.targetMoistureContentPct,
          }}
          folderPath={detail.design.folderPath}
          modelPath={detail.model.state === 'none' ? null : modelFilePath(detail.design.folderPath)}
          saving={details.isPending}
          error={details.data?.ok === false ? details.data.failure.message : null}
          onSave={(values) => {
            details.mutate(
              { designCode: code, ...values },
              {
                onSuccess: (result) => {
                  if (result.ok) setDetailsOpen(false);
                },
              },
            );
          }}
          onClose={() => {
            setDetailsOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
