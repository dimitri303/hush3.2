import test from 'node:test';
import assert from 'node:assert/strict';
import { createCitySoundClock, FOLEY } from '../src/audio/foley.js';

test('the city has a quiet start, spaced events and a long siren cooldown', () => {
  const clock = createCitySoundClock(() => 0);
  assert.equal(clock.tick(0, true, false), null);
  assert.equal(clock.tick(49, true, false), null);
  assert.equal(clock.tick(50, true, false), 'flyby');
  assert.equal(clock.tick(115, true, true), null);
  assert.equal(clock.tick(115, true, false), 'flyby');
  assert.equal(clock.tick(180, true, false), 'siren');
  assert.equal(clock.tick(245, true, false), 'flyby');
  assert.equal(clock.tick(310, true, false), 'flyby');
  assert.equal(clock.tick(375, true, false), 'flyby');
  assert.equal(clock.tick(440, true, false), 'siren');
});

test('turning city effects off resets the quiet start instead of queuing events', () => {
  const clock = createCitySoundClock(() => 0);
  clock.tick(0, true, false);
  assert.equal(clock.tick(100, false, false), null);
  assert.equal(clock.tick(101, true, false), null);
  assert.equal(clock.tick(150, true, false), 'flyby');
});

test('all eight assets are unique, with conservative gain and spatial positions', () => {
  assert.equal(Object.keys(FOLEY).length, 8);
  assert.equal(new Set(Object.values(FOLEY).map(v => v[0])).size, 8);
  for (const [, gain, pan] of Object.values(FOLEY)) {
    assert.ok(gain > 0 && gain < 0.5);
    assert.ok(Math.abs(pan) <= 1);
  }
});

test('samples decode once, route to the chosen bus, replace a group and clean up', async () => {
  const { createFoley } = await import('../src/audio/foley.js');
  const oldFetch = globalThis.fetch;
  const sources = [];
  const param = () => ({ value: 0, cancelScheduledValues() {}, setTargetAtTime() {}, linearRampToValueAtTime() {} });
  const node = () => ({ target: null, connect(n) { this.target = n; }, disconnect() { this.target = null; } });
  const ctx = {
    state: 'running', currentTime: 1,
    decodeAudioData: async () => ({ duration: 2 }),
    createGain: () => ({ ...node(), gain: param() }),
    createStereoPanner: () => ({ ...node(), pan: param() }),
    createBufferSource() {
      const src = { ...node(), start() {}, stop() { this.stopped = true; } };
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
    assert.equal(samples.play('siren', outside, {group: 'city', moving: true}), true);
    assert.equal(sources[2].target.target.target, outside);
    samples.stop('city');
    assert.equal(sources[2].stopped, true);
    assert.equal(samples.isPlaying('city'), false);
    ctx.state = 'suspended';
    assert.equal(samples.play('lamp', room), false);
  } finally { globalThis.fetch = oldFetch; }
});
