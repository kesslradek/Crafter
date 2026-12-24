// The viewer smoke test (roadmap P0.8, FR-54, FR-55), at /dev/viewer: the hex pendant imported by
// FreeCAD on the server, drawn with fiber, picked with three-mesh-bvh, the selection held in
// Zustand. Not the product's viewer: no dimming, part panel, section or exploded view.
import './ui-test-page.css';
import './viewer-test-page.css';
import { Button } from '@crafter/ui';
import type { DevPart } from '@crafter/schema/api';
import { useState } from 'react';
import { useDevModel, useDevPartList } from '../api/dev-fixtures.ts';
import { useSelection } from '../state/selection.ts';
import { readPageViewerColours } from '../viewer/colours.ts';
import { formatSizeMm } from '../viewer/format.ts';
import { PartViewer } from '../viewer/PartViewer.tsx';

const fixture = 'hex-pendant';

function Message({ children }: { children: string }) {
  return (
    <p className="viewer-message" role="status">
      {children}
    </p>
  );
}

/** The selected part's ID and finished size. Takes data and a callback; fetches nothing. */
export function SelectionReadout({
  selectedId,
  part,
  onClear,
}: {
  selectedId: string | null;
  part: DevPart | undefined;
  onClear: () => void;
}) {
  if (selectedId === null) {
    return (
      <div className="viewer-readout">
        <p className="viewer-readout-empty" data-testid="selected-none">
          No part selected. Click a part to select it.
        </p>
      </div>
    );
  }
  return (
    <div className="viewer-readout">
      <dl className="viewer-facts">
        <div>
          <dt className="cr-t-overline">Part</dt>
          <dd className="cr-t-code" data-testid="selected-id">
            {selectedId}
          </dd>
        </div>
        <div>
          <dt className="cr-t-overline">Name in the model</dt>
          <dd>{part?.label ?? 'Not in the part list'}</dd>
        </div>
        <div>
          <dt className="cr-t-overline">Finished size</dt>
          <dd className="cr-t-dimension" data-testid="selected-size">
            {part?.finishedSizeMm == null ? 'No solid, so no size' : formatSizeMm(part.finishedSizeMm)}
          </dd>
        </div>
      </dl>
      <Button variant="secondary" label="Clear selection" onClick={onClear} />
    </div>
  );
}

export function ViewerTestPage() {
  const parts = useDevPartList(fixture);
  const model = useDevModel(fixture);
  const selectedId = useSelection((state) => state.selectedId);
  const select = useSelection((state) => state.select);
  // Read once: the tokens do not change while the page is open.
  const [colours] = useState(() => readPageViewerColours(document.documentElement));

  const body = () => {
    if (!colours.ok) return <Message>{colours.message}</Message>;
    if (parts.data === undefined || model.data === undefined) {
      return <Message>FreeCAD is importing the hex pendant on the server.</Message>;
    }
    if (!parts.data.ok) return <Message>{parts.data.message}</Message>;
    if (!model.data.ok) return <Message>{model.data.message}</Message>;
    const list = parts.data.value.parts;
    return (
      <div className="viewer-layout">
        <PartViewer
          model={model.data.value}
          colours={colours.colours}
          selectedId={selectedId}
          onSelect={select}
          label={`Hex pendant, ${list.length} parts. Click a part to select it.`}
        />
        <SelectionReadout
          selectedId={selectedId}
          part={list.find((p) => p.id === selectedId)}
          onClear={() => {
            select(null);
          }}
        />
      </div>
    );
  };

  return (
    <main className="dev-page viewer-page">
      <h1 className="dev-title cr-t-title">Viewer test page</h1>
      <p className="dev-intro">
        The hex pendant, imported by FreeCAD on the server and drawn from parts.glb. Drag to turn it, scroll
        to zoom, click a part to select it, click empty space to clear.
      </p>
      {body()}
    </main>
  );
}
