import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventScheduler, EVENT_TUNING, eventEnvelope } from '../src/scene/events.js';
import { createRng } from '../src/scene/environment.js';

const night = { night: 1, clear: true, raining: false, storm: false, trainsRunning: true };
function run(ev, hours, c = night, dt = 1) { const starts = []; for (let t = 0; t < hours * 3600; t += dt) { const before = ev.log.length ? ev.log[0] : null; ev.update(dt, c); if (ev.log[0] && ev.log[0] !== before) starts.push({ ...ev.log[0] }); } return starts; }

test('nothing happens in the first minutes after start', () => {
  const ev = createEventScheduler({ rng: createRng(1) });
  const starts = run(ev, EVENT_TUNING.startupGraceS / 3600);
  assert.equal(starts.length, 0);
});

test('events are rare, spaced out, never the same twice in a row', () => {
  const ev = createEventScheduler({ rng: createRng(2) });
  const starts = run(ev, 12);
  assert.ok(starts.length >= 6 && starts.length <= 60, `${starts.length} events in 12h`);
  for (let i = 1; i < starts.length; i++) assert.notEqual(starts[i].name, starts[i - 1].name);
  // each event respects its own cooldown
  const lastAt = {};
  for (const s of starts) {
    if (lastAt[s.name] != null) assert.ok(s.at - lastAt[s.name] >= EVENT_TUNING.defs[s.name].cooldownS - 1, s.name);
    lastAt[s.name] = s.at;
  }
});

test('never more than two at once, and only one major', () => {
  const ev = createEventScheduler({ rng: createRng(3) });
  for (let t = 0; t < 24 * 3600; t++) {
    ev.update(1, night);
    assert.ok(ev.active.length <= 2);
    assert.ok(ev.active.filter((a) => EVENT_TUNING.defs[a.name].major).length <= 1);
  }
});

test('eligibility: no shooting stars in rain, no distant storm in clear weather, nothing night-only by day', () => {
  const rainy = createEventScheduler({ rng: createRng(4) });
  const s1 = run(rainy, 24, { night: 1, clear: false, raining: true, storm: false, trainsRunning: false });
  assert.ok(!s1.some((s) => s.name === 'shootingStar' || s.name === 'trainHold'));
  const day = createEventScheduler({ rng: createRng(5) });
  const s2 = run(day, 24, { night: 0, clear: true, raining: false, storm: false, trainsRunning: true });
  assert.ok(!s2.some((s) => ['blackout', 'shootingStar', 'neighbour', 'maintenance', 'farStorm'].includes(s.name)));
});

test('debug can trigger any event at once, and envelopes ease in and out', () => {
  const ev = createEventScheduler({ rng: createRng(6) });
  const a = ev.start('blackout', { force: true });
  assert.ok(a && ev.get('blackout'));
  assert.equal(eventEnvelope({ t: 0, dur: 10 }), 0);
  assert.equal(eventEnvelope({ t: 5, dur: 10 }), 1);
  assert.ok(eventEnvelope({ t: 9.5, dur: 10 }, 2, 3) < 0.2);
});

test('long events cannot bypass the six-minute gap between starts', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const ev = createEventScheduler({ rng: createRng(seed) });
    const starts = run(ev, 8);
    for (let i = 1; i < starts.length; i++) {
      assert.ok(starts[i].at - starts[i - 1].at >= EVENT_TUNING.minGapS, 'seed ' + seed);
    }
  }
});

test('airship cooldown survives reload and forced previews leave no history',()=>{
  let value;
  const storage={setItem:(_,s)=>{value=s},getItem:()=>value};
  const a=createEventScheduler({storage});
  a.start('airship');
  a.update(120,night);
  a.start('fireworks',{force:true});
  a.persist();
  const b=createEventScheduler({storage});
  assert.equal(b.cooldownUntil.airship,7080);
  assert.equal(b.cooldownUntil.fireworks,0);
});

test('major starts are exclusive and the visible-time checkpoint survives abrupt exits',()=>{
  let value;
  const storage={setItem:(_,s)=>{value=s},getItem:()=>value};
  const scheduler=createEventScheduler({storage});
  scheduler.start('airship');
  assert.equal(scheduler.start('fireworks'),null);
  scheduler.update(60,night);
  const restored=createEventScheduler({storage});
  assert.equal(restored.cooldownUntil.airship,7140);
  assert.equal(restored.start('airship'),null);
});
