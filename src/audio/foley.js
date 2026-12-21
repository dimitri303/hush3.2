// Small pre-rendered foley samples. Decode once, then play one-shot buffer
// sources through the existing room/city buses (never through music).
export const FOLEY = {
  windowOpen: ['assets/sfx/window-open.mp3', 0.40, 0.02],
  windowClose: ['assets/sfx/window-close.mp3', 0.27, 0.02],
  lamp: ['assets/sfx/lamp-click.mp3', 0.45, -0.55],
  tvOn: ['assets/sfx/tv-on.mp3', 0.40, 0.60],
  tvOff: ['assets/sfx/tv-off.mp3', 0.38, 0.60],
  needle: ['assets/sfx/needle-drop.mp3', 0.35, -0.10],
  siren: ['assets/sfx/police-siren.mp3', 0.32, 0],
  flyby: ['assets/sfx/vehicle-flyby.mp3', 0.30, 0],
};

export function createFoley(ctx) {
  const buffers = new Map();
  const active = new Map();
  const loading = Promise.allSettled(Object.entries(FOLEY).map(async ([key, [url]]) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Foley HTTP ' + res.status);
    buffers.set(key, await ctx.decodeAudioData(await res.arrayBuffer()));
  }));
  function play(key, dest, { group = key, moving = false, at = 0, direction = 1 } = {}) {
    const buffer = buffers.get(key);
    if (!buffer || !dest || ctx.state !== 'running') return false;
    stop(group);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    const [, level, position] = FOLEY[key];
    const when = ctx.currentTime + at;
    g.gain.value = level;
    src.connect(g);
    const pan = ctx.createStereoPanner?.();
    if (pan) {
      g.connect(pan); pan.connect(dest);
      pan.pan.value = moving ? -0.6 * direction : position;
      if (moving) pan.pan.linearRampToValueAtTime(0.6 * direction, when + buffer.duration);
    } else g.connect(dest);
    const voice = { src, g, pan };
    active.set(group, voice);
    src.onended = () => {
      src.disconnect(); g.disconnect(); pan?.disconnect();
      if (active.get(group) === voice) active.delete(group);
    };
    src.start(when);
    return true;
  }
  function stop(group) {
    const voice = active.get(group);
    if (!voice) return;
    active.delete(group);
    const t = ctx.currentTime;
    voice.g.gain.cancelScheduledValues(t);
    voice.g.gain.setTargetAtTime(0, t, 0.015);
    try { voice.src.stop(t + 0.07); } catch {}
  }
  return { play, stop, loading, isPlaying: (group) => active.has(group) };
}

// One city sound at a time, with independently jittered, long cooldowns.
// Use the audio clock, not the render frame count.
export function createCitySoundClock(random = Math.random) {
  let next = null;
  let sirenAfter = null;
  function reset(now) {
    next = now + 50 + random() * 70;
    sirenAfter = now + 150 + random() * 180;
  }
  function tick(now, enabled, busy) {
    if (!enabled || next === null) { reset(now); return null; }
    if (busy || now < next) return null;
    const siren = now >= sirenAfter && random() < 0.65;
    if (siren) sirenAfter = now + 240 + random() * 360;
    next = now + 65 + random() * 150;
    return siren ? 'siren' : 'flyby';
  }
  return { tick, reset };
}
