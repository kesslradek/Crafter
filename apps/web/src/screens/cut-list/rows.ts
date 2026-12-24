// How a cut-list row is written, on screen and on paper (DT.5, FR-05, D13 to D18, D25). Pure
// functions over the server's cut list, which already holds every rule (`@crafter/domain`).
import type {
  CodesLabel,
  CutList,
  CutListRow,
  FinishedDimensions,
  Grain,
  NotOnCutList,
  PartCompletenessReason,
  RoughSizeState,
} from '@crafter/schema/api';
import { count, formatList, formatMm, formatSizesMm } from '../reconcile/format.ts';

export type CutListGroup = CutList['groups'][number];

/** "P-001", "P-002 to P-006", "P-008, P-010 and P-011". */
export function codesText(label: CodesLabel): string {
  switch (label.kind) {
    case 'single':
      return label.code;
    case 'range':
      return `${label.firstCode} to ${label.lastCode}`;
    case 'list':
      return formatList(label.codes);
  }
}

/** A group's heading: "Oak, European, 45 mm thick", "Aluminium, anodised", "No material yet". */
export function groupTitle(group: CutListGroup): {
  readonly name: string;
  readonly thickness: string | null;
} {
  const { heading } = group;
  switch (heading.kind) {
    case 'wood':
      return {
        name: heading.material.name,
        thickness: heading.thicknessMm === null ? null : `${formatMm(heading.thicknessMm)} mm`,
      };
    case 'material':
      return { name: heading.material.name, thickness: null };
    case 'no-material':
      return { name: 'No material yet', thickness: null };
  }
}

export const pieces = (n: number) => count(n, 'piece');

/** The finished size as figures, or why there is none (`missing` then names the word for the box). */
export type DimensionsView =
  | { readonly kind: 'figure'; readonly text: string; readonly note?: string }
  | {
      readonly kind: 'length';
      readonly text: string;
      readonly source: 'parameter' | 'typed';
      readonly parameter: string | null;
    }
  | {
      readonly kind: 'missing';
      readonly word: string;
      readonly reason: string;
      readonly paperReason: string;
    };

export function dimensionsView(dimensions: FinishedDimensions): DimensionsView {
  switch (dimensions.kind) {
    case 'measured':
      return {
        kind: 'figure',
        text: formatSizesMm([dimensions.thicknessMm, dimensions.widthMm, dimensions.lengthMm]),
      };
    case 'unordered':
      return {
        kind: 'figure',
        text: formatSizesMm(dimensions.sizesMm),
        note: 'Smallest to largest: which one is the length waits for the grain.',
      };
    case 'length-only':
      return {
        kind: 'length',
        text: `${formatMm(dimensions.lengthMm)} mm long`,
        source: dimensions.source,
        parameter: dimensions.parameterName,
      };
    case 'no-length':
      return {
        kind: 'missing',
        word: 'No length',
        reason: `Its box, ${formatSizesMm(dimensions.boxSizesMm)}, is the shape it forms, not a length to cut.`,
        paperReason: 'Its box is not a length',
      };
    case 'no-geometry':
      return {
        kind: 'missing',
        word: 'No size',
        reason: 'It is not in the last import as one solid, so it has no measured size.',
        paperReason: 'Not in the model',
      };
  }
}

/** The rough size, or why there is none: "Not entered" is not missing (D16). */
export function roughText(rough: RoughSizeState): { readonly text: string; readonly isFigure: boolean } {
  switch (rough.state) {
    case 'entered':
      return {
        text: formatSizesMm([rough.size.thicknessMm, rough.size.widthMm, rough.size.lengthMm]),
        isFigure: true,
      };
    case 'not-entered':
      return { text: 'Not entered', isFigure: false };
    case 'not-applicable':
      return { text: 'Not wood', isFigure: false };
    case 'material-unknown':
      return { text: 'Not known', isFigure: false };
  }
}

/** Which way the grain runs, or why it is not shown. */
export type GrainView =
  | { readonly kind: 'mark'; readonly figure: string }
  | { readonly kind: 'words'; readonly text: string }
  | {
      readonly kind: 'missing';
      readonly word: string;
      readonly reason: string;
      readonly paperReason: string;
    };

