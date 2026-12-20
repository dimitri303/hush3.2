import { programme } from "./films.js";
// The replay uses the city's existing cue points at triple speed. It owns
// no scheduler entry, so repeated plays never spend the premiere cooldown.
export function createReplay() {
  let reel = null;
  return {
    get current() { return reel; },
    start() { reel = { name:'premiere', t:0, dur:195, replay:true }; },
    stop() { reel = null; },
    advance(dt, allowed) {
      if (!reel) return;
      reel.t += dt * 3;
      if (!allowed || reel.t >= reel.dur) reel = null;
    }
  };
}

export function premiereBlock(fx, reduced) {
  if (reduced) return 'REDUCED MOTION IS ON';
  if (!fx.rareEvents) return 'ENABLE RARE EVENTS';
  if (!fx.airship) return 'ENABLE AIRSHIP';
  if (!fx.campaigns) return 'ENABLE LOCAL ADVERTS';
  if (!fx.broadcasts) return 'ENABLE CITY BROADCASTS';
  if (!fx.premiere) return 'ENABLE MIDNIGHT PREMIERE';
  return '';
}

// Each cut is held for twelve seconds, including a two-second dissolve.
export function shotAt(t) {
  return Math.floor(t/12)%programme.length;
}
