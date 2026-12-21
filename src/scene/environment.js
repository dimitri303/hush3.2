import { advanceFlightTraffic } from './flight-traffic.js';
// v3.2 immersion pass: the shared environment.
//
// One place that decides what the world outside is doing, so the systems that
// show it tell the same story: the city routine (how busy offices, homes,
// streets and trains are at this hour), the storm (each lightning strike has a
// distance, which sets the sky flash, the room light and the thunder delay),
// residual wetness after rain, trains on their route, and light from passing
// traffic. Renderers and the audio engine read it; nothing here touches the DOM,
// so it is unit tested under Node (tests/environment.test.mjs).
//
// Time comes from the existing clock (state.currentMinutes, which already
// handles AUTO / fixed modes / CYCLE). Everything advances on elapsed seconds
// (dt), and dt is clamped by the render loop, so returning to a hidden tab
// never replays hours of simulation.

// ── Tuning: all artistic values live here ──────────────────────────────────
export const ENV_TUNING = {
  // Keyframes of city activity by hour (0..1 each). Interpolated smoothly and
  // cyclically, so the city drifts between moods instead of switching presets.
  routine: [
    // hour office  homes  traffic trains neon  industry
    [0,     0.16,   0.42,  0.34,   0.30,  0.88, 0.40],
    [1.5,   0.10,   0.26,  0.20,   0.12,  0.80, 0.45],
    [3,     0.06,   0.10,  0.10,   0.00,  0.62, 0.55],
    [4.5,   0.06,   0.10,  0.14,   0.06,  0.52, 0.55],
    [5.5,   0.10,   0.20,  0.32,   0.50,  0.45, 0.50],
    [7.5,   0.40,   0.42,  0.85,   1.00,  0.30, 0.50],
    [12,    0.75,   0.20,  0.70,   0.70,  0.25, 0.60],
    [17,    0.85,   0.40,  0.90,   0.95,  0.55, 0.50],
    [18.5,  0.80,   0.62,  1.00,   1.00,  0.80, 0.45],
    [21,    0.42,   0.92,  0.62,   0.60,  1.00, 0.40],
    [23,    0.24,   0.70,  0.45,   0.45,  0.95, 0.40],
  ],
  wetRiseS: 90,        // seconds of rain to soak the glass
  wetDrySmin: 9,       // minutes for the glass to dry after rain stops
  storm: {
    gapMinS: 5, gapMaxS: 26,      // between strikes at full storm energy
    cellPeriodS: 420,             // storm cells come and go over minutes
    soundSpeedMps: 343, distMinKm: 1.2, distMaxKm: 14,
  },
  trains: {
    headwayPeakS: 95,             // time between trains at full service
    headwayMinRoutine: 0.04,      // below this the line is closed
    speed: 26,                    // logical px per second at cruise
    accel: 6,                     // px/s² when pulling away or braking
  },
  traffic: { maxCars: 16 },
  passing: {
    perMinutePeak: 2.2,           // light sweeps across the ceiling per minute
  },
};

const ROUTINE_KEYS = ['office', 'homes', 'traffic', 'trains', 'neon', 'industry'];

// Small seeded generator so tests and debug runs are repeatable
export function createRng(seed = 1) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.range = (lo, hi) => lo + rng() * (hi - lo);
  return rng;
}

// Stable 0..1 hash of integers, for per-window schedules
export function hash01(a, b = 0) {
  let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x632BE5AB, 0xC2B2AE35);
  h ^= h >>> 13; h = Math.imul(h, 0x27D4EB2F); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

// City activity at an hour of the day (0..24), smoothly interpolated
export function routineAt(hour, table = ENV_TUNING.routine) {
  const h = ((hour % 24) + 24) % 24;
  let i = table.length - 1;
  for (let k = 0; k < table.length; k++) if (table[k][0] <= h) i = k;
  const a = table[i], b = table[(i + 1) % table.length];
  const span = ((b[0] - a[0]) + 24) % 24 || 24;
  const t = smooth((((h - a[0]) + 24) % 24) / span);
  const out = {};
  ROUTINE_KEYS.forEach((key, j) => { out[key] = a[j + 1] + (b[j + 1] - a[j + 1]) * t; });
  return out;
}

