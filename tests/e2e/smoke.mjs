// Browser smoke test against the production build, served at /hush3.2/.
// Run with `pnpm test:e2e` after `pnpm build`. Covers what unit tests can't:
// full screen in and out (desktop and touch), keyboard focus in Settings,
// and radio station switching with a station that refuses CORS.
//
// No real radio or weather traffic: stations are served from a local audio
// file, and Open-Meteo is answered locally.
import { chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const PORT = 4317;
const BASE = `http://localhost:${PORT}/hush3.2/`;
const STATIONS = [
  'https://ice2.somafm.com/groovesalad-128-mp3',
  'https://ice2.somafm.com/dronezone-128-mp3',
  'https://ice2.somafm.com/fluid-128-mp3',
];
const AUDIO = readFileSync(new URL('../../public/assets/music/vinyl-loop-01.wav', import.meta.url));

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const stopServer = () => { try { server.kill(); } catch { /* already gone */ } };
process.on('exit', stopServer);

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('preview server did not start');
}

const browser = await chromium.launch({
  executablePath: process.env.HUSH_CHROME || undefined,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});

async function openPage(contextOptions = {}, init) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...contextOptions });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: { current: { weather_code: 0 } } }));
  await page.addInitScript(init || (() => {}));
  await page.goto(BASE);
  // Optional interaction-only run on software renderers. Leave normal runs intact.
  if (process.env.PASSES === 'off') await page.evaluate(() => {
    const h = window.__hush;
    for (const k of ['bloom','contactShadows','atmosphere','lightWrap','materialResponse','reflections','colourGrade','lensTreatment','depthPolish']) h.gfx[k] = false;
  });
  await page.waitForSelector('#init.hide', { state: 'attached', timeout: 60000 });
  return { page, context, errors };
}

const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); }
  catch (e) { results.push(['FAIL', name, e.message]); }
}

await waitForServer();

await check('Settings: hidden menu is not focusable, Esc returns focus', async () => {
  const { page, context, errors } = await openPage();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.getElementById('wmUi').contains(document.activeElement)), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'wm');
  await page.keyboard.press('Enter');
  assert.equal(await page.$eval('#wmUi', (e) => e.classList.contains('show') && !e.inert), true);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.getElementById('wmUi').contains(document.activeElement)), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('#wmUi', (e) => e.classList.contains('show')), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'wm');
  assert.deepEqual(errors, []);
  await context.close();
});

await check('Desktop: full screen refused by the browser keeps the controls', async () => {
  const { page, context } = await openPage({}, () => {
    Element.prototype.requestFullscreen = function () { return Promise.reject(new Error('denied')); };
  });
  await page.keyboard.press('f');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.body.classList.contains('hush-fullscreen')), false);
  await context.close();
});

await check('Touch (no full-screen API): tap shows Exit, Exit brings the controls back', async () => {
  const { page, context } = await openPage({ ...devices['iPhone 13'] }, () => {
    delete Element.prototype.requestFullscreen;
    delete Document.prototype.exitFullscreen;
  });
  await page.$eval('#fullscreenToggle', (e) => e.click());
  assert.equal(await page.evaluate(() => document.body.classList.contains('hush-fullscreen')), true);
  await page.touchscreen.tap(200, 200);
  await page.waitForFunction(() => document.getElementById('fsExit').classList.contains('show'), null, { timeout: 10000, polling: 100 });
  await page.$eval('#fsExit', (e) => e.click()); // the button auto-hides after a few seconds; slow headless frames can outrun a real tap
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.body.classList.contains('hush-fullscreen')), false);
  assert.equal(await page.isVisible('#hud'), true);
  await context.close();
});

