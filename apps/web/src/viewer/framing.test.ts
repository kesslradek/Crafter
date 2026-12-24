import {
  Box3,
  BufferGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  PerspectiveCamera,
  Vector3,
} from 'three';
import { describe, expect, test } from 'vitest';
import { framePoints, pointsOfShown } from './framing.ts';
import type { ViewerModel } from './model.ts';

const cornersOf = (box: Box3): number[] => {
  const out: number[] = [];
  for (let i = 0; i < 8; i += 1)
    out.push(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
  return out;
};

/** Where each point lands on screen, in normalised device coordinates. */
function project(points: number[], direction: Vector3, fovDeg: number, aspect: number) {
  const framing = framePoints([points], direction, fovDeg, aspect);
  if (framing === null) throw new Error('no framing');
  const camera = new PerspectiveCamera(fovDeg, aspect, 0.001, 1000);
  camera.position.copy(framing.position);
  camera.lookAt(framing.target);
  camera.updateMatrixWorld();
  const screen: Vector3[] = [];
  for (let i = 0; i < points.length; i += 3)
    screen.push(new Vector3(points[i], points[i + 1], points[i + 2]).project(camera));
  return screen;
}

const extent = (screen: readonly Vector3[]) => ({
  x: Math.max(...screen.map((p) => Math.abs(p.x))),
  y: Math.max(...screen.map((p) => Math.abs(p.y))),
});

describe('framePoints', () => {
  const ring = cornersOf(new Box3(new Vector3(-0.35, 0, -0.3), new Vector3(0.35, 0.06, 0.3)));
  const view = new Vector3(1, 0.75, 1.4);

  test('every point is in view, and the drawing fills the frame in one direction', () => {
    for (const aspect of [16 / 9, 1, 390 / 680]) {
      const { x, y } = extent(project(ring, view, 35, aspect));
      expect(Math.max(x, y)).toBeLessThanOrEqual(1);
      expect(Math.max(x, y)).toBeGreaterThan(0.85);
    }
  });

  test('the camera aims at the middle of what it sees, not at the middle of the box', () => {
    // A tall thin column on one corner of a flat plate: the middle of their box is far off both.
    const plate = cornersOf(new Box3(new Vector3(0, 0, 0), new Vector3(0.6, 0.02, 0.6)));
    const column = cornersOf(new Box3(new Vector3(0, 0, 0), new Vector3(0.02, 0.8, 0.02)));
    const screen = project([...plate, ...column], view, 35, 1);
    const xs = screen.map((p) => p.x);
    const ys = screen.map((p) => p.y);
    // Centred to within what perspective shifts: a box-centred camera is off by more than 0.5.
    expect(Math.abs(Math.max(...xs) + Math.min(...xs))).toBeLessThan(0.25);
    expect(Math.abs(Math.max(...ys) + Math.min(...ys))).toBeLessThan(0.25);
  });

  test('a view straight down still has an up direction; no point gives no framing', () => {
    const framing = framePoints([ring], new Vector3(0, 1, 0), 35, 1);
    expect(framing?.position.y).toBeGreaterThan(0.06);
    expect(framePoints([[]], view, 35, 1)).toBeNull();
  });
});

describe('what "Fit model" frames while parts are hidden', () => {
  const item = (x: number) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([x, 0, 0, x + 0.1, 0, 0, x, 0.1, 0], 3));
    return { geometry, edges: new EdgesGeometry(geometry) };
  };
  const model: ViewerModel = {
    parts: [
      { id: 'P-001', ...item(0) },
      { id: 'P-002', ...item(1) },
    ],
    unlinked: [{ objectName: 'Body', ...item(2) }],
    box: new Box3(),
  };
  const xs = (points: ArrayLike<number>[]) => points.map((p) => p[0]);

  test('the parts shown and the solids with no ID; with every part hidden, the whole model', () => {
    expect(xs(pointsOfShown(model, new Set()))).toEqual([0, 1, 2]);
    expect(xs(pointsOfShown(model, new Set(['P-001'])))).toEqual([1, 2]);
    expect(xs(pointsOfShown(model, new Set(['P-001', 'P-002'])))).toEqual([0, 1, 2]);
  });
});