// Whether one window is lit at an hour. Each window has its own habits, so a
// building empties one light at a time over an hour or two rather than at once.
// kind: 'office' | 'home'. seed: stable per window. Returns true/false.
export function windowLit(kind, seed, hour) {
  const h = ((hour % 24) + 24) % 24;
  const r1 = hash01(seed, 1), r2 = hash01(seed, 2), r3 = hash01(seed, 3);
  // A slow per-window 'visit' (someone gets up for water) every few hours
  const slot = Math.floor(h * 4); // 15-minute slots
  const visit = hash01(seed, 1000 + slot) < 0.035;
  if (kind === 'office') {
    if (r3 < 0.05) return true; // a few floors never go dark (servers, security)
    const on = 7 + r1 * 2.5;                       // 07:00–09:30
    const off = 17.5 + Math.pow(r2, 2.2) * 6.2;    // most by 19:30, a few past 23:00
    const lit = h >= on && h < off;
    // Cleaners sweep floors late: briefly on, in groups (seed shares a floor)
    const clean = h >= 21 && h < 23.5 && hash01(seed >> 3, 50 + Math.floor(h * 2)) < 0.10;
    return lit || clean;
  }
  // Homes
  if (r3 < 0.04) return true;                       // night owls: on all night
  const morningOn = 5.6 + r1 * 1.8, morningOff = morningOn + 0.6 + r2 * 1.4;
  const eveningOn = 16.5 + r1 * 3.2;               // as it gets dark and people get home
  const eveningOff = 21.8 + Math.pow(r2, 1.6) * 4.2; // 21:50 to ~02:00
  const evOff = eveningOff >= 24 ? eveningOff - 24 : eveningOff;
  const evening = eveningOff >= 24 ? (h >= eveningOn || h < evOff) : (h >= eveningOn && h < eveningOff);
  const morning = r2 < 0.6 && h >= morningOn && h < morningOff;
  if (evening && hash01(seed, 7) < 0.12) return false; // away tonight
  return evening || morning || (visit && (h > 23 || h < 6));
}