await check('Radio: a station without CORS is retried plain, a dead one says so', async () => {
  const { page, context, errors } = await openPage();
  const hits = { 0: [], 1: [], 2: [] };
  const audio = { status: 200, contentType: 'audio/wav', body: AUDIO, headers: { 'Access-Control-Allow-Origin': '*' } };
  const mode = (r) => (r.request().headers().origin ? 'cors' : 'plain');
  // Station 1 plays. Station 2 refuses the CORS request (as a stream without
  // CORS headers would) but plays without it. Station 3 is down.
  await page.route('https://ice2.somafm.com/**', (r) => {
    const i = STATIONS.indexOf(r.request().url());
    const m = mode(r);
    hits[i]?.push(m);
    if (i === 0 || (i === 1 && m === 'plain')) return r.fulfill(audio);
    return r.abort('accessdenied');
  });
  const click = (sel) => page.$eval(sel, (e) => e.click());
  await click('[data-source="radio"]');
  if (!(await page.$eval('#musicPow', (e) => e.classList.contains('on')))) await click('#musicPow');
  await page.waitForTimeout(1500);
  assert.ok(hits[0].length >= 1, 'station 1 requested');
  await click('#musicNext');                       // to a station that refuses CORS
  for (let i = 0; i < 40 && !hits[1].includes('plain'); i++) await page.waitForTimeout(250);
  assert.ok(hits[1].includes('cors'), `tried with CORS first (${JSON.stringify(hits)})`);
  assert.ok(hits[1].includes('plain'), `then retried without CORS (${hits[1]})`);
  assert.equal(await page.$eval('#label', (e) => /UNAVAILABLE/.test(e.textContent)), false);
  await click('#musicNext');                       // to a station that is down
  const logs = [];
  page.on('console', (m) => logs.push(m.text()));
  await page.waitForFunction(() => /UNAVAILABLE/.test(document.getElementById('label')?.textContent || ''), null, { timeout: 20000, polling: 250 })
    .catch(async () => { throw new Error(`no UNAVAILABLE label: ${JSON.stringify(hits)} ${await page.$eval('#label', (e) => e.textContent)} ${logs.join(' | ')}`); });
  assert.deepEqual(errors, []);
  await context.close();
});

await check('Immersion: every rare event, strikes, trains, glass, debug panel and room sounds run without errors', async () => {
  const { page, context, errors } = await openPage();
  const click = (sel) => page.$eval(sel, (e) => e.click());
  // Start audio from a real control, then switch things so the object sounds fire
  await click('#musicPow');
  await page.evaluate(() => {
    const H = window.__hush;
    H.state.weatherLive = false;
    H.state.weather.thunderstorm = true;
    H.state.winOpen = true; H.state.tvOn = false; H.state.lampOn = false;
    H.updateUiState();
    H.env.strike({ km: 1.5 }); H.env.strike({ km: 12 });
    H.env.spawnTrain({ dir: 1 }); H.env.spawnTrain({ dir: -1 });
    H.glassDebug('soak');
    for (const n of ['blackout', 'shootingStar', 'neighbour', 'trainHold', 'maintenance', 'billboardOff', 'ventBurst', 'farStorm']) H.events.start(n, { force: true });
    H.envDebug.hourOverride = 3;
    H.envDebug.showCityLife = true;
  });
  await page.waitForTimeout(4000);
  // Debug mode and the environment panel
  await page.keyboard.press('Control+Shift+G');
  await page.waitForFunction(() => window.__hush.gfx.debug, null, { timeout: 30000 });
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('e');
  await page.waitForSelector('#env-panel', { timeout: 30000 });
  await page.$eval('#env-panel [data-k="ev:shootingStar"]', (e) => e.click());
  await page.waitForTimeout(2000);
  const st = await page.evaluate(() => ({ events: window.__hush.events.active.length, audio: !!window.__hush.audio()?.roomBus }));
  assert.ok(st.events >= 1, 'events active');
  assert.ok(st.audio, 'audio graph with the room bus is running');
  assert.deepEqual(errors, []);
  await context.close();
});

