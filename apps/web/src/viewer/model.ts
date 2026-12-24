// Turns the bytes of `parts.glb` into what the viewer draws: one geometry per part, keyed by its
// CrafterId, with a BVH for picking and the edges to outline it, and one per solid with no ID
// (D24). The GLB convention is in packages/bridge/README.md: metres, Y up, vertices in world
// coordinates, one node and one mesh per part named by CrafterId, then one per unlinked solid;
// each node's glTF `extras.crafter.kind` says which it is, and that, never the name, decides.
// Three's own GLTFLoader parses it; no decoder or extension is configured, so parsing fetches
// nothing.
import { planObjectCodePattern } from '@crafter/schema/closed-sets';
import { Box3, BufferGeometry, EdgesGeometry, Mesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import { z } from 'zod';

/** Faces meeting at more than this angle get an edge line; curved faces' facets do not. */
export const edgeThresholdDeg = 30;

export interface ViewerPart {
  /** The part's CrafterId, from the node. */
  readonly id: string;
  /** Carries a BVH (`boundsTree`) for picking, and its bounding box. */
  readonly geometry: BufferGeometry;
  readonly edges: EdgesGeometry;
}

export interface ViewerUnlinked {
  /** The FreeCAD object name of a solid with no ID: for a person, never identity. */
  readonly objectName: string;
  readonly geometry: BufferGeometry;
  readonly edges: EdgesGeometry;
}

export interface ViewerModel {
  readonly parts: readonly ViewerPart[];
  /** Solids with no ID (D24): drawn as dashed outlines, never selectable. */
  readonly unlinked: readonly ViewerUnlinked[];
  /** Around every part and unlinked solid, in metres, Y up. */
  readonly box: Box3;
}

export type ViewerModelResult =
  { readonly ok: true; readonly model: ViewerModel } | { readonly ok: false; readonly message: string };

/** The node's `extras.crafter`, as the bridge writes it. */
const crafterExtrasSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('part'), crafterId: z.string() }),
  z.object({ kind: z.literal('unlinked'), objectName: z.string() }),
]);

export async function parsePartsGlb(bytes: ArrayBuffer): Promise<ViewerModelResult> {
  let scene;
  try {
    scene = (await new GLTFLoader().parseAsync(bytes, '')).scene;
  } catch (error) {
    return { ok: false, message: `parts.glb cannot be read: ${String(error)}` };
  }
  scene.updateMatrixWorld(true);
  const parts: ViewerPart[] = [];
  const unlinked: ViewerUnlinked[] = [];
  const strays: string[] = [];
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const extras = crafterExtrasSchema.safeParse(object.userData['crafter']);
    const label = object.name === '' ? '(no name)' : object.name;
    if (!extras.success) {
      strays.push(label);
      return;
    }
    // The bridge writes no node transform; applying the world matrix keeps this true if one appears.
    const geometry = (object.geometry as BufferGeometry).clone().applyMatrix4(object.matrixWorld);
    geometry.computeBoundingBox();
    const edges = new EdgesGeometry(geometry, edgeThresholdDeg);
    switch (extras.data.kind) {
      case 'part':
        if (!planObjectCodePattern.test(extras.data.crafterId)) {
          strays.push(label);
          return;
        }
        geometry.boundsTree = new MeshBVH(geometry);
        parts.push({ id: extras.data.crafterId, geometry, edges });
        return;
      case 'unlinked':
        unlinked.push({ objectName: extras.data.objectName, geometry, edges });
        return;
    }
  });
  if (strays.length > 0) {
    return {
      ok: false,
      message: `parts.glb has meshes that are neither a part nor a solid with no ID: ${strays.join(', ')}.`,
    };
  }
  const box = new Box3();
  for (const item of [...parts, ...unlinked])
    if (item.geometry.boundingBox !== null) box.union(item.geometry.boundingBox);
  return { ok: true, model: { parts, unlinked, box } };
}
