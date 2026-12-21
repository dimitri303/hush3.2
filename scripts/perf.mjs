// Render-cost measurement and reference screenshots, against the production build.
// Run `pnpm build` first, then: node scripts/perf.mjs <label> [seconds-per-scene]
//
// For each scene (fixed time of day, weather, window, lamp, TV) and each render
// quality (720p, 900p, 1080p) it records the measured render work per frame
// (performance.now() around render(), the same figure adaptive quality uses),
// with adaptive quality off and the frame cap at 60 so more frames are sampled.
// Math.random is seeded so particle layouts match between runs.
// Results go to perf-out/<label>.json and screenshots to perf-out/<label>/.
//
// Numbers are only comparable between runs on the same machine. A cloud
// container without a GPU rasterises on the CPU, so its absolute figures are
// far higher than a Mac's; use them for before/after ratios only.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const label = process.argv[2] || 'run';
const secs = Number(process.argv[3] || 8);
const PORT = Number(process.env.PERF_PORT || 4318);
const BASE = `http://localhost:${PORT}/hush3.2/`;
const OUT = new URL(`../perf-out/${label}/`, import.meta.url);
mkdirSync(OUT, { recursive: true });

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch {} });
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE)).ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 500));
}

const SCENES = {
  'night-clear': { timeMode: 'night', weather: {}, winOpen: false, lampOn: true, tvOn: true },
  'christmas-night': { timeMode: 'night', weather: { snow: true }, winOpen: false, lampOn: true, tvOn: true, christmas: true, videoSigns: true },
  'billboards-on': { timeMode: 'night', weather: {}, winOpen: false, lampOn: true, tvOn: true, videoSigns: true },
  'billboards-off': { timeMode: 'night', weather: {}, winOpen: false, lampOn: true, tvOn: true, videoSigns: false },
  'night-rain-closed': { timeMode: 'night', weather: { rain: true }, winOpen: false, lampOn: true, tvOn: true },
  'night-storm-open': { timeMode: 'night', weather: { thunderstorm: true }, winOpen: true, lampOn: true, tvOn: true },
  'night-clear-lamp-off': { timeMode: 'night', weather: {}, winOpen: false, lampOn: false, tvOn: false },
  'night-snow-closed': { timeMode: 'night', weather: { snow: true }, winOpen: false, lampOn: true, tvOn: true },
  'sunset-clear': { timeMode: 'sunset', weather: {}, winOpen: false, lampOn: true, tvOn: true },
  'day-rain': { timeMode: 'day', weather: { rain: true }, winOpen: false, lampOn: false, tvOn: true },
};
const only = process.env.SCENES ? process.env.SCENES.split(',') : null;
const mastering = process.env.MASTERING !== 'off';
const cinematicDetail = process.env.DETAIL !== 'off';
const fpsCap = process.env.FPS === '30' ? 30 : 60;
// PASSES=off turns the nine post passes off, so the cost of scene drawing
// (where this work adds code) is not hidden by their CPU blur in a GPU-less container.
const passesOff = process.env.PASSES === 'off';
const QUALITIES = (process.env.QUALITIES || '720p,900p,1080p').split(',');

const browser = await chromium.launch({
  executablePath: process.env.HUSH_CHROME || undefined,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', ...(process.env.HUSH_ARGS ? process.env.HUSH_ARGS.split(' ') : [])],
});
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Performance.enable');
const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.filter(m => ['JSHeapUsedSize','JSHeapTotalSize','Nodes','TaskDuration'].includes(m.name)).map(m => [m.name,m.value]));
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: { current: { weather_code: 61 } } }));
await page.route('https://ice*.somafm.com/**', (r) => r.abort());
await page.addInitScript(({ mastering, cinematicDetail, fpsCap }) => {
  // Seeded random so rain, lights and cars start the same way every run
  // Keep the environment seed stable too, including builds based on a808609.
  const now = Date.now.bind(Date), epoch = now();
  Date.now = () => 1797724800000 + (now() - epoch);
  let s = 1234567;
  Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  localStorage.setItem('hush.weatherLive', '0');
  localStorage.setItem('hush.fpsCap', String(fpsCap));
  if (!localStorage.getItem('hush.fx.v1')) localStorage.setItem('hush.fx.v1', JSON.stringify({ mastering, cinematicDetail }));
}, { mastering, cinematicDetail, fpsCap });
await page.goto(BASE);
await page.waitForSelector('#init.hide', { state: 'attached', timeout: 90000 });
await page.waitForTimeout(5000);

