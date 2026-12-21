import test from 'node:test';
import assert from 'node:assert/strict';
import { FOLEY } from '../src/audio/foley.js';
import { createCitySoundTracker, citySpatial } from '../src/audio/city-sound.js';
import { advanceFlightTraffic } from '../src/scene/flight-traffic.js';

const mockPlayback = () => {
  const log = [];
  let playing = false;
  return {log, isPlaying: () => playing,
    start(cue, spatial) { playing = true; log.push(['start', cue, spatial]); return true; },
    update(spatial) { log.push(['update', spatial]); },
    stop() { playing = false; log.push(['stop']); }};
};

test('no city sound without a visual source; a passing car drives pan and ends when removed', () => {
  const clock = createCitySoundTracker(() => 0), playback = mockPlayback();
  const frame = (now, flights = []) => clock.tick({now, enabled: true, flights}, playback);
  frame(0); frame(120);
  assert.equal(playback.log.length, 0);
  const car = {x: 0.42, dir: 1, spd: 0.02, size: 2};
  frame(121, [car]);
  assert.equal(playback.log[0][1].kind, 'flight');
  assert.ok(playback.log[0][2].pan < 0);
  car.x = 0.5; frame(122, [car]);
  assert.equal(playback.log.at(-1)[1].pan, 0);
  car.x = 0.57; frame(123, [car]);
  assert.ok(playback.log.at(-1)[1].pan > 0);
  frame(124);
  assert.equal(playback.log.at(-1)[0], 'stop');
  frame(999, [car]); // same source is never repeated
  assert.equal(playback.log.filter(e => e[0] === 'start').length, 1);
});

test('response siren follows the actual street beacon, takes priority, and stops on disable', () => {
  const clock = createCitySoundTracker(() => 0), playback = mockPlayback();
  clock.tick({now: 0, enabled: true}, playback);
  const car = {x: 0.42, dir: 1, spd: 0.02, size: 2};
  clock.tick({now: 40, enabled: true, flights: [car]}, playback);
  const response = {t: 1.2, dur: 20};
  clock.tick({now: 41, enabled: true, flights: [car], response}, playback);
  assert.equal(playback.log.at(-2)[0], 'stop');
  assert.equal(playback.log.at(-1)[1].kind, 'response');
  response.t = 10;
  clock.tick({now: 50, enabled: true, response}, playback);
  assert.equal(playback.log.at(-1)[1].pan, 0);
  clock.tick({now: 51, enabled: false, response}, playback);
  assert.equal(playback.log.at(-1)[0], 'stop');
  clock.tick({now: 52, enabled: true, response}, playback);
  assert.equal(playback.log.filter(x=>x[0]==='start').length, 2);
});

test('consecutive flying vehicles vary the recording and distance is bounded', () => {
  const clock = createCitySoundTracker(() => 0), playback = mockPlayback();
  clock.tick({now: 0, enabled: true}, playback);
  const a = {x: 0.42, dir: 1, spd: 0.02, size: 1.1};
  clock.tick({now: 40, enabled: true, flights: [a]}, playback);
  clock.tick({now: 50, enabled: true}, playback);
  const b = {x: 0.58, dir: -1, spd: 0.02, size: 2.3};
  clock.tick({now: 100, enabled: true, flights: [b]}, playback);
  const [first, second] = playback.log.filter(x=>x[0]==='start').map(x=>x[1]);
  assert.notEqual(first.key, second.key);
  assert.ok(second.near > first.near && second.near <= 0.66);
  a.x = b.x = 0.5;
  assert.ok(citySpatial(second).gain > citySpatial(first).gain);
  assert.ok(citySpatial(second).gain < 0.6);
});

test('street tyre pass follows shared street traffic and stops as the pass ends', () => {
  const tracker = createCitySoundTracker(() => 0), playback = mockPlayback();
  tracker.tick({now: 0, enabled: true}, playback);
  const pass = {p: 0.2, x: 0.37, dir: 1, speed: 0.2};
  tracker.tick({now: 31, enabled: true, passes: [pass]}, playback);
  assert.equal(playback.log.at(-1)[1].key, 'streetPass');
  tracker.tick({now: 32, enabled: true, passes: []}, playback);
  assert.equal(playback.log.at(-1)[0], 'stop');
});

test('the loudest part of the tyre pass meets the middle of the light sweep', () => {
  for (const speed of [0.1, 0.17, 0.25]) {
    const tracker = createCitySoundTracker(() => 0), playback = mockPlayback();
    tracker.tick({now: 0, enabled: true}, playback);
    const pass = {p: 0, x: 0.4, dir: 1, speed};
    for (let now = 31; !playback.log.length && pass.p < 1; now += 0.1) {
      pass.p += speed * 0.1;
      tracker.tick({now, enabled: true, passes: [pass]}, playback);
    }
    const cue = playback.log[0][1];
    // Seconds into the recording when the sweep is at its brightest
    const at = (0.5 - cue.begin) / (cue.end - cue.begin) * cue.duration;
    assert.ok(Math.abs(at - 0.27 * cue.duration) < 0.3, `speed ${speed}: peak at ${at.toFixed(2)}s`);
    assert.ok(cue.rate >= 0.9 && cue.rate <= 1.2);
  }
});

