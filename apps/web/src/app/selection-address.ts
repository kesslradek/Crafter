// The selected part in the address (FR-55). The Zustand store (`state/selection.ts`) is the one
// home of the selection while a page is open; the address, `?part=P-002`, carries it from one
// screen to another, across a reload and through the back and forward buttons. A screen that
// shows the selection (the model view, the cut list) calls `useSelectionInAddress` once.
import { useEffect, useRef } from 'react';
import { partParam } from '../pages.ts';
import { useSelection } from '../state/selection.ts';
import { paramOf, replaceParam, useAppLocation } from './navigation.ts';

/**
 * On arrival, and whenever the address changes, the address names the selection: a link from
 * another screen, or one without the parameter, selects that part or none. After that, every
 * change of the selection is written back into the address in place, adding no history entry.
 */
export function useSelectionInAddress(): void {
  const inAddress = paramOf(useAppLocation(), partParam);
  const selectedId = useSelection((state) => state.selectedId);
  const select = useSelection((state) => state.select);
  const arrived = useRef(false);

  useEffect(() => {
    select(inAddress);
  }, [inAddress, select]);

  useEffect(() => {
    // The first run is the arrival, where the address wins. Later runs read the store itself, not
    // the value this render saw, so an effect run twice never writes back an older selection.
    if (!arrived.current) {
      arrived.current = true;
      return;
    }
    replaceParam(partParam, useSelection.getState().selectedId);
  }, [selectedId]);
}
