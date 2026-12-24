// A window hook for the browser tests (roadmap P0.8): what the scene holds, where on screen a
// named part can be clicked, and how long frames take. It only reads the scene, and it is mounted
// by the development viewer page only. The browser test (e2e/viewer.spec.ts) is its one user.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Mesh, MeshBasicMaterial, Raycaster, Vector2, Vector3, type Camera, type Object3D } from 'three';

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface FrameLog {
  readonly frameCount: number;
  /** Time between the starts of successive frames. */
  readonly meanIntervalMs: number;
  /** `gl.render` plus a one-pixel read, which waits for the GPU to finish the frame. */
  readonly meanRenderMs: number;
  readonly p95RenderMs: number;
  readonly maxRenderMs: number;
}

export interface ViewerProbeApi {
  /** Names of the part meshes in the scene, sorted. */
  partNames(): string[];
  /** Every mesh in the scene, part or not. */
  meshCount(): number;
  /** A point, in client coordinates, where a click hits this part first; null if none is visible. */
  visiblePointOf(id: string): ScreenPoint | null;
  /** A point on the canvas where a click hits no part. */
  emptyPoint(): ScreenPoint | null;
  /** The fill colour the part is drawn in, as CSS hex text in sRGB; null if there is no such part. */
  materialColourOf(id: string): string | null;
  startFrameLog(): void;
  stopFrameLog(): FrameLog;
}

declare global {
  interface Window {
    crafterViewerProbe?: ViewerProbeApi;
  }
}

/** The same point must hit the same part this far around it, in canvas pixels. */
const neighbourhoodPx = 3;
/** Triangles tried per part when looking for a visible point. */
const sampledTriangles = 400;

const isPart = (object: Object3D): object is Mesh =>
  object instanceof Mesh && object.userData['crafterPart'] === true;

function partMeshes(scene: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  scene.traverse((object) => {
    if (isPart(object)) meshes.push(object);
  });
  return meshes;
}

function summarise(frames: readonly { atMs: number; renderMs: number }[]): FrameLog {
  const renders = frames.map((f) => f.renderMs).sort((a, b) => a - b);
  const intervals = frames.slice(1).map((f, i) => f.atMs - (frames[i]?.atMs ?? f.atMs));
  const mean = (values: readonly number[]) =>
    values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
  return {
    frameCount: frames.length,
    meanIntervalMs: mean(intervals),
    meanRenderMs: mean(renders),
    p95RenderMs: renders[Math.min(renders.length - 1, Math.floor(renders.length * 0.95))] ?? 0,
    maxRenderMs: renders.at(-1) ?? 0,
  };
}

export function ViewerProbe() {
  const get = useThree((state) => state.get);
  const log = useRef({ recording: false, frames: [] as { atMs: number; renderMs: number }[] });

  // Priority 1 takes over rendering from fiber, so the render itself can be timed.
  useFrame(({ gl, scene, camera }) => {
    const startMs = performance.now();
    gl.render(scene, camera);
    if (!log.current.recording) return;
    const context = gl.getContext();
    context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, new Uint8Array(4));
    log.current.frames.push({ atMs: startMs, renderMs: performance.now() - startMs });
  }, 1);

  useEffect(() => {
    const firstHit = (meshes: Mesh[], camera: Camera, ndc: Vector2): string | null => {
      const raycaster = new Raycaster();
      raycaster.firstHitOnly = true;
      raycaster.setFromCamera(ndc, camera);
      return raycaster.intersectObjects(meshes, false)[0]?.object.name ?? null;
    };

    const probe: ViewerProbeApi = {
      partNames: () =>
        partMeshes(get().scene)
          .map((m) => m.name)
          .sort(),
      meshCount: () => {
        let count = 0;
        get().scene.traverse((object) => {
          if (object instanceof Mesh) count += 1;
        });
        return count;
      },
      visiblePointOf: (id) => {
        const { scene, camera, gl } = get();
        const meshes = partMeshes(scene);
        const mesh = meshes.find((m) => m.name === id);
        const position = mesh?.geometry.getAttribute('position');
        const index = mesh?.geometry.getIndex();
        if (mesh === undefined || position === undefined || index == null) return null;
        const rect = gl.domElement.getBoundingClientRect();
        const step = new Vector2((2 * neighbourhoodPx) / rect.width, (2 * neighbourhoodPx) / rect.height);
        const triangles = index.count / 3;
        const stride = Math.max(1, Math.floor(triangles / sampledTriangles));
        const corner = new Vector3();
        const candidates: Vector2[] = [];
        for (let t = 0; t < triangles; t += stride) {
          const centroid = new Vector3();
          for (let k = 0; k < 3; k += 1)
            centroid.add(corner.fromBufferAttribute(position, index.getX(3 * t + k)));
          centroid.divideScalar(3).project(camera);
          const ndc = new Vector2(centroid.x, centroid.y);
          if (Math.abs(ndc.x) > 0.9 || Math.abs(ndc.y) > 0.9 || centroid.z > 1) continue;
          const around = [
            new Vector2(0, 0),
            new Vector2(1, 0),
            new Vector2(-1, 0),
            new Vector2(0, 1),
            new Vector2(0, -1),
          ];
          if (around.every((d) => firstHit(meshes, camera, d.multiply(step).add(ndc)) === id))
            candidates.push(ndc);
        }
        if (candidates.length === 0) return null;
        // The candidate nearest the middle of the visible ones is furthest from the part's edges.
        const middle = candidates
          .reduce((sum, c) => sum.add(c), new Vector2())
          .divideScalar(candidates.length);
        const best = candidates.reduce((a, b) => (a.distanceTo(middle) <= b.distanceTo(middle) ? a : b));
        return {
          x: rect.left + ((best.x + 1) / 2) * rect.width,
          y: rect.top + ((1 - best.y) / 2) * rect.height,
        };
      },
      emptyPoint: () => {
        const { scene, camera, gl } = get();
        const meshes = partMeshes(scene);
        const rect = gl.domElement.getBoundingClientRect();
        for (const ndc of [
          new Vector2(-0.9, 0.9),
          new Vector2(0.9, 0.9),
          new Vector2(-0.9, -0.9),
          new Vector2(0.9, -0.9),
        ]) {
          if (firstHit(meshes, camera, ndc) === null) {
            return {
              x: rect.left + ((ndc.x + 1) / 2) * rect.width,
              y: rect.top + ((1 - ndc.y) / 2) * rect.height,
            };
          }
        }
        return null;
      },
      materialColourOf: (id) => {
        const material = partMeshes(get().scene).find((m) => m.name === id)?.material;
        return material instanceof MeshBasicMaterial ? `#${material.color.getHexString()}` : null;
      },
      startFrameLog: () => {
        log.current = { recording: true, frames: [] };
      },
      stopFrameLog: () => {
        const { frames } = log.current;
        log.current = { recording: false, frames: [] };
        return summarise(frames);
      },
    };
    window.crafterViewerProbe = probe;
    return () => {
      delete window.crafterViewerProbe;
    };
  }, [get]);

  return null;
}