test('sirens play close to their recorded pitch whatever the event length', () => {
  for (const dur of [16, 24]) for (const r of [0, 0.99]) {
    const tracker = createCitySoundTracker(() => r), playback = mockPlayback();
    tracker.tick({now: 0, enabled: true, response: {t: 1, dur}}, playback);
    const cue = playback.log.find(x => x[0] === 'start')[1];
    assert.ok(cue.rate >= 0.94 && cue.rate <= 1.06, `rate ${cue.rate}`);
    assert.ok(cue.end <= 0.96 && cue.end > cue.begin);
  }
});

test('flight movement advances once in shared simulation and disabling clears it', () => {
  const env = {airCars:[], nextAirCar:0};
  advanceFlightTraffic(env, 0.1, true, () => 0);
  assert.equal(env.airCars.length, 1);
  const x = env.airCars[0].x;
  advanceFlightTraffic(env, 0.1, true, () => 0);
  assert.ok(env.airCars[0].x > x);
  advanceFlightTraffic(env, 0.1, false, () => 0);
  assert.equal(env.airCars.length, 0);
});

test('all twelve assets are unique, with conservative gain and spatial positions', () => {
  assert.equal(Object.keys(FOLEY).length, 12);
  assert.equal(new Set(Object.values(FOLEY).map(v => v[0])).size, 12);
  for (const [, gain, pan] of Object.values(FOLEY)) {
    assert.ok(gain > 0 && gain < 0.5);
    assert.ok(Math.abs(pan) <= 1);
  }
});

test('samples decode once, route to the chosen bus, replace a group and clean up', async () => {
  const { createFoley } = await import('../src/audio/foley.js');
  const oldFetch = globalThis.fetch;
  const sources = [];
  const param = () => ({ value: 0, cancelScheduledValues() {}, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = () => ({ target: null, connect(n) { this.target = n; }, disconnect() { this.target = null; } });
  const ctx = {
    state: 'running', currentTime: 1,
    decodeAudioData: async () => ({ duration: 2 }),
    createGain: () => ({ ...node(), gain: param() }),
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param() }),
    createStereoPanner: () => ({ ...node(), pan: param() }),
    createBufferSource() {
      const src = { ...node(), playbackRate: param(), start() {}, stop() { this.stopped = true; } };
      sources.push(src); return src;
    },
  };
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
  try {
    const samples = createFoley(ctx);
    await samples.loading;
    const room = {}, outside = {};
    assert.equal(samples.play('windowOpen', room, {group: 'window'}), true);
    assert.equal(sources[0].target.target.target, room);
    assert.equal(samples.play('windowClose', room, {group: 'window'}), true);
    assert.equal(sources[0].stopped, true);
    sources[0].onended();
    assert.equal(samples.isPlaying('window'), true);
    assert.equal(samples.play('siren', outside, {group: 'city', spatial:{gain:0.2,pan:-0.3,cutoff:1000},rate:0.8}), true);
    assert.equal(sources[2].target.target.target.target, outside);
    assert.equal(sources[2].playbackRate.value,0.8);
    samples.updateSpatial('city',{gain:0.3,pan:0.2,cutoff:1400});
    samples.stop('city');
    assert.equal(sources[2].stopped, true);
    assert.equal(samples.isPlaying('city'), false);
    ctx.state = 'suspended';
    assert.equal(samples.play('lamp', room), false);
  } finally { globalThis.fetch = oldFetch; }
});

test('a sound asked for while its sample is still loading plays once it arrives, unless stopped or late', async () => {
  const { createFoley } = await import('../src/audio/foley.js');
  const oldFetch = globalThis.fetch;
  const started = [];
  const param = () => ({ value: 0, cancelScheduledValues() {}, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = () => ({ connect() {}, disconnect() {} });
  const ctx = {
    state: 'running', currentTime: 0,
    decodeAudioData: async () => ({ duration: 1 }),
    createGain: () => ({ ...node(), gain: param() }),
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param() }),
    createStereoPanner: () => ({ ...node(), pan: param() }),
    createBufferSource: () => ({ ...node(), playbackRate: param(), start() { started.push(this.buffer); }, stop() {} }),
  };
  let release;
  const gate = new Promise((r) => { release = r; });
  globalThis.fetch = async () => { await gate; return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; };
  try {
    const samples = createFoley(ctx), room = {};
    assert.equal(samples.play('lamp', room), true);          // waits for the sample
    assert.equal(samples.isPlaying('lamp'), true);
    assert.equal(samples.play('tvOn', room, {group: 'tv'}), true);
    samples.stop('tv');                                      // switched back off before it loaded
    release();
    await samples.loading;
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(started.length, 1, 'only the lamp plays');
  } finally { globalThis.fetch = oldFetch; }
});
