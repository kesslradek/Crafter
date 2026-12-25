// Spike S5: the model view, reconcile, cut list and print pages in the installed Google Chrome,
// headless, through Playwright's driver (no browser downloaded), against the spike's running web
// app (servers.sh start). Frame time is read the way e2e/viewer.spec.ts reads it: the viewer's
// development probe renders each frame as gl.render plus a one-pixel readPixels, which waits for
// the GPU. Draw calls and primitives per frame come from wrapping the WebGL2 draw functions in an
// init script; nothing in the application is changed.
//
//   node spikes/s5-large-model/browser-model.mjs <out.json> <base url> <loads> <dpr,dpr> \
//        <design code>:<part count> ...
// loads: timed page loads per design and device pixel ratio, after one warm-up load.
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [, , outPath, baseUrl, loadsText, dprText, ...specs] = process.argv;
const loads = Number(loadsText);
const dprs = dprText.split(',').map(Number);
const viewport = { width: 1440, height: 900 };
// prod: a production build (servers.sh start ... prod), which has no probe: frame times, picks and
// mesh counts are skipped, the list, selection, finding and scrolling are timed.
const prod = process.env.S5_MODE === 'prod';
// A folder of <design code>.glb files served instead of the server's parts.glb (spike only).
const glbDir = process.env.S5_GLB_DIR;

const initScript = () => {
  const s5 = {
    longTasks: [],
    gl: { calls: 0, triangles: 0, lines: 0, frames: 0 },
    marks: {},
  };
  window.__s5 = s5;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) s5.longTasks.push({ start: entry.startTime, duration: entry.duration });
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    /* no long task timing */
  }
  const proto = WebGL2RenderingContext.prototype;
  const count = (mode, n) => {
    s5.gl.calls += 1;
    if (mode === 4) s5.gl.triangles += n / 3;
    else if (mode === 1) s5.gl.lines += n / 2;
  };
  const drawElements = proto.drawElements;
  proto.drawElements = function (mode, n, type, offset) {
    count(mode, n);
    return drawElements.call(this, mode, n, type, offset);
  };
  const drawArrays = proto.drawArrays;
  proto.drawArrays = function (mode, first, n) {
    count(mode, n);
    return drawArrays.call(this, mode, first, n);
  };
  const drawElementsInstanced = proto.drawElementsInstanced;
  proto.drawElementsInstanced = function (mode, n, type, offset, instances) {
    count(mode, n * instances);
    return drawElementsInstanced.call(this, mode, n, type, offset, instances);
  };
  // The first moment each condition held, in ms since navigation start, checked every frame.
  const expected = Number(new URLSearchParams(location.search).get('s5n') ?? '0');
  const prod = new URLSearchParams(location.search).get('s5prod') === '1';
  const loop = () => {
    const now = performance.now();
    if (s5.marks.rows === undefined && document.querySelectorAll('.cr-rowbtn').length >= expected && expected > 0)
      s5.marks.rows = now;
    const probe = window.crafterViewerProbe;
    const prodDrawn =
      prod &&
      document.querySelector('.app-viewer-canvas canvas') !== null &&
      !document.body.textContent.includes('Reading the drawing of the last import');
    if (s5.marks.drawn === undefined && (prodDrawn || (probe !== undefined && probe.meshCount() >= expected)) && expected > 0)
      s5.marks.drawn = now;
    if (s5.marks.rows === undefined || s5.marks.drawn === undefined) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};

const stats = (values) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  return {
    n: sorted.length,
    min: +sorted[0].toFixed(1),
    median: +pick(0.5).toFixed(1),
    mean: +mean.toFixed(1),
    p95: +pick(0.95).toFixed(1),
    max: +sorted.at(-1).toFixed(1),
  };
};