export function grainView(grain: Grain, dimensions: FinishedDimensions): GrainView {
  switch (grain.state) {
    case 'default':
    case 'chosen':
      return { kind: 'mark', figure: `${formatMm(grain.lengthMm)} mm` };
    case 'along-length':
      return dimensions.kind === 'length-only'
        ? { kind: 'mark', figure: `${formatMm(dimensions.lengthMm)} mm` }
        : { kind: 'words', text: 'Along its length' };
    case 'not-applicable':
      return { kind: 'words', text: grain.why === 'not-wood' ? 'Not wood' : 'Not made' };
    case 'material-unknown':
      return { kind: 'words', text: 'Not known' };
    case 'no-geometry':
      return { kind: 'words', text: 'Not known' };
    case 'to-choose': {
      const sizes = dimensions.kind === 'unordered' ? dimensions.sizesMm : null;
      return {
        kind: 'missing',
        word: 'Not chosen',
        reason:
          sizes === null
            ? 'Its sides are too close to tell.'
            : `${formatMm(sizes[1])} or ${formatMm(sizes[2])} mm`,
        paperReason:
          sizes === null ? 'Sides too close to tell' : `${formatMm(sizes[1])} or ${formatMm(sizes[2])} mm`,
      };
    }
    case 'to-choose-again':
      return {
        kind: 'missing',
        word: 'Choose again',
        reason: 'The model changed: the direction chosen before is none of its directions now.',
        paperReason: 'Grain to choose again',
      };
  }
}

/** What a row lacks, as the summary's Open badge words it. */
export function missingWord(reason: PartCompletenessReason): string {
  switch (reason) {
    case 'kind-not-set':
      return 'No kind';
    case 'no-geometry':
      return 'No size';
    case 'no-material':
      return 'No material';
    case 'grain-not-chosen':
      return 'Grain not chosen';
    case 'grain-to-choose-again':
      return 'Grain to choose again';
    case 'no-length':
      return 'No length';
    case 'length-parameter-missing':
      return 'Length parameter gone';
    case 'rough-size-too-small':
      return 'Rough size too small';
    case 'group-shapes-differ':
      return 'Group shapes differ';
  }
}

/** The steps that fix what a row lacks, one per kind of gap, in the order of `missing`: each in its record, in the model view. */
export function fixLabels(missing: readonly PartCompletenessReason[]): string[] {
  return [...new Set(missing.map(fixLabel))];
}

/** The one step that fixes what a row lacks: its record, in the model view. */
export function fixLabel(reason: PartCompletenessReason): string {
  switch (reason) {
    case 'kind-not-set':
      return 'Choose its kind';
    case 'no-geometry':
      return 'See it in the model';
    case 'no-material':
      return 'Choose its material';
    case 'grain-not-chosen':
    case 'grain-to-choose-again':
      return 'Choose its grain';
    case 'no-length':
    case 'length-parameter-missing':
      return 'Take its length from a parameter';
    case 'rough-size-too-small':
      return 'Correct its rough size';
    case 'group-shapes-differ':
      return 'Check its group';
  }
}

/** "Same blank as P-002 to P-006, other shape." (D25). */
export function sameSizeOtherShape(row: CutListRow): string | null {
  if (row.sameSizeOtherShapeAs.length === 0) return null;
  return `Same blank as ${formatList(row.sameSizeOtherShapeAs.map((s) => codesText(s.codesLabel)))}, other shape.`;
}

/** Why a part is not on the cut list (D13). */
export function whyNotCut(part: NotOnCutList): string {
  return part.kind === 'bought'
    ? 'Bought: used as it comes, not cut to a size.'
    : 'Natural: chosen against its limits, not cut to a size.';
}

/** The closing sentence that makes the totals add up: "… The 24 parts on the list and these 4 make the 28 in the model." */
export function notOnListSentence(list: CutList, where: 'list' | `${number} sheets` | '1 sheet'): string {
  const { counts } = list;
  const parts = list.notOnList.map(
    (p) =>
      `${codesText(p.codesLabel)} ${p.name}${p.quantity > 1 ? ` (${p.quantity} pieces)` : ''}, ${p.kind === 'bought' ? 'bought' : 'natural'}`,
  );
  const on = where === 'list' ? 'on the list' : `on ${where === '1 sheet' ? 'this sheet' : `these ${where}`}`;
  if (list.notOnList.length === 0)
    return `Every part of the model is on this cut list: ${count(counts.onListPartCount, 'part')}.`;
  return `Not on this cut list: ${parts.join('; ')}. The ${count(counts.onListPartCount, 'part')} ${on} and ${counts.notOnListPartCount === 1 ? 'this one' : `these ${counts.notOnListPartCount}`} make the ${counts.partCount} in the model.`;
}
