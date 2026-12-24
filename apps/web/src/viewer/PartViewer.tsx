// The 3D viewer, smoke-test version (roadmap P0.8): parts in `part` with `part-edge` edges on a
// `surface` ground, the selected part in `part-selected`. No lights, shading, shadows or
// reflections: it is a drawing, not a render (design system, "The 3D viewer"). No dimming,
// section or exploded view yet (Phase 1).
//
// Takes data and callbacks; fetches nothing. Picking goes through three-mesh-bvh: each part mesh
// raycasts with `acceleratedRaycast` against the BVH its geometry carries.
import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef } from 'react';
import { LineBasicMaterial, MeshBasicMaterial, PerspectiveCamera, Sphere, Vector3, type Box3 } from 'three';
import { acceleratedRaycast } from 'three-mesh-bvh';
import type { ViewerColours } from './colours.ts';
import type { ViewerModel } from './model.ts';
import { ViewerProbe } from './probe.tsx';

/** A pointer that moved further than this between press and release was orbiting, not clicking. */
const clickToleranceMoves = 4;
const fieldOfViewDeg = 35;
/** The model is first seen from the front right and a little above, so the ring reads as a hexagon. */
const viewDirection = new Vector3(1, 0.75, 1.4).normalize();
/** Room around the model when it is framed. */
const framingMargin = 1.15;

const noRaycast = () => undefined;

export interface PartViewerProps {
  readonly model: ViewerModel;
  readonly colours: ViewerColours;
  readonly selectedId: string | null;
  /** A part was clicked (its CrafterId), or empty space was (null). */
  readonly onSelect: (id: string | null) => void;
  /** Accessible name of the drawing. */
  readonly label: string;
}

export function PartViewer({ model, colours, selectedId, onSelect, label }: PartViewerProps) {
  const materials = useMemo(
    () => ({
      // Polygon offset pushes faces back a little so the edge lines on them are not hidden.
      part: new MeshBasicMaterial({
        color: colours.part,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
      selected: new MeshBasicMaterial({
        color: colours.partSelected,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
      edge: new LineBasicMaterial({ color: colours.partEdge }),
    }),
    [colours],
  );
  useEffect(
    () => () => {
      materials.part.dispose();
      materials.selected.dispose();
      materials.edge.dispose();
    },
    [materials],
  );

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickToleranceMoves) return;
    event.stopPropagation();
    onSelect(event.object.name);
  };

  return (
    <div className="viewer-canvas" role="img" aria-label={label}>
      <Canvas
        flat
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: fieldOfViewDeg }}
        onCreated={({ raycaster }) => {
          raycaster.firstHitOnly = true;
        }}
        onPointerMissed={(event) => {
          if (event.type === 'click') onSelect(null);
        }}
      >
        <color attach="background" args={[colours.surface]} />
        <group onClick={onClick}>
          {model.parts.map((part) => (
            <mesh
              key={part.id}
              name={part.id}
              geometry={part.geometry}
              material={part.id === selectedId ? materials.selected : materials.part}
              raycast={acceleratedRaycast}
              userData={{ crafterPart: true }}
            >
              <lineSegments geometry={part.edges} material={materials.edge} raycast={noRaycast} />
            </mesh>
          ))}
        </group>
        <FramedControls box={model.box} />
        <ViewerProbe />
      </Canvas>
    </div>
  );
}

type OrbitControlsRef = ComponentRef<typeof OrbitControls>;

/** Orbit controls, with the camera framing the whole model once when it is first drawn. */
function FramedControls({ box }: { box: Box3 }) {
  const controls = useRef<OrbitControlsRef>(null);
  const get = useThree((state) => state.get);

  useLayoutEffect(() => {
    const { camera, invalidate } = get();
    const target = controls.current;
    if (!(camera instanceof PerspectiveCamera) || target === null || box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new Sphere());
    // Fit the sphere in the narrower of the two fields of view, so a phone in portrait sees it all.
    const halfVertical = (camera.fov * Math.PI) / 360;
    const halfHorizontal = Math.atan(Math.tan(halfVertical) * camera.aspect);
    const distance = (sphere.radius * framingMargin) / Math.sin(Math.min(halfVertical, halfHorizontal));
    camera.position.copy(viewDirection).multiplyScalar(distance).add(sphere.center);
    camera.near = distance / 100;
    camera.far = distance * 10;
    camera.updateProjectionMatrix();
    target.target.copy(sphere.center);
    target.update();
    invalidate();
  }, [box, get]);

  return <OrbitControls ref={controls} makeDefault enableDamping={false} />;
}
