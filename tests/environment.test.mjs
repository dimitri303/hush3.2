import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { routineAt, windowLit, createEnvironment, createRng } from '../src/scene/environment.js';
import { paintedLit } from '../src/render/city-life.js';

const share = (fn, n = 2000) => { let on = 0; for (let i = 0; i < n; i++) if (fn(i * 7919 + 13)) on++; return on / n; };

test('the city routine is quieter at 3am than at 9pm, and busiest in the evening rush', () => {
  const r3 = routineAt(3), r21 = routineAt(21), r18 = routineAt(18.5);
  assert.ok(r3.homes < r21.homes / 3);
  assert.ok(r3.traffic < r18.traffic / 4);
  assert.equal(r3.trains, 0);
  assert.ok(r18.trains > 0.9);
});

test('the routine changes smoothly, with no jump at any minute (including midnight)', () => {
  let prev = routineAt(0);
  for (let m = 1; m <= 1440; m++) {
    const r = routineAt(m / 60);
    for (const k of Object.keys(r)) assert.ok(Math.abs(r[k] - prev[k]) < 0.02, `${k} jumps at minute ${m}`);
    prev = r;
  }
});

test('home windows go dark gradually after midnight, a few stay on all night', () => {
  const at = (h) => share((s) => windowLit('home', s, h));
  assert.ok(at(21) > 0.5, `21:00 ${at(21)}`);
  assert.ok(at(0.5) < at(21) && at(0.5) > at(3));
  assert.ok(at(3) > 0.02 && at(3) < 0.15, `03:00 ${at(3)}`);
  // no cliff: between 23:00 and 02:00 no 15-minute step turns off more than a fifth of the lights
  for (let h = 23; h < 26; h += 0.25) assert.ok(at(h % 24) - at((h + 0.25) % 24) < 0.2);
});

test('offices are busy by day and mostly dark at 3am', () => {
  const at = (h) => share((s) => windowLit('office', s, h));
  assert.ok(at(11) > 0.85);
  assert.ok(at(3) < 0.12);
});

test('painted windows match the art at 22:00 and empty out by 3am', () => {
  const lit = (k, h) => share((s) => paintedLit(k, s, h));
  assert.ok(lit('home', 22) > 0.9 && lit('office', 22) > 0.9);
  assert.ok(lit('home', 3) < 0.3 && lit('office', 3) < 0.3);
});

test('a strike sets the thunder delay from its distance', () => {
  const calls = [];
  const env = createEnvironment({ seed: 3, onThunder: (t) => calls.push(t) });
  const near = env.strike({ km: 1.5 });
  const far = env.strike({ km: 12 });
  assert.ok(Math.abs(near.delay - 1500 / 343) < 1e-9);
  assert.ok(far.delay > near.delay * 7);
  assert.ok(near.near > far.near);
  assert.equal(calls.length, 2);
});

test('storms strike on their own and the flash fades; no strikes without a storm', () => {
  const env = createEnvironment({ seed: 7 });
  const base = { hour: 23, night: 1, windowOpen: 0 };
  for (let i = 0; i < 600; i++) env.update(0.1, { ...base, weather: {} });
  assert.equal(env.storm.last, null);
  let strikes = 0, last = null;
  for (let i = 0; i < 3000; i++) { env.update(0.1, { ...base, weather: { thunderstorm: true } }); if (env.storm.last !== last) { strikes++; last = env.storm.last; } }
  assert.ok(strikes >= 3 && strikes < 80, `strikes ${strikes}`);
  for (let i = 0; i < 20; i++) env.update(0.1, { ...base, weather: {} });
  assert.ok(env.storm.flash < 0.01);
});

test('wetness rises in rain and dries over minutes', () => {
  const env = createEnvironment({ seed: 1 });
  const base = { hour: 12, night: 0 };
  for (let i = 0; i < 1200; i++) env.update(0.1, { ...base, weather: { rain: true } });
  assert.ok(env.wetness > 0.99);
  for (let i = 0; i < 600; i++) env.update(0.1, { ...base, weather: {} }); // one minute
  assert.ok(env.wetness > 0.8 && env.wetness < 0.95);
});

test('trains run in the evening, stop running at 3am, and a held train stops then leaves', () => {
  const env = createEnvironment({ seed: 11 });
  let seen = 0;
  for (let i = 0; i < 6000; i++) { env.update(0.1, { hour: 18.5, night: 0.6, weather: {} }); seen = Math.max(seen, env.trains.length); }
  assert.ok(seen >= 1);
  const quiet = createEnvironment({ seed: 11 });
  for (let i = 0; i < 6000; i++) quiet.update(0.1, { hour: 3, night: 1, weather: {} });
  assert.equal(quiet.trains.length, 0);

  const e = createEnvironment({ seed: 5 });
  const tr = e.spawnTrain({ dir: 1, stopAt: 0.5 });
  tr.holdFor = 5;
  const states = new Set();
  for (let i = 0; i < 1200 && e.trains.length; i++) { e.update(0.1, { hour: 3, night: 1, weather: {}, trains: true }); states.add(tr.state); }
  assert.ok(states.has('hold') && states.has('pull'));
  assert.equal(e.trains.length, 0, 'the train leaves the view');
});

test('seeded randomness repeats', () => {
  const a = createRng(42), b = createRng(42);
  for (let i = 0; i < 10; i++) assert.equal(a(), b());
});

test('disabling trains retires a held train without changing road density', () => {
  const ended = [];
  const env = createEnvironment({ onTrain: (kind, tr) => { if (kind === 'end') ended.push(tr.id); } });
  const tr = env.spawnTrain({ dir: 1 });
  tr.state = 'hold';
  for (let i = 0; i < 100; i++) env.update(0.05, { hour: 3, trains: false, night: 1 });
  assert.deepEqual(ended, [tr.id]);
  assert.equal(env.trains.length, 0);
  assert.equal(env.routine.traffic, 0.1);
  assert.ok(env.cars.length);
  env.update(0.05, { hour: 18.5, trains: false, night: 0.5 });
  assert.equal(env.routine.traffic, 1);
  env.update(0.05, { hour: 18.5, cityRoutine: false, night: 0.5 });
  const steady = env.routine.traffic;
  env.update(0.05, { hour: 3, cityRoutine: false, night: 1 });
  assert.equal(env.routine.traffic, steady);
});

test('each passing light tracks a real vehicle and expires', () => {
  const env = createEnvironment({ seed: 4 });
  let seen = 0;
  for (let i = 0; i < 2400; i++) {
    env.update(0.05, { hour: 18.5, night: 1, reduced: true });
    assert.equal(env.reduced, true);
    for (const p of env.passing) {
      const car = env.cars.find(c => c.pass === p);
      assert.equal(p.dir, car.dir);
      assert.ok(p.p >= 0 && p.p < 1);
      seen++;
    }
    assert.ok(env.cars.length <= 16);
  }
  assert.ok(seen > 0 && seen < 2000);
});