/** Resident memory of this browser's renderer and GPU processes, from ps, in MB. */
function processMemory(profileMarker) {
  const lines = execFileSync('ps', ['-axo', 'pid=,rss=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n')
    .filter((l) => l.includes(profileMarker));
  const sum = { renderer: 0, gpu: 0, other: 0 };
  for (const line of lines) {
    const [, rss] = line.trim().split(/\s+/, 3);
    const kb = Number(rss);
    if (line.includes('--type=renderer')) sum.renderer += kb;
    else if (line.includes('--type=gpu-process')) sum.gpu += kb;
    else sum.other += kb;
  }
  return { rendererMb: Math.round(sum.renderer / 1024), gpuMb: Math.round(sum.gpu / 1024), otherMb: Math.round(sum.other / 1024) };
}

async function orbit(page) {
  const box = await page.locator('.app-viewer-canvas canvas').first().boundingBox();
  await page.evaluate(() => {
    window.crafterViewerProbe.startFrameLog();
    window.__s5.gl = { calls: 0, triangles: 0, lines: 0 };
  });
  const midY = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.3, midY);
  await page.mouse.down();
  const started = Date.now();
  for (let i = 0; i < 4; i += 1) {
    await page.mouse.move(box.x + box.width * 0.7, midY + box.height * 0.1, { steps: 30 });
    await page.mouse.move(box.x + box.width * 0.3, midY - box.height * 0.1, { steps: 30 });
  }
  await page.mouse.up();
  const wallMs = Date.now() - started;
  const log = await page.evaluate(() => ({ frames: window.crafterViewerProbe.stopFrameLog(), gl: window.__s5.gl }));
  const f = log.frames;
  return {
    canvas: `${Math.round(box.width)}x${Math.round(box.height)}`,
    frames: f.frameCount,
    meanRenderMs: +f.meanRenderMs.toFixed(2),
    p95RenderMs: +f.p95RenderMs.toFixed(2),
    maxRenderMs: +f.maxRenderMs.toFixed(2),
    meanIntervalMs: +f.meanIntervalMs.toFixed(2),
    dragWallMs: wallMs,
    drawCallsPerFrame: f.frameCount ? Math.round(log.gl.calls / f.frameCount) : null,
    trianglesPerFrame: f.frameCount ? Math.round(log.gl.triangles / f.frameCount) : null,
    lineSegmentsPerFrame: f.frameCount ? Math.round(log.gl.lines / f.frameCount) : null,
  };
}

/** Wait until a condition holds in the page, checked each frame; returns ms since `since`. */
const untilFrame = (page, fnText, arg, since, timeoutMs = 120_000) =>
  page.evaluate(
    ({ fnText: text, arg: a, since: t0, timeoutMs: limit }) =>
      new Promise((resolve, reject) => {
        const fn = new Function('arg', `return (${text})(arg);`);
        const deadline = performance.now() + limit;
        const check = () => {
          if (fn(a)) {
            // One more frame, so what changed has been painted.
            requestAnimationFrame(() => resolve(performance.now() - t0));
          } else if (performance.now() > deadline) reject(new Error(`timed out: ${text}`));
          else requestAnimationFrame(check);
        };
        check();
      }),
    { fnText, arg, since, timeoutMs },
  );

async function selectFromList(page, code, selectedColour) {
  // The click and React's synchronous render of it, then the frame that shows the paint.
  const t0 = await page.evaluate((c) => {
    const row = [...document.querySelectorAll('.cr-rowbtn')].find((b) => b.closest('tr')?.textContent?.includes(c));
    window.__s5.clickAt = performance.now();
    row.click();
    window.__s5.syncMs = performance.now() - window.__s5.clickAt;
    return window.__s5.clickAt;
  }, code);
  const syncMs = await page.evaluate(() => window.__s5.syncMs);
  const paintedMs = await untilFrame(
    page,
    '([c, colour]) => window.crafterViewerProbe.materialColourOf(c) === colour',
    [code, selectedColour],
    t0,
  );
  const panelMs = await untilFrame(
    page,
    '(c) => { const a = document.querySelector(`aside[aria-label="Part ${c}"]`); return a !== null && !a.textContent.includes("Reading"); }',
    code,
    t0,
  );
  return { syncMs: +syncMs.toFixed(1), paintedMs: +paintedMs.toFixed(1), panelMs: +panelMs.toFixed(1) };
}

