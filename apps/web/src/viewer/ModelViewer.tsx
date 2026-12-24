// The 3D viewer of the model view (roadmap V1.8, FR-54, FR-55; design system, "The 3D viewer").
// A drawing, not a render: flat fills, no lights, shading, shadows or reflections; every paint is
// a token read at run time.
//
// - Nothing selected: every part in `part` with `part-edge` edges.
// - A part selected: it in `part-selected` with `part-edge` edges; every other part in `part-dim`
//   with `part-edge-dim` edges; while its group is shown, the parts of the same shape in
//   `part-match` with `part-edge` edges.
// - A selected part hidden inside others (D23): its edges drawn through what hides it, in
//   `part-selected` at `viewer-line-selected`. The lines are drawn after the other parts and
//   before the selection, and only where they lie behind something, so a visible part is not
//   drawn over.
// - A solid with no ID (D24): a dashed `accent-text` outline of its edges, never filled, never
//   selectable.
// - A hidden part (FR-38): not drawn at all, so it cannot be picked; everything above applies to
//   the parts that are drawn. Solids with no ID are never hidden.
//
// Takes data and callbacks; fetches nothing. Picking goes through three-mesh-bvh. The canvas is
// not in the tab order: the part list beside it is the keyboard path to everything a click does.
import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import type { ViewerColours } from '@crafter/ui';
import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef } from 'react';
import {
  Box3,
  GreaterDepth,
  LineBasicMaterial,
  MeshBasicMaterial,
  PerspectiveCamera,
  Vector3,
  type EdgesGeometry,
} from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { acceleratedRaycast } from 'three-mesh-bvh';
import { framePoints } from './framing.ts';
import type { ViewerModel } from './model.ts';
import { ViewerProbe } from './probe.tsx';

/** A pointer that moved further than this between press and release was orbiting, not clicking. */
const clickToleranceMoves = 4;
export const fieldOfViewDeg = 35;
/** The model is first seen from the front right and a little above, so the ring reads as a hexagon. */
export const defaultViewDirection = new Vector3(1, 0.75, 1.4).normalize();
/** Every vertex of a model's drawing, for framing it. */
export const pointsOf = (model: ViewerModel): ArrayLike<number>[] =>
  [...model.parts, ...model.unlinked].map((item) => item.geometry.getAttribute('position').array);

/** Dashes of an unlinked solid's outline, as a share of the model's size. */
const dashShare = 1 / 120;

const noRaycast = () => undefined;

const noneHidden: ReadonlySet<string> = new Set();

/** Bring the camera back: `fit` frames `points` from where it looks now, `reset` from the first view. */
export interface ViewRequest {
  readonly kind: 'fit' | 'reset';
  /** The vertices to frame, as flat x, y, z triples: the whole model's, or one part's. */
  readonly points: readonly ArrayLike<number>[];
  /** A new number for every press of the button, so pressing it twice frames twice. */
  readonly seq: number;
}

export interface ModelViewerProps {
  readonly model: ViewerModel;
  readonly colours: ViewerColours;
  readonly selectedId: string | null;
  /** Parts of the same shape as the selection, while its group is shown. */
  readonly matchIds: ReadonlySet<string>;
  /** Parts a click may select: those the plan holds. A part still to adopt is drawn, not selected. */
  readonly selectableIds: ReadonlySet<string>;
  /** Parts not drawn, so not pickable (FR-38). */
  readonly hiddenIds?: ReadonlySet<string>;
  /** A part was clicked (its CrafterId), or empty space was (null). */
  readonly onSelect: (id: string | null) => void;
  /** Accessible name of the drawing. */
  readonly label: string;
  readonly view: ViewRequest;
  /** Mount the browser tests' probe (`window.crafterViewerProbe`). */
  readonly probe?: boolean;
}

type Paint = 'rest' | 'selected' | 'dim' | 'match';

function paintOf(id: string, selectedId: string | null, matchIds: ReadonlySet<string>): Paint {
  if (selectedId === null) return 'rest';
  if (id === selectedId) return 'selected';
  return matchIds.has(id) ? 'match' : 'dim';
}

/** Fills, pushed back a little so the edge lines on them are not hidden. */
const fill = (color: string) =>
  new MeshBasicMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

function useMaterials(colours: ViewerColours, dashSize: number) {
  const materials = useMemo(
    () => ({
      face: {
        rest: fill(colours.face.rest),
        selected: fill(colours.face.selected),
        dim: fill(colours.face.dim),
        match: fill(colours.face.match),
      },
      edge: {
        rest: new LineBasicMaterial({ color: colours.edge.rest }),
        dim: new LineBasicMaterial({ color: colours.edge.dim }),
      },
      through: new LineMaterial({
        color: colours.through,
        linewidth: colours.width.selected,
        depthFunc: GreaterDepth,
        depthWrite: false,
      }),
      unlinked: new LineMaterial({
        color: colours.outline,
        linewidth: colours.width.line,
        dashed: true,
        dashSize,
        gapSize: dashSize,
      }),
    }),
    [colours, dashSize],
  );
  useEffect(
    () => () => {
      for (const material of [
        ...Object.values(materials.face),
        ...Object.values(materials.edge),
        materials.through,
        materials.unlinked,
      ])
        material.dispose();
    },
    [materials],
  );
  return materials;
}

