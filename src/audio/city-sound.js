// Visual sources are the clock. No independently scheduled sound events.
// Only a small selection of passing vehicles are audible, with a distance
// floor and a single exterior detail voice so the apartment remains quiet.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// [key, seconds, where the recording is loudest as a fraction of its length]
const variants = {
  flight: [['flyby', 8, 0.5], ['flybyLight', 8, 0.5], ['flybyHeavy', 10, 0.5]],
  street: [['streetPass', 7, 0.27]],
  response: [['siren', 15, 0.35], ['sirenAlt', 18, 0.25]],
};
const progress = (kind, source) => kind === 'flight'
  ? (source.dir > 0 ? source.x : 1 - source.x)
  : kind === 'response' ? source.t / source.dur : source.p;

export function citySpatial(cue) {
  const { kind, source, near, begin, end } = cue;
  const p = progress(kind, source);
  const u = clamp((p - begin) / Math.max(0.01, end - begin), 0, 1);
  const x = kind === 'response' ? 0.33 + 0.34 * p : source.x;
  const envelope = Math.sin(Math.PI * u);
  // Even the near end of this range is across the city, never in the room.
  return {
    gain: (0.16 + 0.54 * near) * Math.pow(envelope, 0.75),
    pan: clamp((x * 2 - 1) * 0.75, -0.65, 0.65),
    cutoff: 650 + 3000 * near * (0.5 + 0.5 * envelope),
  };
}

export function createCitySoundTracker(random = Math.random) {
  let active = null, next = null;
  const seen = new WeakSet(), plans = new WeakMap(), last = {};
  function make(kind, source) {
    const list = variants[kind].filter(v => variants[kind].length === 1 || v[0] !== last[kind]);
    const [key, duration, peak] = list[Math.min(list.length - 1, Math.floor(random() * list.length))];
    const sizeNear = kind === 'flight' ? clamp((source.size - 1.1) / 1.2, 0, 1) : 0.35;
    const near = clamp(0.12 + 0.30 * sizeNear + random() * 0.26, 0.12, 0.66);
    let rate = 0.88 + random() * 0.22, begin, end;
    if (kind === 'flight') {
      const half = source.spd * duration / rate / 2;
      begin = clamp(0.5 - half, 0.14, 0.46);
      end = clamp(0.5 + half, 0.54, 0.86);
    } else if (kind === 'response') {
      // Keep the siren near its recorded pitch: a slowed siren sounds wrong.
      // The recording fades out on its own if it is shorter than the event.
      rate = 0.94 + random() * 0.12;
      begin = 0.04;
      end = Math.min(0.96, begin + duration / rate / source.dur);
    } else {
      // Line the loudest moment of the tyre pass up with the middle of the
      // light sweep (the sweep is brightest at p = 0.5). Faster cars pitch up a little.
      const speed = source.speed || 0.15;
      rate = clamp(0.8 + speed * 1.6, 0.9, 1.2);
      const span = duration * speed / rate;
      begin = Math.max(0, 0.5 - peak * span);
      end = begin + span;
    }
    return {kind, source, near, key, duration, rate, begin, end};
  }
  function plan(kind, source) {
    if (!plans.has(source)) plans.set(source, make(kind, source));
    return plans.get(source);
  }
  function reset(now, playback) {
    if (active) playback?.stop();
    active = null;
    next = now + 30 + random() * 35;
  }
  function tick({ now, enabled, flights = [], passes = [], response = null }, playback) {
    if (!enabled) {
      if (active) playback.stop();
      active = null; next = null;
      return;
    }
    if (next === null) next = now + 30 + random() * 35;
    const sources = [['flight', flights], ['street', passes]];
    const responsePlan = response && !seen.has(response) ? plan('response', response) : null;
    // Emergency source is a rare real scene event, not a free-running siren.
    // It may take priority over a passing car; it never stacks with one.
    const shouldRespond = responsePlan && progress('response', response) >= responsePlan.begin &&
      progress('response', response) <= responsePlan.begin + 0.10;
    if (active) {
      const live = active.kind === 'response' ? response === active.source
        : sources.some(([kind, list]) => kind === active.kind && list.includes(active.source));
      if (!live || progress(active.kind, active.source) >= active.end ||
          !playback.isPlaying() || (shouldRespond && active.kind !== 'response')) {
        playback.stop(); active = null;
      } else { playback.update(citySpatial(active)); return; }
    }
    const candidates = shouldRespond ? [responsePlan] : now < next ? [] :
      sources.flatMap(([kind, list]) => list.filter(s => !seen.has(s)).map(s => plan(kind, s)));
    for (const cue of candidates) {
      const p = progress(cue.kind, cue.source);
      if (p > cue.begin + 0.10) { seen.add(cue.source); continue; }
      if (p < cue.begin) continue;
      seen.add(cue.source);
      const offset = clamp((p - cue.begin) / (cue.end - cue.begin), 0, 0.9) * cue.duration;
      if (playback.start(cue, citySpatial(cue), offset)) {
        active = cue; last[cue.kind] = cue.key;
        next = now + 42 + random() * 88;
      }
      break;
    }
  }
  return {tick, reset};
}
