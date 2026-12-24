// The notices above the model view (artboards C, H3, H4): what the last import left to settle,
// with its counts and the way to the reconcile screen; and that the drawing is older than the file.
import { Badge, Notice, Text } from '@crafter/ui';
import { count, joinList } from '../../app/format.ts';
import { notLinkedBadge, partStateBadge, toAdoptBadge } from '../../app/labels.ts';
import type { SettleSummary } from '../../app/settle.ts';

export interface SettleNoticeProps {
  readonly summary: SettleSummary;
  /** "P-027 Cable gripper 3", for each part missing from the model. */
  readonly missingNames: readonly string[];
  readonly onOpenReconcile: () => void;
}

function sentence({ summary, missingNames }: Omit<SettleNoticeProps, 'onOpenReconcile'>): string {
  const parts: string[] = [];
  if (summary.toAdopt > 0)
    parts.push(
      `${count(summary.toAdopt, 'part carries an ID', 'parts carry IDs')} the plan does not know yet. Adopt ${summary.toAdopt === 1 ? 'it' : 'them'} on the reconcile screen to list ${summary.toAdopt === 1 ? 'it' : 'them'} here.`,
    );
  if (summary.missing > 0)
    parts.push(
      missingNames.length > 0 && missingNames.length <= 3
        ? `${joinList(missingNames)} ${missingNames.length === 1 ? 'is' : 'are'} no longer in the model, so not drawn here.`
        : `${count(summary.missing, 'part is', 'parts are')} no longer in the model, so not drawn here.`,
    );
  if (summary.unlinked > 0)
    parts.push(
      `${count(summary.unlinked, 'solid has', 'solids have')} no ID: drawn as a dashed outline, and selectable once given one.`,
    );
  if (summary.changed > 0)
    parts.push(
      `${count(summary.changed, 'part', 'parts')} changed shape or position; nothing about them needs a decision.`,
    );
  else if (summary.unchanged > 0) parts.push('Everything else is unchanged.');
  return parts.join(' ');
}

export function SettleNotice({ summary, missingNames, onOpenReconcile }: SettleNoticeProps) {
  const title =
    summary.toSettle > 0
      ? `The last import left ${count(summary.toSettle, 'thing', 'things')} to settle`
      : `The last import changed ${count(summary.changed, 'part', 'parts')}`;
  return (
    <Notice
      tone="raised"
      title={title}
      role="status"
      actions={[{ variant: 'secondary', label: 'Open reconcile', onClick: onOpenReconcile }]}
    >
      <span className="app-counts">
        {summary.toAdopt > 0 ? (
          <span>
            <Badge {...toAdoptBadge} /> <Text style="dimension">{summary.toAdopt}</Text>
          </span>
        ) : null}
        {summary.missing > 0 ? (
          <span>
            <Badge {...partStateBadge('missing')} /> <Text style="dimension">{summary.missing}</Text>
          </span>
        ) : null}
        {summary.unlinked > 0 ? (
          <span>
            <Badge {...notLinkedBadge} /> <Text style="dimension">{summary.unlinked}</Text>
          </span>
        ) : null}
        {summary.changed > 0 ? (
          <span>
            <Badge {...partStateBadge('shape-changed')} /> <Text style="dimension">{summary.changed}</Text>
          </span>
        ) : null}
      </span>{' '}
      {sentence({ summary, missingNames })}
    </Notice>
  );
}

/** H3: the model file was saved in FreeCAD after the import the drawing comes from. */
export function ChangedSinceImportNotice({
  importing,
  onImport,
}: {
  importing: boolean;
  onImport: () => void;
}) {
  return (
    <Notice
      tone="open"
      icon="revision"
      title="model.FCStd was saved in FreeCAD after the last import"
      actions={[
        {
          variant: 'secondary',
          label: importing ? 'Importing…' : 'Import again',
          disabled: importing,
          onClick: onImport,
        },
      ]}
    >
      The drawing, the parts and their sizes are as of the last import. Your record can still be edited.
      Crafter reads the new file only when you import again.
    </Notice>
  );
}
