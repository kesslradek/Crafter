// What the last import left to settle, as the shell's Reconcile count and the model view's
// notice give it (design C). Counted from the reconciliation read; nothing is stored.
import type { Reconciliation } from '@crafter/schema/api';

export interface SettleSummary {
  /** Things that need a decision on the reconcile screen. */
  readonly toSettle: number;
  readonly missing: number;
  readonly unlinked: number;
  readonly toAdopt: number;
  /** Duplicated IDs of a stopped import. */
  readonly duplicated: number;
  /** Parts whose shape or place changed: shown, but nothing to decide (D6). */
  readonly changed: number;
  readonly unchanged: number;
  readonly isStopped: boolean;
}

export function settleSummary(reconciliation: Reconciliation): SettleSummary {
  switch (reconciliation.status) {
    case 'stopped':
      return {
        toSettle: reconciliation.duplicateIds.length,
        missing: 0,
        unlinked: 0,
        toAdopt: 0,
        duplicated: reconciliation.duplicateIds.length,
        changed: 0,
        unchanged: 0,
        isStopped: true,
      };
    case 'reconciled': {
      const { counts } = reconciliation;
      return {
        toSettle: counts.missing + counts.unlinked + counts.toAdopt,
        missing: counts.missing,
        unlinked: counts.unlinked,
        toAdopt: counts.toAdopt,
        duplicated: 0,
        changed: counts.shapeChanged + counts.moved,
        unchanged: counts.unchanged,
        isStopped: false,
      };
    }
  }
}

/** The parts the plan holds: everything the reconciliation knows but those still to adopt. */
export function planPartCount(reconciliation: Reconciliation): number | null {
  if (reconciliation.status === 'stopped') return null;
  const { counts } = reconciliation;
  return counts.unchanged + counts.shapeChanged + counts.moved + counts.missing;
}
