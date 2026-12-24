// Test 1 (roadmap P0.8, FR-54, FR-55): the viewer page draws the hex pendant FreeCAD imported on
// the server, and a real mouse click on a part selects that part.
import { expect, test } from '@playwright/test';
import { type ProbeWindow, saveScreenshot, waitForViewer } from './support.ts';

const partIds = Array.from({ length: 28 }, (_, i) => `P-${String(i + 1).padStart(3, '0')}`);

test('the viewer draws the 28 parts, and a click selects the part under the pointer', async ({
  page,
}, testInfo) => {
  const requested: string[] = [];
  page.on('request', (request) => requested.push(request.url()));
  page.on('websocket', (socket) => requested.push(socket.url()));

  await page.goto('/dev/viewer');
  await waitForViewer(page);

  // The scene: exactly one mesh per part, named by CrafterId, and no other mesh.
  expect(
    await page.evaluate(() => (window as unknown as ProbeWindow).crafterViewerProbe.partNames()),
  ).toEqual(partIds);
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).crafterViewerProbe.meshCount())).toBe(
    28,
  );
  await expect(page.getByTestId('selected-none')).toBeVisible();
  await saveScreenshot(page, testInfo, 'viewer-desktop-at-rest');

  const tokens = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return {
      part: style.getPropertyValue('--part').trim().toLowerCase(),
      selected: style.getPropertyValue('--part-selected').trim().toLowerCase(),
    };
  });
  expect(
    await page.evaluate(() =>
      (window as unknown as ProbeWindow).crafterViewerProbe.materialColourOf('P-001'),
    ),
  ).toBe(tokens.part);

  // Two different parts, each clicked where it is visible on screen.
  const cases = [
    { id: 'P-001', size: '45 × 60 × 473.4 mm' },
    { id: 'P-007', size: '30 × 200 × 230.9 mm' },
  ];
  for (const { id, size } of cases) {
    const point = await page.evaluate(
      (partId) => (window as unknown as ProbeWindow).crafterViewerProbe.visiblePointOf(partId),
      id,
    );
    expect(point, `${id} has a visible point`).not.toBeNull();
    if (point === null) return;
    await page.mouse.click(point.x, point.y);
    await expect(page.getByTestId('selected-id')).toHaveText(id);
    await expect(page.getByTestId('selected-size')).toHaveText(size);
    expect(
      await page.evaluate(
        (partId) => (window as unknown as ProbeWindow).crafterViewerProbe.materialColourOf(partId),
        id,
      ),
    ).toBe(tokens.selected);
  }
  expect(
    await page.evaluate(() =>
      (window as unknown as ProbeWindow).crafterViewerProbe.materialColourOf('P-001'),
    ),
  ).toBe(tokens.part);
  await saveScreenshot(page, testInfo, 'viewer-desktop-selected');

  // The readout uses the design system's type styles.
  const fontOf = (testId: string) =>
    page.getByTestId(testId).evaluate((el) => {
      const style = getComputedStyle(el);
      return `${style.fontFamily} ${style.fontSize}`;
    });
  const expectedFont = (token: string) =>
    page.evaluate((name) => {
      const probe = document.createElement('span');
      probe.style.font = `var(${name})`;
      document.body.append(probe);
      const style = getComputedStyle(probe);
      const text = `${style.fontFamily} ${style.fontSize}`;
      probe.remove();
      return text;
    }, token);
  expect(await fontOf('selected-id')).toBe(await expectedFont('--type-code'));
  expect(await fontOf('selected-size')).toBe(await expectedFont('--type-dimension'));

  // Keyboard: Tab never lands in the drawing, and reaches the button that clears the selection.
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  const visited: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press('Tab');
    visited.push(await page.evaluate(() => document.activeElement?.tagName.toLowerCase() ?? 'none'));
  }
  expect(visited).not.toContain('canvas');
  expect(visited).toContain('button');
  await page.getByRole('button', { name: 'Clear selection' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('selected-none')).toBeVisible();

  // Clicking empty space clears the selection.
  const segment = await page.evaluate(() =>
    (window as unknown as ProbeWindow).crafterViewerProbe.visiblePointOf('P-001'),
  );
  const empty = await page.evaluate(() => (window as unknown as ProbeWindow).crafterViewerProbe.emptyPoint());
  expect(segment).not.toBeNull();
  expect(empty).not.toBeNull();
  if (segment === null || empty === null) return;
  await page.mouse.click(segment.x, segment.y);
  await expect(page.getByTestId('selected-id')).toHaveText('P-001');
  await page.mouse.click(empty.x, empty.y);
  await expect(page.getByTestId('selected-none')).toBeVisible();

  // Spike S5, first number: frame time of the 28-part scene while orbiting with the mouse.
  const canvas = page.locator('canvas');
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (box === null) return;
  await page.evaluate(() => {
    (window as unknown as ProbeWindow).crafterViewerProbe.startFrameLog();
  });
  const midY = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.3, midY);
  await page.mouse.down();
  for (let i = 0; i < 4; i += 1) {
    await page.mouse.move(box.x + box.width * 0.7, midY + box.height * 0.1, { steps: 30 });
    await page.mouse.move(box.x + box.width * 0.3, midY - box.height * 0.1, { steps: 30 });
  }
  await page.mouse.up();
  const frames = await page.evaluate(() =>
    (window as unknown as ProbeWindow).crafterViewerProbe.stopFrameLog(),
  );
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer =
      gl == null || info == null ? 'unknown' : String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    return { renderer, devicePixelRatio: window.devicePixelRatio, userAgent: navigator.userAgent };
  });
  console.log(
    `Browser: Chrome ${page.context().browser()?.version() ?? 'unknown'}, ${gpu.userAgent}; WebGL renderer: ${gpu.renderer}; device pixel ratio ${gpu.devicePixelRatio}`,
  );
  console.log(
    `S5 frame time, 28 parts, orbiting, ${box.width}×${box.height} CSS px canvas, ${frames.frameCount} frames: ` +
      `render+sync mean ${frames.meanRenderMs.toFixed(2)} ms, p95 ${frames.p95RenderMs.toFixed(2)} ms, ` +
      `max ${frames.maxRenderMs.toFixed(2)} ms; interval between frames mean ${frames.meanIntervalMs.toFixed(2)} ms`,
  );
  testInfo.annotations.push({ type: 'S5 frame time', description: JSON.stringify(frames) });
  expect(frames.frameCount).toBeGreaterThan(20);
  expect(frames.meanRenderMs).toBeGreaterThan(0);
  expect(frames.meanRenderMs).toBeLessThan(1000);

  // Nothing left this machine: every request went to the loopback address.
  expect(requested.length).toBeGreaterThan(0);
  // data: and blob: URLs are in-page, not network requests.
  const network = requested.filter((url) => !['data:', 'blob:'].includes(new URL(url).protocol));
  const elsewhere = network.filter((url) => new URL(url).hostname !== '127.0.0.1');
  expect(elsewhere).toEqual([]);
});
