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
  flybyLight: ['assets/sfx/flyby-light.mp3', 0.30, 0],
  flybyHeavy: ['assets/sfx/flyby-heavy.mp3', 0.30, 0],
  sirenAlt: ['assets/sfx/siren-alternate.mp3', 0.28, 0],
  streetPass: ['assets/sfx/street-pass.mp3', 0.26, 0],
};

export function createFoley(ctx) {
  const buffers = new Map();
  const active = new Map();
  const pending = new Map();  // key → decode still in flight
  const deferred = new Map(); // group → a play asked for before its sample was ready
  const clock = () => globalThis.performance?.now?.() ?? Date.now();
  const loading = Promise.allSettled(Object.entries(FOLEY).map(([key, [url]]) => {
    const job = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error('Foley HTTP ' + res.status);
      buffers.set(key, await ctx.decodeAudioData(await res.arrayBuffer()));
    })();
    pending.set(key, job);
    return job.finally(() => pending.delete(key));
  }));
  function play(key, dest, opts = {}) {
    const { group = key, moving = false, at = 0, direction = 1, spatial = null, rate = 1, offset = 0 } = opts;
    const buffer = buffers.get(key);
    // The samples only start loading with the audio, so the first switch
    // usually comes before they are decoded. Wait briefly for this one rather
    // than fall back to the synthesised sound; drop it if it is late.
    if (!buffer && dest && pending.has(key)) {
      stop(group);
      const token = {}, asked = clock();
      deferred.set(group, token);
      pending.get(key).then(() => {
        if (deferred.get(group) !== token) return;
        deferred.delete(group);
        if (clock() - asked < 600) play(key, dest, opts);
      }, () => { if (deferred.get(group) === token) deferred.delete(group); });
      return true;
    }
    if (!buffer || !dest || ctx.state !== 'running') return false;
    stop(group);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (src.playbackRate) src.playbackRate.value = rate;
    const g = ctx.createGain();
    const [, level, position] = FOLEY[key];
    const when = ctx.currentTime + at;
    g.gain.value = level * (spatial?.gain ?? 1);
    // Some recordings stop on a non-zero sample (lamp, TV on): a short fade
    // at the end of a one-shot avoids a click.
    const ends = when + (buffer.duration - Math.min(offset, buffer.duration)) / rate;
    if (!spatial && buffer.duration > 0.1) {
      g.gain.setValueAtTime(g.gain.value, Math.max(when, ends - 0.03));
      g.gain.linearRampToValueAtTime(0, ends);
    }
    const filter = spatial ? ctx.createBiquadFilter() : null;
    if (filter) {
      filter.type = 'lowpass'; filter.frequency.value = spatial.cutoff;
      filter.Q.value = 0.5; src.connect(filter); filter.connect(g);
    } else src.connect(g);
    const pan = ctx.createStereoPanner?.();
    if (pan) {
      g.connect(pan); pan.connect(dest);
      pan.pan.value = spatial?.pan ?? (moving ? -0.6 * direction : position);
      if (moving && !spatial) pan.pan.linearRampToValueAtTime(0.6 * direction, when + buffer.duration);
    } else g.connect(dest);
    const voice = { src, g, pan, filter, level };
    active.set(group, voice);
    src.onended = () => {
      src.disconnect(); filter?.disconnect(); g.disconnect(); pan?.disconnect();
      if (active.get(group) === voice) active.delete(group);
    };
    src.start(when, Math.min(offset, Math.max(0, buffer.duration - 0.01)));
    return true;
  }
  function stop(group) {
    deferred.delete(group);
    const voice = active.get(group);
    if (!voice) return;
    active.delete(group);
    const t = ctx.currentTime;
    voice.g.gain.cancelScheduledValues(t);
    voice.g.gain.setTargetAtTime(0, t, 0.015);
    try { voice.src.stop(t + 0.07); } catch {}
  }
  function updateSpatial(group, spatial) {
    const voice = active.get(group);
    if (!voice?.filter) return;
    const t = ctx.currentTime;
    voice.g.gain.setTargetAtTime(voice.level * spatial.gain, t, 0.12);
    voice.pan?.pan.setTargetAtTime(spatial.pan, t, 0.12);
    voice.filter.frequency.setTargetAtTime(spatial.cutoff, t, 0.14);
  }
  return { play, stop, updateSpatial, loading, isPlaying: (group) => active.has(group) || deferred.has(group) };
}
