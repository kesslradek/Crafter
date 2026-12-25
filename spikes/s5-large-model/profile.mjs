// Spike S5: what the main thread does during the slow moments of the model view, from Chrome's
// sampling CPU profiler (CDP Profiler), on the development web app (unbundled modules, so time
// can be attributed by source file). For one design: the page load until the model is drawn,
// selecting a part from the list, one keystroke in "Find a part", and hiding a layer.
// Self time is summed per bucket (React, three.js, three-mesh-bvh, the app's screens, the design
// system's components, garbage collection) and the heaviest functions are listed.
//
//   node spikes/s5-large-model/profile.mjs <out.json> <base url> <design code>:<part count>
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [, , outPath, baseUrl, spec] = process.argv;
const [code, nText] = spec.split(':');
const n = Number(nText);

const bucketOf = (url, name) => {
  if (name === '(garbage collector)') return 'gc';
  if (name === '(idle)') return 'idle';
  if (name === '(program)') return 'program (browser, not JS)';
  if (url.includes('react-dom') || url.includes('scheduler')) return 'react-dom';
  if (url.includes('/deps/react') || url.includes('jsx-dev-runtime')) return 'react';
  if (url.includes('@react-three_fiber')) return 'react-three-fiber';
  if (url.includes('three-mesh-bvh')) return 'three-mesh-bvh';
  if (url.includes('GLTFLoader')) return 'three GLTFLoader';
  if (url.includes('/deps/three')) return 'three.js';
  if (url.includes('/src/screens/model')) return 'app: model screen';
  if (url.includes('/src/viewer')) return 'app: viewer';
  if (url.includes('/src/')) return 'app: other';
  if (url.includes('packages/ui')) return 'design system components';
  if (url.includes('zod')) return 'zod';
  if (url.includes('tanstack')) return 'tanstack query';
  if (url === '') return 'native / unattributed';
  return 'other';
};

function summarise(profile) {
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const self = new Map();
  const dt = profile.timeDeltas;
  for (let i = 0; i < profile.samples.length; i += 1) {
    const id = profile.samples[i];
    self.set(id, (self.get(id) ?? 0) + (dt[i] ?? 0) / 1000);
  }
  const buckets = {};
  const fns = {};
  for (const [id, ms] of self) {
    const { callFrame } = byId.get(id);
    const b = bucketOf(callFrame.url, callFrame.functionName);
    buckets[b] = (buckets[b] ?? 0) + ms;
    const key = `${callFrame.functionName || '(anonymous)'} ${callFrame.url.split('/').pop()?.split('?')[0]}:${callFrame.lineNumber + 1}`;
    fns[key] = (fns[key] ?? 0) + ms;
  }
  const round = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v)]));
  return {
    buckets: round(buckets),
    topFunctions: Object.fromEntries(Object.entries(round(fns)).slice(0, 15)),
  };
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
const out = { code, parts: n };
const profiled = async (name, action) => {
  await cdp.send('Profiler.start');
  const started = Date.now();
  await action();
  const wallMs = Date.now() - started;
  const { profile } = await cdp.send('Profiler.stop');
  out[name] = { wallMs, ...summarise(profile) };
  console.log(name, JSON.stringify(out[name]));
};
// Warm the module cache first.
await page.goto(`${baseUrl}/designs/${code}`);
await page.waitForFunction((count) => window.crafterViewerProbe?.meshCount() >= count, n, { timeout: 300_000 });
await page.goto(`${baseUrl}/designs`);
await profiled('load', async () => {
  await page.goto(`${baseUrl}/designs/${code}`, { waitUntil: 'commit' });
  await page.waitForFunction((count) => window.crafterViewerProbe?.meshCount() >= count, n, { timeout: 300_000, polling: 100 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
});
await page.waitForTimeout(1000);
const middle = await page.evaluate(() => {
  const names = window.crafterViewerProbe.partNames();
  return names[Math.floor(names.length / 2)];
});
await profiled('selectFromList', async () => {
  await page.evaluate((c) => {
    [...document.querySelectorAll('.cr-rowbtn')].find((b) => b.closest('tr')?.textContent?.includes(c)).click();
  }, middle);
  await page.waitForFunction((c) => {
    const a = document.querySelector(`aside[aria-label="Part ${c}"]`);
    return a !== null && !a.textContent.includes('Reading');
  }, middle);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
});
await page.getByRole('button', { name: 'Clear selection' }).click();
await page.waitForTimeout(500);
await profiled('findKeystroke', async () => {
  await page.evaluate(() => {
    const input = document.querySelector('input[type="search"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'A');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
});
await page.evaluate(() => {
  const input = document.querySelector('input[type="search"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '');
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(500);
await profiled('hideLayer', async () => {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button[aria-label^="Hide the "][aria-label$=" layer"]')].sort(
      (x, y) => Number(/(\d+) parts/.exec(y.getAttribute('aria-label'))?.[1] ?? 1) - Number(/(\d+) parts/.exec(x.getAttribute('aria-label'))?.[1] ?? 1),
    )[0];
    b.click();
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
});
writeFileSync(outPath, JSON.stringify(out, null, 1));
await browser.close();
