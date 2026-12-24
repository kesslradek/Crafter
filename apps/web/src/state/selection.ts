// Which part is selected. Selection lives here and nowhere else (guidelines section 3), so the
// viewer, and later the cut list and the step list, share one selection (FR-55).
import { create } from 'zustand';

export interface SelectionState {
  /** The selected part's CrafterId, or null. */
  readonly selectedId: string | null;
  readonly select: (id: string | null) => void;
}

export const useSelection = create<SelectionState>()((set) => ({
  selectedId: null,
  select: (id) => {
    set({ selectedId: id });
  },
}));
