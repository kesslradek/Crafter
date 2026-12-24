// The selected part on its own, for the part panel's preview (FR-56): a second, small canvas that
// turns and zooms by itself, not with the model. The part in `part` with `part-edge` edges.
// Takes data and callbacks; fetches nothing. Not in the tab order, as the main canvas.
import { Canvas } from '@react-three/fiber';
import type { ViewerColours } from '@crafter/ui';
import { useEffect, useMemo } from 'react';
import { Box3, LineBasicMaterial, MeshBasicMaterial } from 'three';
import type { ViewerPart } from './model.ts';
import { CameraRig, fieldOfViewDeg, type ViewRequest } from './ModelViewer.tsx';

export interface PartPreviewCanvasProps {
  readonly part: ViewerPart;
  readonly colours: ViewerColours;
  readonly label: string;
  /** What the preview's own Reset and Fit buttons ask for. */
  readonly view: ViewRequest;
}

export function PartPreviewCanvas({ part, colours, label, view }: PartPreviewCanvasProps) {
  const materials = useMemo(
    () => ({
      face: new MeshBasicMaterial({
        color: colours.face.rest,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
      edge: new LineBasicMaterial({ color: colours.edge.rest }),
    }),
    [colours],
  );
  useEffect(
    () => () => {
      materials.face.dispose();
      materials.edge.dispose();
    },
    [materials],
  );
  return (
    <div className="app-preview-canvas" role="img" aria-label={label}>
      <Canvas flat frameloop="demand" dpr={[1, 2]} camera={{ fov: fieldOfViewDeg }}>
        <mesh geometry={part.geometry} material={materials.face}>
          <lineSegments geometry={part.edges} material={materials.edge} />
        </mesh>
        <CameraRig view={view} modelBox={part.geometry.boundingBox ?? new Box3()} />
      </Canvas>
    </div>
  );
}