/** Wide or dashed lines, which plain WebGL lines cannot draw, for one set of edges. */
function FatEdges({
  edges,
  material,
  renderOrder,
}: {
  edges: EdgesGeometry;
  material: LineMaterial;
  renderOrder: number;
}) {
  const line = useMemo(() => {
    const segments = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(edges), material);
    segments.computeLineDistances();
    segments.renderOrder = renderOrder;
    segments.raycast = noRaycast;
    return segments;
  }, [edges, material, renderOrder]);
  useEffect(
    () => () => {
      line.geometry.dispose();
    },
    [line],
  );
  return <primitive object={line} />;
}

/** Wide lines are sized in pixels of the canvas, which the material must know. */
function LineResolution({ materials }: { materials: readonly LineMaterial[] }) {
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    for (const material of materials) material.resolution.set(size.width, size.height);
    invalidate();
  }, [materials, size, invalidate]);
  return null;
}

type OrbitControlsRef = ComponentRef<typeof OrbitControls>;

/**
 * Orbit controls, and the camera framing what `view` asks for. A request waits until the canvas
 * has its size, so the framing uses the real aspect ratio. When the canvas changes size (the
 * panel opening beside the viewer), the last request is framed again from the same direction,
 * unless the owner has turned, zoomed or moved the view since: then the camera stays.
 */
export function CameraRig({ view, modelBox }: { view: ViewRequest; modelBox: Box3 }) {
  const controls = useRef<OrbitControlsRef>(null);
  const framed = useRef<{ view: ViewRequest; width: number; height: number } | null>(null);
  const touched = useRef(false);
  const get = useThree((state) => state.get);
  const size = useThree((state) => state.size);

  useLayoutEffect(() => {
    const { camera, invalidate } = get();
    const orbit = controls.current;
    if (!(camera instanceof PerspectiveCamera) || orbit === null) return;
    if (size.width <= 0 || size.height <= 0) return;
    const last = framed.current;
    const isNewRequest = last === null || last.view !== view;
    const isResize = !isNewRequest && (last.width !== size.width || last.height !== size.height);
    if (!isNewRequest && !(isResize && !touched.current)) return;
    framed.current = { view, width: size.width, height: size.height };
    touched.current = false;
    camera.aspect = size.width / size.height;
    const looking = camera.position.clone().sub(orbit.target);
    const fromStart = isNewRequest && view.kind === 'reset';
    const direction = fromStart || looking.lengthSq() === 0 ? defaultViewDirection : looking;
    const framing = framePoints(view.points, direction, camera.fov, camera.aspect);
    if (framing === null) return;
    const distance = framing.position.distanceTo(framing.target);
    // Near and far reach the whole model, so zooming out from a framed part clips nothing.
    const reach = modelBox.isEmpty() ? distance : modelBox.getSize(new Vector3()).length();
    camera.up.set(0, 1, 0);
    camera.position.copy(framing.position);
    camera.near = Math.max(distance / 500, 1e-4);
    camera.far = (distance + reach) * 20;
    camera.updateProjectionMatrix();
    orbit.target.copy(framing.target);
    orbit.update();
    invalidate();
  }, [view, modelBox, get, size]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping={false}
      onStart={() => {
        touched.current = true;
      }}
    />
  );
}

export function ModelViewer({
  model,
  colours,
  selectedId,
  matchIds,
  selectableIds,
  hiddenIds = noneHidden,
  onSelect,
  label,
  view,
  probe = false,
}: ModelViewerProps) {
  const dashSize = useMemo(() => model.box.getSize(new Vector3()).length() * dashShare, [model.box]);
  const materials = useMaterials(colours, dashSize);
  const lineMaterials = useMemo(() => [materials.through, materials.unlinked], [materials]);
  const drawn = useMemo(
    () => model.parts.filter((part) => !hiddenIds.has(part.id)),
    [model.parts, hiddenIds],
  );
  // The store never leaves the selection hidden; if it were, there would be nothing to highlight.
  const selected = drawn.find((part) => part.id === selectedId);
  // A selected part with no geometry has nothing to highlight: everything stays at rest.
  const shownSelection = selected === undefined ? null : selected.id;

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickToleranceMoves) return;
    event.stopPropagation();
    if (selectableIds.has(event.object.name)) onSelect(event.object.name);
  };

  return (
    <div className="app-viewer-canvas" role="img" aria-label={label}>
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
        <group onClick={onClick}>
          {drawn.map((part) => {
            const paint = paintOf(part.id, shownSelection, matchIds);
            return (
              <mesh
                key={part.id}
                name={part.id}
                geometry={part.geometry}
                material={materials.face[paint]}
                raycast={acceleratedRaycast}
                renderOrder={paint === 'selected' ? 2 : 0}
                userData={{ crafterPart: true }}
              >
                <lineSegments
                  geometry={part.edges}
                  material={paint === 'dim' ? materials.edge.dim : materials.edge.rest}
                  renderOrder={paint === 'selected' ? 2 : 0}
                  raycast={noRaycast}
                />
              </mesh>
            );
          })}
        </group>
        {selected === undefined ? null : (
          <FatEdges
            key={`through-${selected.id}`}
            edges={selected.edges}
            material={materials.through}
            renderOrder={1}
          />
        )}
        {model.unlinked.map((solid) => (
          <FatEdges
            key={`unlinked-${solid.objectName}`}
            edges={solid.edges}
            material={materials.unlinked}
            renderOrder={0}
          />
        ))}
        <LineResolution materials={lineMaterials} />
        <CameraRig view={view} modelBox={model.box} />
        {probe ? <ViewerProbe /> : null}
      </Canvas>
    </div>
  );
}
