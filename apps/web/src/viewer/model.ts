// Turns the bytes of `parts.glb` into what the viewer draws: one geometry per part, keyed by its
// CrafterId, with a BVH for picking and the edges to outline it. The GLB convention is in
// packages/bridge/README.md: metres, Y up, vertices in world coordinates, one node and one mesh
// per part, node name = CrafterId. Three's own GLTFLoader parses it; no decoder or extension is
// configured, so parsing fetches nothing.
import { planObjectCodePattern } from '@crafter/schema/closed-sets';
import { Box3, BufferGeometry, EdgesGeometry, Mesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';

/** Faces meeting at more than this angle get an edge line; curved faces' facets do not. */
export const edgeThresholdDeg = 30;

export interface ViewerPart {
  /** The part's CrafterId, from the node name. */
  readonly id: string;
  /** Carries a BVH (`boundsTree`) for picking. */
  readonly geometry: BufferGeometry;
  readonly edges: EdgesGeometry;
}

export interface ViewerModel {
  readonly parts: readonly ViewerPart[];
  /** Around every part, in metres, Y up. */
  readonly box: Box3;
}

export type ViewerModelResult =
  { readonly ok: true; readonly model: ViewerModel } | { readonly ok: false; readonly message: string };

export async function parsePartsGlb(bytes: ArrayBuffer): Promise<ViewerModelResult> {
  let scene;
  try {
    scene = (await new GLTFLoader().parseAsync(bytes, '')).scene;
  } catch (error) {
    return { ok: false, message: `parts.glb cannot be read: ${String(error)}` };
  }
  scene.updateMatrixWorld(true);
  const parts: ViewerPart[] = [];
  const strays: string[] = [];
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (!planObjectCodePattern.test(object.name)) {
      strays.push(object.name === '' ? '(no name)' : object.name);
      return;
    }
    // The bridge writes no node transform; applying the world matrix keeps this true if one appears.
    const geometry = (object.geometry as BufferGeometry).clone().applyMatrix4(object.matrixWorld);
    geometry.boundsTree = new MeshBVH(geometry);
    geometry.computeBoundingBox();
    parts.push({ id: object.name, geometry, edges: new EdgesGeometry(geometry, edgeThresholdDeg) });
  });
  if (strays.length > 0) {
    return { ok: false, message: `parts.glb has meshes not named by a CrafterId: ${strays.join(', ')}.` };
  }
  const box = new Box3();
  for (const part of parts) if (part.geometry.boundingBox !== null) box.union(part.geometry.boundingBox);
  return { ok: true, model: { parts, box } };
}
