// The words of showing and hiding parts in the model view (FR-38, FR-43): each control says what
// it will do and names what it acts on; the list and the viewer say what is hidden.
import { layerOf } from '../../app/labels.ts';
import type { HiddenSummary, LayerVisibility } from '../../state/visibility.ts';
import { formatList } from '../../app/format.ts';

/** A layer's name inside a sentence: "the electrical layer", "the shared base layer". */
const layerWord = (layerCode: string): string => (layerOf(layerCode)?.name ?? layerCode).toLowerCase();

/** A part's row control: "Hide P-002 Ring segment 2", "Show P-002 Ring segment 2". */
export function partToggleLabel(part: { code: string; label: string | null }, hidden: boolean): string {
  const name = part.label === null ? part.code : `${part.code} ${part.label}`;
  return `${hidden ? 'Show' : 'Hide'} ${name}`;
}

/** A layer head's control, or null when it has none. */
export function layerToggleLabel(layerCode: string, state: LayerVisibility): string | null {
  const layer = layerWord(layerCode);
  switch (state.kind) {
    case 'always-shown':
    case 'not-drawn':
      return null;
    case 'shown':
      return state.drawn === 1
        ? `Hide the part of the ${layer} layer`
        : `Hide the ${state.drawn} parts of the ${layer} layer`;
    case 'mixed':
      return `Show all ${state.drawn} parts of the ${layer} layer`;
    case 'hidden':
      return state.drawn === 1
        ? `Show the part of the ${layer} layer`
        : `Show the ${state.drawn} parts of the ${layer} layer`;
  }
}

/** The line under a layer's name: how many of its parts are hidden, or why it has no control. */
export function layerCaption(state: LayerVisibility): string | null {
  switch (state.kind) {
    case 'always-shown':
      return 'The safety layer is always shown.';
    case 'not-drawn':
    case 'shown':
      return null;
    case 'mixed':
    case 'hidden':
      return `${state.hidden} of ${state.drawn} hidden`;
  }
}

/**
 * The viewer's line while anything is hidden: how many parts, from which layers.
 * "1 part is hidden, from the wood layer." "All 28 parts are hidden, from the wood, electrical and
 * shared base layers."
 */
export function hiddenSentence(summary: HiddenSummary): string {
  const layers = summary.layerCodes.map(layerWord);
  const from = `from the ${formatList(layers)} ${layers.length === 1 ? 'layer' : 'layers'}`;
  if (summary.hidden === summary.drawn && summary.hidden > 1)
    return `All ${summary.hidden} parts are hidden, ${from}.`;
  if (summary.hidden === summary.drawn) return `The one part is hidden, ${from}.`;
  return summary.hidden === 1 ? `1 part is hidden, ${from}.` : `${summary.hidden} parts are hidden, ${from}.`;
}