async function clearSelection(page) {
  const button = page.getByRole('button', { name: 'Clear selection' });
  if (await button.count()) await button.click();
  await page.waitForFunction(() => document.querySelector('aside.app-model-panel') === null);
  // The canvas grows back when the panel closes; the viewer takes a moment to take the new size,
  // and a click computed before that lands on the old picture (seen as picks of the wrong part).
  await page.waitForTimeout(700);
}

/** Codes of parts by their row label: arms, shades and the hub first, then evenly spaced codes. */
async function pickCandidates(page, codes) {
  const labelled = await page.evaluate(() =>
    [...document.querySelectorAll('.cr-rowbtn')].map((b) => ({
      code: b.closest('tr')?.querySelector('td')?.textContent?.trim() ?? '',
      label: b.textContent?.trim() ?? '',
    })),
  );
  const drawn = new Set(codes);
  const big = labelled
    .filter((r) => drawn.has(r.code) && /^(Arm \d+|Arm \d+ shade|Hub|Canopy|Arm \d+ root block)$/.test(r.label))
    .map((r) => r.code);
  const spread = codes.filter((_, i) => i % Math.max(1, Math.floor(codes.length / 8)) === 0);
  return [...new Set([...big.filter((_, i) => i % 7 === 0).slice(0, 6), ...spread])].slice(0, 12);
}

async function pickByClick(page, code, selectedColour) {
  const point = await page.evaluate((c) => window.crafterViewerProbe.visiblePointOf(c), code);
  if (point === null) return { code, visible: false };
  // A point under the viewer's own buttons or foot line is not a click on the drawing.
  const onCanvas = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', point);
  if (!onCanvas) return { code, visible: false, covered: true };
  await page.evaluate(() => {
    window.addEventListener(
      'pointerdown',
      () => {
        window.__s5.downAt = performance.now();
      },
      { capture: true, once: true },
    );
    window.addEventListener(
      'click',
      () => {
        window.__s5.clickAt = performance.now();
      },
      { capture: true, once: true },
    );
  });
  await page.mouse.click(point.x, point.y);
  const { downAt, clickAt } = await page.evaluate(() => ({ downAt: window.__s5.downAt, clickAt: window.__s5.clickAt }));
  let paintedMs;
  try {
    paintedMs = await untilFrame(
      page,
      '([c, colour]) => window.crafterViewerProbe.materialColourOf(c) === colour',
      [code, selectedColour],
      clickAt,
      5000,
    );
  } catch {
    // The click selected something else, or nothing: say what, and do not count it as a pick.
    const selected = await page.evaluate(() => new URLSearchParams(location.search).get('part'));
    return { code, visible: false, missed: true, selected };
  }
  return { code, visible: true, fromClickMs: +paintedMs.toFixed(1), pressToReleaseMs: +(clickAt - downAt).toFixed(1) };
}

async function typeFind(page, text) {
  // One input event per keystroke, as typing gives; time from the event to the next painted frame.
  const steps = [];
  for (let i = 1; i <= text.length; i += 1) {
    const value = text.slice(0, i);
    const r = await page.evaluate(
      (v) =>
        new Promise((resolve) => {
          const input = document.querySelector('input[type="search"]');
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          const t0 = performance.now();
          setter.call(input, v);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          const sync = performance.now() - t0;
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              resolve({ syncMs: sync, paintedMs: performance.now() - t0, rows: document.querySelectorAll('.cr-rowbtn').length }),
            ),
          );
        }),
      value,
    );
    steps.push({ value, ...r });
  }
  return steps;
}

async function scrollList(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const scroller = [...document.querySelectorAll('.app-model-list *')].find(
          (el) => el.scrollHeight > el.clientHeight + 10 && getComputedStyle(el).overflowY !== 'visible',
        );
        if (scroller === undefined) {
          resolve(null);
          return;
        }
        scroller.scrollTop = 0;
        const intervals = [];
        let last = performance.now();
        let frames = 0;
        const step = () => {
          const now = performance.now();
          intervals.push(now - last);
          last = now;
          scroller.scrollTop += 120;
          frames += 1;
          if (frames < 90 && scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight) requestAnimationFrame(step);
          else resolve({ scrollHeight: scroller.scrollHeight, intervals: intervals.slice(1) });
        };
        requestAnimationFrame(step);
      }),
  );
}

