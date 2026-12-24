// Where the camera goes to frame a model or a part tightly (roadmap V1.0: the test page framed
// the model's bounding sphere, which left it small). The drawing's own vertices are fitted into
// the narrower field of view, seen along a direction, and the camera aims at the middle of what
// it sees, not at the middle of the box: a box's corners stand far outside a hexagon seen from
// above at an angle.
import { Vector3 } from 'three';
import type { ViewerModel } from './model.ts';

/**
 * Room left round the framed drawing, as a share of the distance: enough that the frame's
 * toolbar and its hint at the foot do not sit on the model, and no more.
 */
export const framingMargin = 1.1;

export interface Framing {
  readonly position: Vector3;
  readonly target: Vector3;
}

/**
 * The camera position that shows every point of `positions` (flat x, y, z triples, in metres),
 * looking from `direction` (towards the camera, any length), with a vertical field of view
 * `fovDeg` and an aspect ratio of width over height. Null when there is no point.
 */
export function framePoints(
  positions: readonly ArrayLike<number>[],
  direction: Vector3,
  fovDeg: number,
  aspect: number,
): Framing | null {
  const back = direction.clone().normalize();
  // Y is up in the GLB; a view straight down falls back to -Z for its up.
  const worldUp = Math.abs(back.y) > 0.999 ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0);
  const right = new Vector3().crossVectors(worldUp, back).normalize();
  const up = new Vector3().crossVectors(back, right).normalize();
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const tanH = tanV * (aspect > 0 ? aspect : 1);

  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const basis = [right, up, back] as const;
  const each = (visit: (x: number, y: number, z: number) => void) => {
    for (const array of positions) {
      for (let i = 0; i + 2 < array.length; i += 3) {
        const px = array[i] ?? 0;
        const py = array[i + 1] ?? 0;
        const pz = array[i + 2] ?? 0;
        visit(
          px * basis[0].x + py * basis[0].y + pz * basis[0].z,
          px * basis[1].x + py * basis[1].y + pz * basis[1].z,
          px * basis[2].x + py * basis[2].y + pz * basis[2].z,
        );
      }
    }
  };
  each((x, y, z) => {
    lo[0] = Math.min(lo[0] ?? x, x);
    lo[1] = Math.min(lo[1] ?? y, y);
    lo[2] = Math.min(lo[2] ?? z, z);
    hi[0] = Math.max(hi[0] ?? x, x);
    hi[1] = Math.max(hi[1] ?? y, y);
    hi[2] = Math.max(hi[2] ?? z, z);
  });
  const [x0 = 0, y0 = 0, z0 = 0] = lo;
  const [x1 = 0, y1 = 0, z1 = 0] = hi;
  if (!Number.isFinite(x0)) return null;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const cz = (z0 + z1) / 2;
  let distance = 0;
  // A point z nearer the camera than the target is seen at distance d - z.
  each((x, y, z) => {
    distance = Math.max(distance, Math.abs(x - cx) / tanH + (z - cz), Math.abs(y - cy) / tanV + (z - cz));
  });
  distance *= framingMargin;
  if (!(distance > 0)) distance = Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-3);
  const target = right
    .clone()
    .multiplyScalar(cx)
    .add(up.clone().multiplyScalar(cy))
    .add(back.clone().multiplyScalar(cz));
  return { position: back.multiplyScalar(distance).add(target), target };
}

/**
 * The vertices "Fit model" frames while `hiddenIds` are hidden (FR-38): the parts drawn and the
 * solids with no ID, which are never hidden. With every part hidden, the whole model's, so the
 * view stays on where the model is.
 */
export function pointsOfShown(model: ViewerModel, hiddenIds: ReadonlySet<string>): ArrayLike<number>[] {
  const shown = model.parts.filter((part) => !hiddenIds.has(part.id));
  return [...(shown.length === 0 ? model.parts : shown), ...model.unlinked].map(
    (item) => item.geometry.getAttribute('position').array,
  );
}
