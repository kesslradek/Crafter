// The words and badges of states, the same everywhere (design system, "Statuses"). Each state
// is a badge with its icon and its word; colour only confirms it.
import type { Layer, BadgeProps } from '@crafter/ui';
import type { ModelState, PartCompletenessReason, PartModelState } from '@crafter/schema/api';
import type { LayerCode } from '@crafter/schema';
import type { PartKind, RevisionStatus } from '@crafter/schema/closed-sets';

export function modelStateBadge(state: ModelState): BadgeProps {
  switch (state) {
    case 'none':
      return { status: 'neutral', label: 'No model' };
    case 'not-imported':
      return { status: 'open', icon: 'status-open', label: 'Not imported' };
    case 'changed-since-import':
      return { status: 'open', icon: 'status-open', label: 'Changed since import' };
    case 'imported':
      return { status: 'good', icon: 'check', label: 'Imported' };
  }
}

export function revisionBadge(status: RevisionStatus): BadgeProps {
  switch (status) {
    case 'draft':
      return { status: 'neutral', icon: 'unlock', label: 'Draft' };
    case 'released':
      return { status: 'good', icon: 'lock', label: 'Released' };
    case 'superseded':
      return { status: 'neutral', label: 'Superseded' };
  }
}

/** "R01". */
export const revisionLabel = (number: number): string => `R${String(number).padStart(2, '0')}`;

export function partStateBadge(state: PartModelState): BadgeProps {
  switch (state) {
    case 'unchanged':
      return { status: 'good', icon: 'check', label: 'Unchanged' };
    case 'shape-changed':
      return { status: 'neutral', icon: 'revision', label: 'Geometry changed' };
    case 'moved':
      return { status: 'neutral', icon: 'revision', label: 'Moved' };
    case 'missing':
      return { status: 'reserved', icon: 'status-reserved', label: 'Geometry missing' };
  }
}

export const notLinkedBadge: BadgeProps = { status: 'open', icon: 'status-open', label: 'Not linked' };
export const toAdoptBadge: BadgeProps = { status: 'open', icon: 'status-open', label: 'To adopt' };
export const importStoppedBadge = 'Import stopped';

export function kindName(kind: PartKind): string {
  switch (kind) {
    case 'made':
      return 'Made';
    case 'bought':
      return 'Bought';
    case 'natural':
      return 'Natural';
  }
}

/** What each kind means, under its radio (D13, D15). */
export function kindDescription(kind: PartKind): string {
  switch (kind) {
    case 'made':
      return 'Cut or shaped in the workshop, whatever the stock. On the cut list';
    case 'bought':
      return 'Used as supplied, such as a driver. Listed once at the end of the cut list';
    case 'natural':
      return 'A found piece, such as a hollow log, held to limits. Listed once at the end';
  }
}

/**
 * The six fixed layers, in their order (`sort_order`), as the design system draws them. Their codes
 * and names are the seeded ones (`packages/schema/src/seed/layers.ts`; `labels.test.ts` fails if
 * they differ); the reads give the code only. A part is on exactly one (FR-37).
 */
export const layerChoices: readonly {
  readonly code: LayerCode;
  readonly layer: Layer;
  readonly name: string;
}[] = [
  { code: 'base', layer: 'base', name: 'Shared base' },
  { code: 'wood', layer: 'wood', name: 'Wood' },
  { code: 'electrical', layer: 'electrical', name: 'Electrical' },
  { code: 'stone', layer: 'stone', name: 'Stone and metal' },
  { code: 'finish', layer: 'finish', name: 'Finish' },
  { code: 'safety', layer: 'safety', name: 'Safety' },
];

/** Where a new part goes when nothing says otherwise: the wood layer (as the server places it). */
export const defaultLayerCode: LayerCode = 'wood';

const layers: ReadonlyMap<string, { layer: Layer; name: string }> = new Map(
  layerChoices.map((choice) => [choice.code, { layer: choice.layer, name: choice.name }]),
);

export const layerOf = (code: string): { layer: Layer; name: string } | undefined => layers.get(code);

/** What a part still needs before it can be cut: the word, and why. */
export function missingReason(reason: PartCompletenessReason): { word: string; why: string } {
  switch (reason) {
    case 'kind-not-set':
      return { word: 'No kind', why: 'Choose whether it is made, bought or natural.' };
    case 'no-geometry':
      return { word: 'No size', why: 'It is not in the last import, so it has no measured size.' };
    case 'no-material':
      return { word: 'No material', why: 'Choose its material.' };
    case 'grain-not-chosen':
      return {
        word: 'Grain not chosen',
        why: 'Its longest side is less than twice the next, so choose which way the grain runs.',
      };
    case 'grain-to-choose-again':
      return {
        word: 'Grain to choose again',
        why: 'The direction chosen before is none of its directions after the last import.',
      };
    case 'no-length':
      return {
        word: 'No length',
        why: 'Its box is not its size: take the length from a parameter of the model, or type it.',
      };
    case 'length-parameter-missing':
      return {
        word: 'Parameter missing',
        why: 'The parameter its length came from is gone from the model, or is not a length.',
      };
    case 'rough-size-too-small':
      return { word: 'Rough size too small', why: 'The rough size is smaller than the finished size now.' };
    case 'group-shapes-differ':
      return {
        word: 'Shapes differ',
        why: 'A part of its identical group no longer has the same shape. Split it out of the group.',
      };
  }
}
