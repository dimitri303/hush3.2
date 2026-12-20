// v3.2 immersion pass: rare environmental events.
//
// Small things that happen now and then over a long session, for whoever
// happens to look up: a building losing power, a shooting star, a train held
// at a signal. Nothing announces them and nothing waits for the viewer.
//
// The scheduler only decides *when* and *which*; the renderers read
// `events.active` and draw. DOM-free, unit tested (tests/events.test.mjs).
//
// Rules: nothing in the first minutes after start; each event has its own
// cooldown and eligibility (time of day, weather); at most one major event at
// a time; the same event never twice in a row; a minimum gap between any two.
// Elapsed time only advances while the page is visible (dt from the render
// loop), so a background tab doesn't bank a burst of events.

export const EVENT_TUNING = {
  startupGraceS: 8 * 60,
  minGapS: 6 * 60,
  checkEveryS: 10,
  // perHour: expected occurrences per hour while eligible and off cooldown
  defs: {
    premiere: {perHour:.28,cooldownS:48*3600,durS:[190,210],major:true,
      when:c=>c.fx?.premiere && c.fx.broadcasts && c.fx.campaigns && c.fx.airship &&
        !c.reduced && !c.storm && c.night>.6 && (c.hour>=23 || c.hour<.5)},
    airship: {perHour:.65,cooldownS:7200,durS:[82,116],major:true,when:c=>c.fx?.airship && !c.storm && !c.reduced},
    beams: {perHour:1.7,cooldownS:1800,durS:[42,90],major:true,when:c=>c.fx?.searchlights && c.night>.5 && !c.storm && !c.reduced},
    fireworks: {perHour:.25,cooldownS:10800,durS:[23,24],major:true,when:c=>c.fx?.fireworks && c.night>.55 && c.clear && c.hour>=19 && !c.reduced},
    response: {perHour:.65,cooldownS:2700,durS:[16,24],major:true,when:c=>c.fx?.response && c.night>.45 && !c.reduced},
    blackout:    { perHour: 0.35, cooldownS: 3 * 3600, durS: [40, 110], major: true,  when: (c) => c.night > 0.6 },
    shootingStar:{ perHour: 0.5,  cooldownS: 90 * 60,  durS: [1.1, 1.8], major: false, when: (c) => c.night > 0.75 && c.clear },
    neighbour:   { perHour: 0.6,  cooldownS: 40 * 60,  durS: [120, 600], major: false, when: (c) => c.night > 0.5 },
    trainHold:   { perHour: 0.5,  cooldownS: 60 * 60,  durS: [25, 55], major: false, when: (c) => c.trainsRunning },
    maintenance: { perHour: 0.45, cooldownS: 60 * 60,  durS: [60, 180], major: false, when: (c) => c.night > 0.5 },
    billboardOff:{ perHour: 0.45, cooldownS: 60 * 60,  durS: [30, 120], major: true,  when: () => true },
    ventBurst:   { perHour: 0.9,  cooldownS: 30 * 60,  durS: [12, 22], major: false, when: () => true },
    farStorm:    { perHour: 0.3,  cooldownS: 3 * 3600, durS: [180, 360], major: true,  when: (c) => c.raining && !c.storm && c.night > 0.4 },
  },
};

export const EVENT_NAMES = Object.keys(EVENT_TUNING.defs);

export function createEventScheduler({ storage, rng = Math.random, tuning = EVENT_TUNING } = {}) {
  const ev = {
    elapsed: 0,
    active: [],          // { name, t, dur, seed }
    last: null,
    lastEndAt: -Infinity,
    cooldownUntil: Object.fromEntries(EVENT_NAMES.map((n) => [n, 0])),
    log: [],             // recent starts, for the debug panel
    enabled: true,
  };
  const key='hush.city.cooldowns';
  try {
    const data=JSON.parse(storage?.getItem(key) || '{}');
    for(const name of EVENT_NAMES) if(Number.isFinite(data[name]))
      ev.cooldownUntil[name]=Math.min(tuning.defs[name].cooldownS,Math.max(0,data[name]));
  } catch {}
  let nextSave = 60;
  ev.persist=()=>{
    if(!storage) return;
    try {
      storage.setItem(key,JSON.stringify(Object.fromEntries(EVENT_NAMES.map(n=>[n,Math.max(0,ev.cooldownUntil[n]-ev.elapsed)]))));
    } catch {}
  };
  let checkIn = tuning.checkEveryS;

  const isActive = (name) => ev.active.some((a) => a.name === name);
  ev.get = (name) => ev.active.find((a) => a.name === name) || null;

  ev.start = (name, { force = false } = {}) => {
    const def = tuning.defs[name];
    if (!def || isActive(name)) return null;
    if (!force && (!ev.enabled || ev.elapsed < ev.cooldownUntil[name] ||
        (def.major && ev.active.some(a => tuning.defs[a.name].major)))) return null;
    const a = { name, t: 0, dur: def.durS[0] + rng() * (def.durS[1] - def.durS[0]), seed: Math.floor(rng() * 1e9), forced: force };
    ev.active.push(a);
    ev.last = name;
    if (!force) {
      ev.cooldownUntil[name] = ev.elapsed + def.cooldownS;
      ev.persist();
    }
    ev.log.unshift({ name, at: ev.elapsed, forced: force });
    ev.log.length = Math.min(ev.log.length, 12);
    return a;
  };

  // c: { night, clear, raining, storm, trainsRunning }
  ev.update = (dt, c) => {
    ev.elapsed += dt;
    if (storage && ev.elapsed >= nextSave) {
      nextSave=ev.elapsed+60;
      ev.persist();
    }
    for (let i = ev.active.length - 1; i >= 0; i--) {
      const a = ev.active[i];
      a.t += dt;
      if (a.t >= a.dur) { ev.active.splice(i, 1); ev.lastEndAt = ev.elapsed; }
    }
    if (!ev.enabled) return;
    checkIn -= dt;
    if (checkIn > 0) return;
    checkIn = tuning.checkEveryS;
    if (ev.elapsed < tuning.startupGraceS) return;
    const lastStart = ev.log[0]?.at ?? -Infinity;
    if (ev.elapsed - Math.max(lastStart, ev.lastEndAt) < tuning.minGapS) return;
    if (ev.active.length >= 2) return;
    const majorBusy = ev.active.some((a) => tuning.defs[a.name].major);

    // Weighted pick among eligible events; the chance of anything at all this
    // check follows the sum of their hourly rates.
    const pool = [];
    let total = 0;
    for (const name of EVENT_NAMES) {
      const def = tuning.defs[name];
      if (name === ev.last || isActive(name)) continue;
      if (ev.elapsed < ev.cooldownUntil[name]) continue;
      if (majorBusy && def.major) continue;
      if (!def.when(c)) continue;
      pool.push([name, def.perHour]);
      total += def.perHour;
    }
    if (!pool.length) return;
    const pAny = 1 - Math.exp(-(total * tuning.checkEveryS) / 3600);
    if (rng() >= pAny) return;
    let r = rng() * total;
    for (const [name, w] of pool) { r -= w; if (r <= 0) { ev.start(name); return; } }
  };

  return ev;
}

// 0..1 envelope for an active event: eases in over `inS`, out over `outS`
export function eventEnvelope(a, inS = 2, outS = 3) {
  if (!a) return 0;
  const i = Math.min(1, a.t / Math.max(0.001, inS));
  const o = Math.min(1, (a.dur - a.t) / Math.max(0.001, outS));
  return Math.max(0, Math.min(i, o));
}