async function modelView(context, code, n, profileMarker, cdpOf) {
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
  });
  await page.goto(`${baseUrl}/designs/${code}?s5n=${n}${prod ? '&s5prod=1' : ''}`, { waitUntil: 'commit' });
  await page.waitForFunction(
    () => window.__s5?.marks.rows !== undefined && window.__s5?.marks.drawn !== undefined,
    null,
    { timeout: 300_000, polling: 200 },
  );
  // Settle: let the page go idle, then read what blocked the main thread up to now.
  await page.waitForTimeout(1500);
  const load = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const glb = performance.getEntriesByType('resource').find((r) => r.name.endsWith('/parts.glb'));
    const parts = performance.getEntriesByType('resource').find((r) => /\/parts$/.test(r.name));
    const lt = window.__s5.longTasks;
    return {
      rowsMs: +window.__s5.marks.rows.toFixed(0),
      drawnMs: +window.__s5.marks.drawn.toFixed(0),
      domContentLoadedMs: nav ? +nav.domContentLoadedEventEnd.toFixed(0) : null,
      partsReadEndMs: parts ? +parts.responseEnd.toFixed(0) : null,
      glbFetchStartMs: glb ? +glb.startTime.toFixed(0) : null,
      glbFetchEndMs: glb ? +glb.responseEnd.toFixed(0) : null,
      glbTransferBytes: glb ? glb.encodedBodySize : null,
      longTaskCount: lt.length,
      longTaskTotalMs: +lt.reduce((a, t) => a + t.duration, 0).toFixed(0),
      longestTaskMs: +Math.max(0, ...lt.map((t) => t.duration)).toFixed(0),
      longestTaskStartMs: lt.length ? +lt.reduce((a, t) => (t.duration > a.duration ? t : a)).start.toFixed(0) : null,
    };
  });
  const cdp = await cdpOf(page);
  await cdp.send('Performance.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const memory = {
    jsHeapUsedMb: Math.round(metrics.JSHeapUsedSize / 1048576),
    jsHeapTotalMb: Math.round(metrics.JSHeapTotalSize / 1048576),
    domNodes: metrics.Nodes,
    ...processMemory(profileMarker),
  };
  const selectedColour = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--part-selected').trim().toLowerCase(),
  );
  const result = { load, memory, consoleErrors };
  if (prod) {
    const code0 = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.cr-rowbtn')];
      return rows[Math.floor(rows.length / 2)].closest('tr').querySelector('td').textContent.trim();
    });
    const t0 = await page.evaluate((c) => {
      const row = [...document.querySelectorAll('.cr-rowbtn')].find((b) => b.closest('tr')?.textContent?.includes(c));
      const t = performance.now();
      row.click();
      return t;
    }, code0);
    result.selectFromList = {
      panelMs: +(await untilFrame(
        page,
        '(c) => { const a = document.querySelector(`aside[aria-label="Part ${c}"]`); return a !== null && !a.textContent.includes("Reading"); }',
        code0,
        t0,
      )).toFixed(1),
    };
    await clearSelection(page);
    result.find = await typeFind(page, 'Arm 5 cup');
    await page.evaluate(() => {
      const input = document.querySelector('input[type="search"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(500);
    const scrolled = await scrollList(page);
    result.scroll = scrolled === null ? null : { scrollHeight: scrolled.scrollHeight, frameInterval: stats(scrolled.intervals) };
    await page.close();
    return result;
  }
  result.orbitRest = await orbit(page);
  const partCodes = await page.evaluate(() => window.crafterViewerProbe.partNames());
  const middle = partCodes[Math.floor(partCodes.length / 2)];
  result.selectFromList = await selectFromList(page, middle, selectedColour);
  result.orbitSelected = await orbit(page);
  await clearSelection(page);
  // Pick targets: parts a person would click, the large ones on the outside (arms, shades, the
  // hub), then evenly spaced codes for the fixtures, until three were visible.
  result.picks = [];
  for (const target of await pickCandidates(page, partCodes)) {
    const pick = await pickByClick(page, target, selectedColour);
    result.picks.push(pick);
    if (pick.visible || pick.selected) await clearSelection(page);
    if (result.picks.filter((p) => p.visible).length >= 3) break;
  }
  // Hide the biggest layer that has a control (stone and metal in the chandelier), then measure again.
  const hideLabel = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button[aria-label^="Hide the "][aria-label$=" layer"]')];
    const sized = buttons.map((b) => ({ label: b.getAttribute('aria-label'), n: Number(/Hide the (\d+) parts/.exec(b.getAttribute('aria-label'))?.[1] ?? 1) }));
    sized.sort((a, b) => b.n - a.n);
    return sized[0]?.label ?? null;
  });
  if (hideLabel !== null) {
    const before = await page.evaluate(() => window.crafterViewerProbe.meshCount());
    const t0 = await page.evaluate((label) => {
      const t = performance.now();
      document.querySelector(`button[aria-label="${label}"]`).click();
      window.__s5.hideSync = performance.now() - t;
      return t;
    }, hideLabel);
    const hiddenMs = await untilFrame(page, '(b) => window.crafterViewerProbe.meshCount() < b', before, t0);
    const after = await page.evaluate(() => window.crafterViewerProbe.meshCount());
    result.hideLayer = {
      label: hideLabel,
      syncMs: +(await page.evaluate(() => window.__s5.hideSync)).toFixed(1),
      paintedMs: +hiddenMs.toFixed(1),
      meshesBefore: before,
      meshesAfter: after,
    };
    result.orbitLayerHidden = await orbit(page);
    const shown = (await page.evaluate(() => window.crafterViewerProbe.partNames())).filter((c) => partCodes.includes(c));
    result.selectFromListLayerHidden = await selectFromList(page, shown[Math.floor(shown.length / 3)], selectedColour);
    await clearSelection(page);
    result.pickLayerHidden = [];
    for (const target of await pickCandidates(page, shown)) {
      const pick = await pickByClick(page, target, selectedColour);
      result.pickLayerHidden.push(pick);
      if (pick.visible || pick.selected) await clearSelection(page);
      if (result.pickLayerHidden.filter((p) => p.visible).length >= 2) break;
    }
  }
  // The parts list: finding, then scrolling.
  result.find = await typeFind(page, 'Arm 5 cup');
  await typeFind(page, '').catch(() => null);
  await page.evaluate(() => {
    const input = document.querySelector('input[type="search"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(500);
  const scroll = await scrollList(page);
  result.scroll = scroll === null ? null : { scrollHeight: scroll.scrollHeight, frameInterval: stats(scroll.intervals) };
  await page.close();
  return result;
}

async function otherPages(context, code) {
  const page = await context.newPage();
  const out = {};
  const usable = async (url, condition) => {
    await page.goto(`${baseUrl}${url}`, { waitUntil: 'commit' });
    await page.waitForFunction(condition, null, { timeout: 300_000, polling: 'raf' });
    const atMs = await page.evaluate(() => performance.now());
    await page.waitForTimeout(800);
    const lt = await page.evaluate(() => window.__s5.longTasks);
    return {
      usableMs: Math.round(atMs),
      longestTaskMs: Math.round(Math.max(0, ...lt.map((t) => t.duration))),
      longTaskTotalMs: Math.round(lt.reduce((a, t) => a + t.duration, 0)),
      domNodes: await page.evaluate(() => document.getElementsByTagName('*').length),
    };
  };
  out.reconcile = await usable(
    `/designs/${code}/reconcile`,
    () => document.querySelector('a[href="#rc-unchanged"]') !== null && !document.body.textContent.includes('Reading the last import'),
  );
  out.cutList = await usable(
    `/designs/${code}/cut-list`,
    () => document.querySelector('table') !== null && !document.body.textContent.includes('Working out the cut list'),
  );
  out.print = await usable(`/designs/${code}/cut-list/print`, () => document.querySelector('section.clp-sheet') !== null);
  out.print.sheets = await page.evaluate(() => document.querySelectorAll('section.clp-sheet').length);
  await page.close();
  return out;
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = { browser: browser.version(), viewport, runs: [] };
for (const dpr of dprs) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr });
  await context.addInitScript(initScript);
  if (prod) {
    // The production build's minifier writes the token --viewer-seam: 0.5px as .5px, which the
    // viewer's token reader refuses ("The viewer cannot draw"). Found by this spike; served here
    // with that one value written back as 0.5px, so the rest can be measured.
    await context.route('**/assets/*.css', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace('--viewer-seam:.5px', '--viewer-seam:0.5px');
      await route.fulfill({ response, body });
    });
  }
  if (glbDir !== undefined) {
    await context.route('**/api/designs/*/parts.glb', async (route) => {
      const code = /designs\/([^/]+)\/parts\.glb/.exec(route.request().url())?.[1];
      const file = `${glbDir}/${code}.glb`;
      if (existsSync(file)) await route.fulfill({ path: file, contentType: 'model/gltf-binary' });
      else await route.continue();
    });
  }
  const cdpOf = (page) => context.newCDPSession(page);
  // The profile folder Playwright made for this browser, to find its processes in ps.
  const profileMarker = execFileSync('ps', ['-axo', 'command='], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n')
    .find((l) => l.includes('--user-data-dir') && l.includes('playwright'))
    ?.match(/--user-data-dir=(\S+)/)?.[1];
  const gpu = await (async () => {
    const page = await context.newPage();
    await page.goto(`${baseUrl}/`);
    const info = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      return { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown', dpr: window.devicePixelRatio };
    });
    await page.close();
    return info;
  })();
  console.log('dpr', dpr, 'renderer', gpu.renderer);
  for (const spec of specs) {
    const [code, nText] = spec.split(':');
    const n = Number(nText);
    // Warm-up load: modules into the browser's cache, as on a second visit.
    await modelView(context, code, n, profileMarker, cdpOf).catch((e) => console.log('warm-up failed', code, String(e)));
    for (let i = 0; i < loads; i += 1) {
      const started = Date.now();
      const r = await modelView(context, code, n, profileMarker, cdpOf);
      if (prod) console.log(`prod ${code} load ${i}: drawn ${r.load.drawnMs} ms, rows ${r.load.rowsMs} ms, longest task ${r.load.longestTaskMs} ms; panel ${r.selectFromList.panelMs} ms; find ${r.find.map((f) => Math.round(f.paintedMs)).join(',')}`);
      else console.log(`dpr ${dpr} ${code} load ${i}: drawn ${r.load.drawnMs} ms, rows ${r.load.rowsMs} ms, longest task ${r.load.longestTaskMs} ms; orbit ${r.orbitRest.meanRenderMs}/${r.orbitRest.p95RenderMs}/${r.orbitRest.maxRenderMs} ms, ${r.orbitRest.drawCallsPerFrame} calls; select ${r.selectFromList.paintedMs} ms; pick ${r.picks.map((p) => p.fromClickMs).join(',')} ms (${Date.now() - started} ms wall)`);
      results.runs.push({ dpr, renderer: gpu.renderer, code, parts: n, load: i, ...r });
      writeFileSync(outPath, JSON.stringify(results, null, 1));
    }
    if (dpr === dprs[0] && process.env.S5_SKIP_PAGES !== '1') {
      for (let i = 0; i < loads; i += 1) {
        const r = await otherPages(context, code);
        console.log(`${code} pages ${i}: ${JSON.stringify(r)}`);
        results.runs.push({ dpr, code, parts: n, pages: i, ...r });
        writeFileSync(outPath, JSON.stringify(results, null, 1));
      }
    }
  }
  await context.close();
}
await browser.close();