await check('Traffic plays without a room oscillator and the train loop stops on disable', async () => {
  const { page, context, errors } = await openPage({}, () => {
    const proto = AudioContext.prototype;
    const osc = proto.createOscillator, media = proto.createMediaElementSource, source = proto.createBufferSource;
    window.testAudio = { oscillators: 0, loops: [] };
    proto.createOscillator = function () { window.testAudio.oscillators++; return osc.call(this); };
    proto.createMediaElementSource = function (el) {
      if (el.src.endsWith('/traffic.mp3')) window.testAudio.traffic = el;
      return media.call(this, el);
    };
    proto.createBufferSource = function () {
      const n = source.call(this);
      const start = n.start.bind(n);
      n.start = (...args) => {
        if (n.loop) {
          window.testAudio.loops.push(n);
          n.addEventListener('ended', () => n.finished = true);
        }
        return start(...args);
      };
      return n;
    };
  });
  await page.evaluate(() => {
    const h = window.__hush;
    h.state.weatherLive = false;
    h.state.weather = { rain: false, snow: false, thunderstorm: false };
    h.state.musicOn = false;
    h.state.tvOn = true;
    h.envDebug.hourOverride = 3;
    h.updateUiState();
  });
  await page.$eval('#winToggle', el => el.click());
  await page.waitForFunction(() => window.testAudio.traffic?.currentTime > 0.2, null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.testAudio.oscillators), 0);
  await page.evaluate(() => window.__hush.env.spawnTrain({ dir: 1 }));
  await page.waitForFunction(() => window.testAudio.loops.some(n => !n.finished));
  await page.$eval('[data-fx="trains"]', el => el.click());
  await page.waitForFunction(() => !window.__hush.env.trains.length && window.testAudio.loops.every(n => n.finished));
  assert.deepEqual(errors, []);
  await context.close();
});

await check('Harper Vale: saved display options and premiere opt-out', async () => {
  const { page, context, errors } = await openPage();
  const initial = await page.evaluate(() => {
    const click = s => document.querySelector(s).click();
    click('[data-fx="lowPower"]');
    click('[data-fx="dimIdle"]');
    click('[data-time="night"]');
    click('[data-tvch="0"]');
    return JSON.parse(localStorage.getItem('hush.fx.v1')).lowPower;
  });
  assert.equal(initial,true);
  await page.reload();
  await page.waitForSelector('#init.hide', {state:'attached',timeout:60000});
  const saved = await page.evaluate(() => {
    const { state, events } = window.__hush;
    events.start('premiere',{force:true}).t=18;
    return [state.tvCh,state.timeMode,...['lowPower','dimIdle'].map(k =>
      document.querySelector('[data-fx="'+k+'"]').classList.contains('on'))];
  });
  assert.deepEqual(saved,[0,'night',true,true]);
  await page.waitForFunction(()=>window.__hush.broadcast.tv===8);
  await page.$eval('[data-fx="premiere"]',el=>el.click());
  await page.waitForFunction(()=>!window.__hush.broadcast.premiere);
  assert.deepEqual(errors,[]);
  await context.close();
});

