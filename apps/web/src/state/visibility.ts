// Which parts the model view draws (FR-38, the show and hide part of it; FR-43). Hiding is a way of
// looking, not a fact about the plan: it lives in the Zustand store beside the selection
// (guidelines section 3), is never stored or sent to the server, and changes nothing but the
// model view's drawing. These are the rules, as pure functions over plain data.

/** The layer that is always shown (FR-43; design system, "Layers": never offer to hide it). */
export const alwaysShownLayer = 'safety';

/** What these rules need of a part: its code, its layer, and whether the drawing has it. */
export interface VisibilityPart {
  readonly code: string;
  readonly layerCode: string;
  /** Whether the last import's drawing has a solid for it; a part missing from the model has none. */
  readonly hasMesh: boolean;
}

/** Whether a part may be hidden at all: never on the safety layer. */
export const canHide = (part: Pick<VisibilityPart, 'layerCode'>): boolean =>
  part.layerCode !== alwaysShownLayer;

/**
 * Whether a part has a show or hide control: it may be hidden, and the drawing has it. A part
 * missing from the model is not drawn whatever is chosen, so there is nothing to hide.
 */
export const hasVisibilityControl = (part: VisibilityPart): boolean => canHide(part) && part.hasMesh;

/**
 * The codes that may stay in the hidden set after the plan's parts are read again: those drawn and
 * hideable. So after an import a part no longer drawn leaves the set; and a part moved onto the
 * safety layer leaves it too, so it is shown, and stays shown if it is later moved off again. A
 * part moved to any other layer keeps the state it had: hidden is per part, not per layer, and a
 * layer's state is worked out from its parts (`layerVisibility`), so a shown part moved into a
 * layer whose parts are all hidden makes that layer mixed.
 */
export const hideableCodes = (parts: readonly VisibilityPart[]): string[] =>
  parts.filter(hasVisibilityControl).map((part) => part.code);

/**
 * The parts of `parts` that are hidden now: in the hidden set and still hideable. A code in the
 * set that is no longer a drawn part of the plan (gone after an import, or on the safety layer)
 * counts for nothing.
 */
export function hiddenParts<P extends VisibilityPart>(parts: readonly P[], hidden: ReadonlySet<string>): P[] {
  return parts.filter((part) => hasVisibilityControl(part) && hidden.has(part.code));
}

/**
 * A layer's state in the list:
 * - `always-shown`: the safety layer; no control.
 * - `not-drawn`: none of its parts is in the drawing (all missing from the model); no control.
 * - `shown`, `mixed`, `hidden`: none, some or all of its drawn parts hidden. The control of a
 *   mixed layer shows them all, so one press always ends in a whole layer, and a layer is hidden
 *   only by a press on a layer that is wholly shown.
 */
export type LayerVisibility =
  | { readonly kind: 'always-shown' }
  | { readonly kind: 'not-drawn' }
  | {
      readonly kind: 'shown' | 'mixed' | 'hidden';
      /** Its parts that have a control: drawn, so they can be hidden. */
      readonly drawn: number;
      readonly hidden: number;
    };

export function layerVisibility(
  layerCode: string,
  parts: readonly VisibilityPart[],
  hidden: ReadonlySet<string>,
): LayerVisibility {
  if (!canHide({ layerCode })) return { kind: 'always-shown' };
  const drawn = parts.filter((part) => part.layerCode === layerCode && hasVisibilityControl(part));
  if (drawn.length === 0) return { kind: 'not-drawn' };
  const hiddenCount = drawn.filter((part) => hidden.has(part.code)).length;
  const kind = hiddenCount === 0 ? 'shown' : hiddenCount === drawn.length ? 'hidden' : 'mixed';
  return { kind, drawn: drawn.length, hidden: hiddenCount };
}

/** What the layer's one control does: hide every drawn part of it, or show them all. */
export function layerAction(state: LayerVisibility): 'hide' | 'show' | null {
  switch (state.kind) {
    case 'always-shown':
    case 'not-drawn':
      return null;
    case 'shown':
      return 'hide';
    case 'mixed':
    case 'hidden':
      return 'show';
  }
}

/** What is hidden, for the viewer's line: how many, of how many drawn, from which layers in order. */
export interface HiddenSummary {
  readonly hidden: number;
  /** Every part the drawing has, the safety layer's included. */
  readonly drawn: number;
  /** The layers the hidden parts are on, in the order given. */
  readonly layerCodes: readonly string[];
}

/** Null when nothing is hidden. `layerOrder` is the list's order of layers. */
export function hiddenSummary(
  parts: readonly VisibilityPart[],
  hidden: ReadonlySet<string>,
  layerOrder: readonly string[],
): HiddenSummary | null {
  const gone = hiddenParts(parts, hidden);
  if (gone.length === 0) return null;
  const onLayers = new Set(gone.map((part) => part.layerCode));
  const ordered = [...layerOrder, ...[...onLayers].filter((code) => !layerOrder.includes(code))];
  return {
    hidden: gone.length,
    drawn: parts.filter((part) => part.hasMesh).length,
    layerCodes: ordered.filter((code) => onLayers.has(code)),
  };
}
