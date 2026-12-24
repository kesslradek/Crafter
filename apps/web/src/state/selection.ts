// Which part is selected, and which parts are hidden. Selection and layer visibility live here and
// nowhere else (guidelines section 3), so the viewer, the part list, and later the cut list and the
// step list, share one selection (FR-55). With it: the parts shown as the same shape as the
// selection (FR-57, artboard G1), which belong to that selection and end with it; and the parts
// hidden from the model view's drawing (FR-38, FR-43), kept per design for as long as the page is
// open. Hidden parts are a way of looking: never stored, never sent to the server.
//
// Two rules join them: selecting a hidden part shows it again, and hiding the selected part ends
// the selection. So the selected part is never hidden.
import { create } from 'zustand';
import { canHide } from './visibility.ts';

/** A part to hide: its code, and its layer, which decides whether it may be hidden. */
export interface HideTarget {
  readonly code: string;
  readonly layerCode: string;
}

export interface SelectionState {
  /** The design the selection and the hidden parts in use belong to; null before any design page. */
  readonly designCode: string | null;
  /** The selected part's CrafterId, or null. */
  readonly selectedId: string | null;
  /** Other parts drawn as the same shape as the selection, while its group is shown. */
  readonly matchIds: readonly string[];
  /** The parts hidden from the model view's drawing, by design code. */
  readonly hiddenByDesign: Readonly<Record<string, readonly string[]>>;
  /** A page of this design is open: the selection and what `select` shows again belong to it. */
  readonly enterDesign: (designCode: string) => void;
  /** Selects a part, or clears the selection; either ends the shown group. A hidden part is shown. */
  readonly select: (id: string | null) => void;
  /** Shows these parts as matching the selection, or stops (an empty list). */
  readonly showMatches: (ids: readonly string[]) => void;
  /** Hides these parts of a design; a part on the safety layer is refused. Ends the selection if it is one. */
  readonly hide: (designCode: string, parts: readonly HideTarget[]) => void;
  /** Shows these parts of a design again. */
  readonly show: (designCode: string, codes: readonly string[]) => void;
  /** Shows every part of a design. */
  readonly showAll: (designCode: string) => void;
  /** After an import: forgets every hidden code of a design that is not among these drawn parts. */
  readonly keepHidden: (designCode: string, drawnCodes: readonly string[]) => void;
}

const without = (codes: readonly string[], gone: ReadonlySet<string>): readonly string[] =>
  codes.filter((code) => !gone.has(code));

/** Sets one design's hidden list, leaving the state as it is when nothing changes. */
function withHidden(
  state: SelectionState,
  designCode: string,
  next: readonly string[],
): Pick<SelectionState, 'hiddenByDesign'> | SelectionState {
  const before = state.hiddenByDesign[designCode] ?? [];
  if (before.length === next.length && before.every((code, i) => code === next[i])) return state;
  const others = Object.entries(state.hiddenByDesign).filter(([code]) => code !== designCode);
  return { hiddenByDesign: Object.fromEntries(next.length === 0 ? others : [...others, [designCode, next]]) };
}

export const useSelection = create<SelectionState>()((set) => ({
  designCode: null,
  selectedId: null,
  matchIds: [],
  hiddenByDesign: {},
  enterDesign: (designCode) => {
    set((state) => (state.designCode === designCode ? state : { designCode }));
  },
  select: (id) => {
    set((state) => {
      const design = state.designCode;
      const hidden = design === null ? [] : (state.hiddenByDesign[design] ?? []);
      // You cannot inspect what you cannot see: the part is shown again as it is selected.
      const shown =
        design !== null && id !== null && hidden.includes(id)
          ? withHidden(state, design, without(hidden, new Set([id])))
          : null;
      if (state.selectedId === id) return shown ?? state;
      return { ...shown, selectedId: id, matchIds: [] };
    });
  },
  showMatches: (ids) => {
    set((state) => ({ matchIds: ids.filter((id) => id !== state.selectedId) }));
  },
  hide: (designCode, parts) => {
    set((state) => {
      const before = state.hiddenByDesign[designCode] ?? [];
      const adding = parts.filter((part) => canHide(part) && !before.includes(part.code)).map((p) => p.code);
      if (adding.length === 0) return state;
      const next = withHidden(state, designCode, [...before, ...new Set(adding)]);
      const endsSelection =
        state.designCode === designCode && state.selectedId !== null && adding.includes(state.selectedId);
      return endsSelection ? { ...next, selectedId: null, matchIds: [] } : next;
    });
  },
  show: (designCode, codes) => {
    set((state) =>
      withHidden(state, designCode, without(state.hiddenByDesign[designCode] ?? [], new Set(codes))),
    );
  },
  showAll: (designCode) => {
    set((state) => withHidden(state, designCode, []));
  },
  keepHidden: (designCode, drawnCodes) => {
    const drawn = new Set(drawnCodes);
    set((state) =>
      withHidden(
        state,
        designCode,
        (state.hiddenByDesign[designCode] ?? []).filter((code) => drawn.has(code)),
      ),
    );
  },
}));
