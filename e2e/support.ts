// Shared by the browser tests.
import path from 'node:path';
import type { Page, TestInfo } from '@playwright/test';

/** The shape of `window.crafterViewerProbe` (apps/web/src/viewer/probe.tsx), as the tests use it. */
export interface ViewerProbe {
  partNames(): string[];
  meshCount(): number;
  visiblePointOf(id: string): { x: number; y: number } | null;
  emptyPoint(): { x: number; y: number } | null;
  materialColourOf(id: string): string | null;
  startFrameLog(): void;
  stopFrameLog(): {
    frameCount: number;
    meanIntervalMs: number;
    meanRenderMs: number;
    p95RenderMs: number;
    maxRenderMs: number;
  };
}

/**
 * The window as the viewer page leaves it. Inside `page.evaluate` write
 * `(window as unknown as ProbeWindow).crafterViewerProbe`: the callback runs in the page, so it
 * can use nothing imported here. `waitForViewer` first makes sure the probe is there.
 */
export interface ProbeWindow {
  crafterViewerProbe: ViewerProbe;
}

/** Waits until the viewer has drawn its parts. */
export async function waitForViewer(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const probe = (window as Window & { crafterViewerProbe?: ViewerProbe }).crafterViewerProbe;
      return probe !== undefined && probe.partNames().length > 0;
    },
    undefined,
    { timeout: 30_000 },
  );
}

/**
 * Saves a screenshot. With `CRAFTER_SCREENSHOT_DIR` set it goes there, so a person can look at
 * it; otherwise into the test's output folder under test-results/.
 */
export async function saveScreenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const dir = process.env['CRAFTER_SCREENSHOT_DIR'];
  const file =
    dir === undefined || dir === '' ? testInfo.outputPath(`${name}.png`) : path.join(dir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
}

export const phoneViewport = { width: 390, height: 844 } as const;
