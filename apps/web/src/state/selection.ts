// Which part is selected. Selection lives here and nowhere else (guidelines section 3), so the
// viewer, the part list, and later the cut list and the step list, share one selection (FR-55).
// With it: the parts shown as the same shape as the selection (FR-57, artboard G1), which belong
// to that selection and end with it.
import { create } from 'zustand';

export interface SelectionState {
  /** The selected part's CrafterId, or null. */
  readonly selectedId: string | null;
  /** Other parts drawn as the same shape as the selection, while its group is shown. */
  readonly matchIds: readonly string[];
  /** Selects a part, or clears the selection; either ends the shown group. */
  readonly select: (id: string | null) => void;
  /** Shows these parts as matching the selection, or stops (an empty list). */
  readonly showMatches: (ids: readonly string[]) => void;
}

export const useSelection = create<SelectionState>()((set) => ({
  selectedId: null,
  matchIds: [],
  select: (id) => {
    set((state) => (state.selectedId === id ? state : { selectedId: id, matchIds: [] }));
  },
  showMatches: (ids) => {
    set((state) => ({ matchIds: ids.filter((id) => id !== state.selectedId) }));
  },
}));