const results = {};
for (const [name, sc] of Object.entries(SCENES)) {
  if (only && !only.includes(name)) continue;
  for (const q of QUALITIES) {
    // The season is read at startup. Explicitly install the per-scene options
    // before the next load instead of relying on the user's existing settings.
    await page.evaluate(({ sc, mastering, cinematicDetail }) => {
      localStorage.setItem('hush.christmas.v1', JSON.stringify({ season: sc.christmas ? 'Christmas 1985' : 'Original' }));
      localStorage.setItem('hush.fx.v1', JSON.stringify({ mastering, cinematicDetail, videoSigns: sc.videoSigns !== false, rareEvents: false }));
    }, { sc, mastering, cinematicDetail });
    await page.reload();
    await page.waitForSelector('#init.hide', { state: 'attached', timeout: 90000 });
    await page.evaluate(({ sc, q, passesOff, fpsCap }) => {
      const h = window.__hush;
      const st = h.state;
      st.weatherLive = false;
      st.timeMode = sc.timeMode; st.timeCycle = false;
      for (const k of Object.keys(st.weather)) st.weather[k] = !!sc.weather[k];
      st.winOpen = sc.winOpen; st.lampOn = sc.lampOn; st.tvOn = sc.tvOn;
      if (!h.probe) throw new Error('Benchmark requires the instrumentation in a808609 or later');
      h.gfx.adaptiveQuality = false;
      h.gfx.supersampling = false;
      if (passesOff) for (const k of ['bloom', 'contactShadows', 'atmosphere', 'lightWrap', 'materialResponse', 'reflections', 'colourGrade', 'lensTreatment', 'depthPolish']) h.gfx[k] = false;
      h.gfx.fpsCap = fpsCap;
      st.setQualityMode(q);
      h.updateUiState();
    }, { sc, q, passesOff, fpsCap });
    await page.waitForTimeout(4000); // window and lamp animations settle
    await page.evaluate(() => { const p = window.__hush.probe; p.work.length = 0; p.frames = 0; p.totalWork = 0; p.started = performance.now(); p.on = true; });
    // Sample heap, actual playing signs and elapsed frames periodically.
    // Heap is not GPU memory; use Chrome tracing separately for compositor cost.
    const samples = [];
    const start = Date.now();
    do {
      await page.waitForTimeout(Math.min(15000, Math.max(1, secs * 1000 - (Date.now() - start))));
      samples.push({ elapsed: (Date.now() - start) / 1000, ...await metrics(),
        signs: await page.evaluate(() => window.__hush.signStats?.() ?? null) });
    } while (Date.now() - start < secs * 1000);
    const {work, elapsed, size, frames, totalWork} = await page.evaluate(() => {
      const p = window.__hush.probe;
      p.on = false;
      return { work: p.work.slice(), elapsed: (performance.now() - p.started) / 1000,
        size: p.size ?? null, frames: p.frames || p.work.length, totalWork: p.totalWork };
    });
    if (!work.length) throw new Error('No frames rendered');
    work.sort((a, b) => a - b);
    const pct = (p) => work[Math.min(work.length - 1, Math.floor(work.length * p))];
    const mean = totalWork / Math.max(1, frames);
    results[`${name}@${q}`] = { size, elapsed, frames, fps: +(frames / elapsed).toFixed(1), mean: +mean.toFixed(2), p50: +pct(0.5).toFixed(2), p95: +pct(0.95).toFixed(2), p99: +pct(0.99).toFixed(2), percentileSampleFrames: work.length, samples };
    console.log(name, q, JSON.stringify(results[`${name}@${q}`]));
    await page.screenshot({ path: new URL(`${name}-${q}.png`, OUT).pathname });
  }
}
writeFileSync(new URL(`../perf-out/${label}.json`, import.meta.url), JSON.stringify({ label, secs, passesOff, mastering, cinematicDetail, fpsCap, results, errors }, null, 2));
if (errors.length) console.log('page errors:', errors);
await browser.close();
process.exit(errors.length ? 1 : 0);