await check('Vesper: lazy tape, caption seek, volume and channel exit', async () => {
  const {page,context,errors}=await openPage();
  try {
    assert.equal(await page.$eval('#vesperTape',v=>v.src),'');
    if (!await page.$eval('#vesperTape',v=>v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'))) return;
    await page.mouse.click(925,401);
    await page.click('#tvUi [data-tvch="3"]');
    await page.waitForFunction(()=>window.__hush.broadcast.tape?.currentTime>.1);
    await page.$eval('#vesperTape',v=>{v.currentTime=26.5;});
    await page.waitForFunction(()=>document.querySelector('#tvCaption').textContent.includes('invisible'));
    await page.click('#tvCC');
    assert.equal(await page.textContent('#tvCaption'),'');
    await page.$eval('#tvUi [data-vol="tv"]',el=>{el.value=0;el.dispatchEvent(new Event('input'));});
    await page.waitForFunction(()=>window.__hush.audio().tvBus.gain.value===0);
    await page.click('#tvUi [data-tvch="0"]');
    assert.equal(await page.$eval('#vesperTape',v=>v.paused),true);
    assert.deepEqual(errors,[]);
  } finally { await context.close(); }
});

await check('Vesper: retry a lost tape and clear controls on power off', async () => {
  const {page,context,errors}=await openPage({viewport:{width:844,height:390}});
  try {
    if (!await page.$eval('#vesperTape',v=>v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'))) return;
    await page.route('**/vesper.mp4*',route=>route.abort(),{times:1});
    await page.mouse.click(620,218);
    await page.click('#tvUi [data-tvch="3"]');
    await page.waitForFunction(()=>!!document.getElementById('vesperTape').error);
    await page.click('#interview');
    await page.waitForFunction(()=>window.__hush.broadcast.tape?.currentTime>.1);
    await page.click('#tvPow');
    assert.equal(await page.isVisible('#vesperControls'),false);
    assert.equal(await page.locator('#tvUi [data-tvch].on').count(),0);
    await page.$eval('[data-action="tv-off"]',el=>el.click());
    await page.waitForFunction(()=>window.__hush.broadcast.tape?.currentTime>.1);
    assert.equal(await page.$eval('#vesperTape',v=>v.muted),false);
    assert.deepEqual(errors,[]);
  } finally { await context.close(); }
});

await check('Vesper: on-demand premiere leaves music and natural cooldown alone', async () => {
  const { page, context, errors } = await openPage();
  const result = await page.evaluate(() => {
    const {state,events,replay} = window.__hush;
    const button = document.querySelector('#wmUi [data-replay]');
    const music = state.musicOn;
    const cooldown = events.cooldownUntil.premiere;
    button.click();
    const started = !!replay.current;
    button.click();
    return [started,!replay.current,state.tvCh,state.tvOn,music===state.musicOn,
      cooldown===events.cooldownUntil.premiere];
  });
  assert.deepEqual(result,[true,true,3,true,true,true]);
  assert.deepEqual(errors,[]);
  await context.close();
});

await check('Christmas: the lights editor keeps M, F and Esc, and a billboard clip plays', async () => {
  const { page, context, errors } = await openPage({}, () => {
    localStorage.setItem('hush.christmas.v1', JSON.stringify({ season: 'Christmas 1985' }));
    window.__clips = [];
    const make = document.createElement.bind(document);
    document.createElement = (tag, ...a) => {
      const el = make(tag, ...a);
      if (String(tag).toLowerCase() === 'video') window.__clips.push(el);
      return el;
    };
  });
  await page.keyboard.press('m');
  await page.evaluate(() => document.querySelector('#lightEditor').click());
  await page.locator('[data-group="3"]').focus();
  await page.keyboard.press('m');
  await page.keyboard.press('f');
  const open = () => page.evaluate(() => [document.querySelector('#christmasPanel').open,
    !document.getElementById('wmUi').inert, document.body.classList.contains('hush-fullscreen')]);
  assert.deepEqual(await open(), [true, true, false]);
  await page.keyboard.press('Escape');
  assert.deepEqual(await open(), [false, true, false]);
  await page.keyboard.press('Escape');
  assert.deepEqual(await open(), [false, false, false]);
  // The tower's Harper Vale spot opens the December campaign once its poster is up.
  await page.evaluate(() => { window.__hush.env.time = 20; });
  await page.waitForFunction(() => window.__clips.some((v) => /vale\.mp4$/.test(v.src) && v.readyState >= 2),
    null, { timeout: 90000 });
  assert.deepEqual(errors, []);
  await context.close();
});

await check('Mastering is reversible, persists and keeps focus controls semantic', async () => {
  const { page, context, errors } = await openPage();
  await page.keyboard.press('m');
  const control = page.locator('[data-fx="mastering"]');
  assert.equal(await control.getAttribute('aria-pressed'), 'true');
  await control.click();
  assert.equal(await control.getAttribute('aria-pressed'), 'false');
  await page.waitForFunction(() => !window.__hush.gfx.mastering);
  await page.reload();
  await page.waitForSelector('#init.hide', {state:'attached'});
  await page.keyboard.press('m');
  assert.equal(await control.getAttribute('aria-pressed'), 'false');
  await control.click();
  await page.waitForFunction(() => window.__hush.gfx.mastering);
  assert.equal(await page.locator('#musicPlay').evaluate(el=>el.tagName),'BUTTON');
  const detail = page.locator('[data-fx="cinematicDetail"]');
  assert.equal(await detail.getAttribute('aria-pressed'),'true');
  await detail.click();
  await page.waitForFunction(() => !window.__hush.fxSettings.cinematicDetail);
  await page.reload();
  await page.waitForSelector('#init.hide',{state:'attached'});
  await page.keyboard.press('m');
  assert.equal(await detail.getAttribute('aria-pressed'),'false');
  await detail.click();
  await page.waitForFunction(() => window.__hush.fxSettings.cinematicDetail);
  assert.deepEqual(errors,[]);
  await context.close();
});

await browser.close();
stopServer();
for (const r of results) console.log(r.join(' · '));
if (results.some((r) => r[0] === 'FAIL')) process.exit(1);