// ── The environment ────────────────────────────────────────────────────────
export function createEnvironment({ seed = 20261220, onThunder, onTrain } = {}) {
  const rng = createRng(seed);
  const T = ENV_TUNING;
  const env = {
    hour: 22.8,
    routine: routineAt(22.8),
    night: 1,          // 0 day .. 1 night (from the time blend)
    wetness: 0,        // glass and street moisture, lingers after rain
    raining: false,
    snowing: false,
    storm: { on: false, energy: 0, next: 8, flash: 0, sky: 0, x: 0.5, near: 0, echoes: [], age: 0, last: null },
    trains: [],        // { x, dir, v, target, cars, state, hold, track }
    nextTrain: 20,
    passing: [],       // light sweeps from traffic below: { p, dur, dir, warm, a }
    nextPass: 6, cars: [], nextCar: 0, reduced: false,
    airCars: [], nextAirCar: 1.5,
    windowOpen: 0,
    time: 0,
    rng,
  };

  // A strike: distance decides brightness, how much reaches the room and when
  // the thunder arrives. 'near' is 0 (far) .. 1 (overhead).
  env.strike = (opts = {}) => {
    const s = env.storm;
    const km = opts.km ?? rng.range(T.storm.distMinKm, T.storm.distMaxKm * (1.1 - s.energy * 0.5));
    const near = Math.max(0, Math.min(1, 1 - (km - T.storm.distMinKm) / (T.storm.distMaxKm - T.storm.distMinKm)));
    s.near = near;
    s.km = km;
    s.x = opts.x ?? rng.range(0.1, 0.9);
    s.flash = 0.35 + 0.65 * near;
    s.sky = 1;
    s.age = 0;
    s.echoes = opts.single ? [] : [0.08 + rng() * 0.06, 0.2 + rng() * 0.14].slice(0, 1 + (rng() < 0.55 ? 1 : 0));
    const delay = (km * 1000) / T.storm.soundSpeedMps;
    s.last = { km, near, delay, at: env.time };
    onThunder?.({ delay, near, km, x: s.x });
    return s.last;
  };

  env.spawnTrain = (opts = {}) => {
    if (env.trains.length >= 2) return null;
    const dir = opts.dir ?? (rng() < 0.5 ? 1 : -1);
    if (env.trains.some((t) => t.dir === dir)) return null;
    const cars = opts.cars ?? (4 + Math.floor(rng() * 4));
    const train = {
      id: Math.floor(rng() * 1e9), dir, cars, track: dir > 0 ? 0 : 1,
      x: dir > 0 ? -0.08 : 1.08,             // 0..1 across the window
      v: T.trains.speed * rng.range(0.8, 1.15), vMax: 0,
      state: 'run', hold: 0, stopAt: opts.stopAt ?? null,
    };
    train.vMax = train.v;
    env.trains.push(train);
    onTrain?.('start', train);
    return train;
  };

  env.update = (dt, inp) => {
    env.time += dt;
    env.hour = inp.hour;
    env.night = inp.night;
    env.routine = routineAt(inp.cityRoutine === false ? 22 : inp.hour);
    env.reduced = !!inp.reduced;
    advanceFlightTraffic(env, dt, inp.flyingCars !== false);
    env.windowOpen = inp.windowOpen || 0;
    const w = inp.weather || {};
    env.raining = !!(w.rain || w.thunderstorm);
    env.snowing = !!w.snow;

    // Wetness: soaks in over a minute or two, dries over several minutes
    if (env.raining) env.wetness = Math.min(1, env.wetness + dt / T.wetRiseS);
    else env.wetness = Math.max(0, env.wetness - dt / (T.wetDrySmin * 60));

    // Storm: energy drifts as cells pass, strikes follow it
    const s = env.storm;
    s.on = !!w.thunderstorm;
    const cell = 0.55 + 0.45 * Math.sin(env.time * Math.PI * 2 / T.storm.cellPeriodS + 1.3) * Math.sin(env.time * 0.0031);
    s.energy += ((s.on ? Math.max(0.25, cell) : 0) - s.energy) * Math.min(1, dt * 0.05);
    if (s.on && inp.lightning !== false) {
      s.next -= dt;
      if (s.next <= 0) {
        env.strike();
        const e = Math.max(0.2, s.energy);
        s.next = rng.range(T.storm.gapMinS, T.storm.gapMaxS) / e;
      }
    }
    s.flash = Math.max(0, s.flash - dt * 6);
    s.sky = Math.max(0, s.sky - dt * 3.2);
    if (s.echoes.length) {
      s.age += dt;
      if (s.age >= s.echoes[0]) {
        s.echoes.shift();
        s.flash = Math.max(s.flash, (0.3 + 0.4 * rng()) * (0.35 + 0.65 * s.near));
        s.sky = Math.max(s.sky, 0.7);
      }
    }

    // Trains: headway from the routine; closed through the small hours
    if (inp.trains === false) {
      for (const tr of env.trains) onTrain?.('end', tr);
      env.trains.length = 0;
    }
    const service = env.routine.trains;
    if (inp.trains !== false && service > T.trains.headwayMinRoutine) {
      env.nextTrain -= dt;
      if (env.nextTrain <= 0) {
        env.spawnTrain();
        env.nextTrain = (T.trains.headwayPeakS / Math.max(0.08, service)) * rng.range(0.6, 1.4);
      }
    }
    for (let i = env.trains.length - 1; i >= 0; i--) {
      const tr = env.trains[i];
      const acc = T.trains.accel;
      if (tr.state === 'run' && tr.stopAt != null) {
        const ahead = (tr.stopAt - tr.x) * tr.dir;           // distance to the stop, 0..1
        const brakeDist = (tr.v * tr.v) / (2 * acc) / 1071;  // stopping distance, 0..1
        if (ahead > 0 && ahead <= brakeDist) tr.state = 'brake';
      }
      if (tr.state === 'brake') { tr.v = Math.max(0, tr.v - acc * dt); if (tr.v === 0) { tr.state = 'hold'; tr.hold = tr.holdFor ?? rng.range(20, 55); onTrain?.('stop', tr); } }
      else if (tr.state === 'hold') { tr.hold -= dt; if (tr.hold <= 0) { tr.state = 'pull'; tr.stopAt = null; onTrain?.('go', tr); } }
      else if (tr.state === 'pull') { tr.v = Math.min(tr.vMax, tr.v + acc * dt); if (tr.v >= tr.vMax) tr.state = 'run'; }
      tr.x += (tr.v / 1071) * tr.dir * dt;
      if (tr.x < -0.2 || tr.x > 1.2) { env.trains.splice(i, 1); onTrain?.('end', tr); }
    }

    // One vehicle drives the road lights, tyre wash and ceiling reflection.
    // Select occasional cars at the near bend, regardless of the railway switch.
    const density = env.routine.traffic;
    env.nextCar -= dt;
    if (env.nextCar <= 0 && env.cars.length < T.traffic.maxCars) {
      const dir = rng() < 0.5 ? 1 : -1;
      const x = dir > 0 ? -0.02 : 1.02;
      if (env.cars.some(c => c.dir === dir && Math.abs(c.x - x) < 0.035)) {
        env.nextCar = 0.5;
      } else {
        const v = rng.range(0.025, 0.06);
        env.cars.push({ x, dir, v, cruise: v, lane: dir > 0 ? 0 : 1, len: rng.range(5, 12) });
        env.nextCar = rng.range(0.6, 3.2) / Math.max(0.08, density);
      }
    }
    env.nextPass -= dt;
    env.passing.length = 0;
    for (let i = env.cars.length - 1; i >= 0; i--) {
      const car = env.cars[i];
      // A faster car eases off behind the vehicle ahead on its own lane.
      // The same speed drives the visible lights, ceiling sweep and tyre wash.
      let target = car.cruise;
      for (const other of env.cars) {
        if (other.dir !== car.dir || other === car) continue;
        const gap = (other.x - car.x) * car.dir;
        if (gap > 0 && gap < 0.09) {
          target = Math.min(target, Math.max(0, other.v + (gap - 0.032) * 0.9));
        }
      }
      car.v += (target - car.v) * (1 - Math.exp(-dt * 4));
      car.x += car.v * car.dir * dt;
      if (car.x < -0.05 || car.x > 1.05) { env.cars.splice(i, 1); continue; }
      const progress = car.dir > 0 ? car.x : 1 - car.x;
      if (!car.pass && env.nextPass <= 0 && progress >= 0.36 && progress < 0.4) {
        car.pass = { dir: car.dir, start: progress, a: rng.range(0.55, 1), p: 0 };
        env.nextPass = 60 * rng.range(0.65, 1.35) / (T.passing.perMinutePeak * density);
      }
      if (car.pass) {
        car.pass.p = (progress - car.pass.start) / 0.24;
        car.pass.x = car.x;
        car.pass.speed = car.v / 0.24;
        if (car.pass.p < 1) env.passing.push(car.pass);
      }
    }
  };

  return env;
}
