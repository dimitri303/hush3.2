// ── Hush OS Audio Engine ──────────────────────────────
// Lazy-init: AudioContext only created on first audio interaction.
//
// Bus topology:
//   vinylEl     → vinylMediaSrc  → vinylFadeGain     → vinylGain      → musicBus   ┐
//   lightRainEl → rainMediaSrc   → lightRainFilter                                  │
//                               → lightRainFadeGain  → lightRainGain  → weatherBus ├── masterBus → destination
//                                                                        cityBus    │
//                                                                        cyberBus   ┘
//
// *FadeGain nodes  : owned by syncAudioToState — drive on/off ramps and pause logic
// *Gain nodes      : level knobs exposed to the Audio Debug panel sliders
// lightRainFilter  : lowpass — frequency ramps with window open/closed state

// ── Audio elements (created at module load for early buffering) ───────────────
const vinylEl = new Audio('assets/music/vinyl-loop-01.wav');
vinylEl.loop    = true;
vinylEl.preload = 'none'; // v3.1: don't fetch the 3.8MB loop until vinyl actually plays

const lightRainEl = new Audio('assets/ambience/light-rain.mp3');
lightRainEl.loop    = true;
lightRainEl.preload = 'metadata'; // v3.1: stream on demand rather than buffering 12 minutes up front

import { radioStations } from '../scene/config.js';

// ── Node refs ─────────────────────────────────────────
let actx = null;

let masterBus   = null;
let musicBus    = null;
let weatherBus  = null;
let cityBus     = null;
let cyberBus    = null;

let vinylFadeGain  = null;
let vinylGain      = null;
let _vinylSrc      = null; // MediaElementSourceNode — created once only

let lightRainFilter   = null;
let lightRainFadeGain = null;
let lightRainGain     = null;
let _rainSrc          = null; // MediaElementSourceNode — created once only

// ── State tracking ────────────────────────────────────
// _want*       : desired state, updated before actx guard so it survives lazy init
// _lastApplied*: last state actually written to the audio graph (null = never applied)
let _wantVinyl        = false;
let _lastAppliedVinyl = null;
let _vinylPause       = null; // setTimeout handle

let _wantRain        = false;
let _lastAppliedRain = null;
let _lastWinOpen     = null;
let _rainPause       = null; // setTimeout handle

// ── Constants ─────────────────────────────────────────
const VINYL_IN_S  = 0.70;
const VINYL_OUT_S = 0.45;

const RAIN_IN_S      = 1.20;
const RAIN_OUT_S     = 0.80;
const RAIN_WIN_RAMP  = 1.50; // window open/close cross-fade

const RAIN_GAIN_CLOSED = 0.40;
const RAIN_GAIN_OPEN   = 0.90;
const RAIN_FREQ_CLOSED = 900;
const RAIN_FREQ_OPEN   = 6000;

// ── Volume (v3.1): user levels per bus, 0..1.5 x the tuned default, saved ──────
const BUS_DEFAULT = { master: 0.85, music: 0.80, weather: 1.15, city: 0.50 };
const VOL_KEY = 'hush.volume.v1';
const _vol = { master: 1, music: 1, weather: 1, city: 1 };
try { Object.assign(_vol, JSON.parse(localStorage.getItem(VOL_KEY) || '{}')); } catch { /* ignore */ }

export function getVolume(key) { return _vol[key] ?? 1; }
export function setVolume(key, v) {
  if (!(key in _vol)) return;
  _vol[key] = Math.max(0, Math.min(1.5, +v || 0));
  try { localStorage.setItem(VOL_KEY, JSON.stringify(_vol)); } catch { /* ignore */ }
  const bus = { master: masterBus, music: musicBus, weather: weatherBus, city: cityBus }[key];
  if (actx && bus) {
    const now = actx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(BUS_DEFAULT[key] * _vol[key], now + 0.15);
  }
  // A radio station without CORS plays outside Web Audio, so its element
  // volume has to follow Master and Music itself.
  if (key === 'master' || key === 'music') _applyRadioElementVolume();
}

// ── Init ──────────────────────────────────────────────

export function ensureAudioContext() {
  if (actx) {
    if (actx.state === 'suspended') actx.resume();
    return;
  }
  actx = new (window.AudioContext || window.webkitAudioContext)();

  masterBus  = actx.createGain(); masterBus.gain.value  = BUS_DEFAULT.master  * _vol.master;
  musicBus   = actx.createGain(); musicBus.gain.value   = BUS_DEFAULT.music   * _vol.music;
  weatherBus = actx.createGain(); weatherBus.gain.value = BUS_DEFAULT.weather * _vol.weather;
  cityBus    = actx.createGain(); cityBus.gain.value    = BUS_DEFAULT.city    * _vol.city;
  cyberBus   = actx.createGain(); cyberBus.gain.value   = 0.60;

  musicBus.connect(masterBus);
  weatherBus.connect(masterBus);
  cityBus.connect(masterBus);
  cyberBus.connect(masterBus);
  masterBus.connect(actx.destination);

  // ── Vinyl chain ───────────────────────────────────
  vinylFadeGain = actx.createGain(); vinylFadeGain.gain.value = 0;
  vinylGain     = actx.createGain(); vinylGain.gain.value     = 0.80;
  _vinylSrc = actx.createMediaElementSource(vinylEl); // one-time — never recreated
  _vinylSrc.connect(vinylFadeGain);
  vinylFadeGain.connect(vinylGain);
  vinylGain.connect(musicBus);

  // ── Light rain chain ──────────────────────────────
  lightRainFilter = actx.createBiquadFilter();
  lightRainFilter.type            = 'lowpass';
  lightRainFilter.frequency.value = RAIN_FREQ_CLOSED; // default: window closed
  lightRainFilter.Q.value         = 0.7;

  lightRainFadeGain = actx.createGain(); lightRainFadeGain.gain.value = 0;
  lightRainGain     = actx.createGain(); lightRainGain.gain.value     = 1.0;

  _rainSrc = actx.createMediaElementSource(lightRainEl); // one-time — never recreated
  _rainSrc.connect(lightRainFilter);
  lightRainFilter.connect(lightRainFadeGain);
  lightRainFadeGain.connect(lightRainGain);
  lightRainGain.connect(weatherBus);
}

// ── Vinyl helpers ─────────────────────────────────────

function _fadeInVinyl() {
  if (_vinylPause !== null) { clearTimeout(_vinylPause); _vinylPause = null; }
  if (vinylEl.paused) vinylEl.play().catch(e => console.warn('[hush audio] vinyl play:', e));
  const now = actx.currentTime;
  const cur = vinylFadeGain.gain.value; // capture mid-ramp value before canceling
  vinylFadeGain.gain.cancelScheduledValues(now);
  vinylFadeGain.gain.setValueAtTime(cur, now);
  vinylFadeGain.gain.linearRampToValueAtTime(1, now + VINYL_IN_S);
}

function _fadeOutVinyl() {
  if (_vinylPause !== null) { clearTimeout(_vinylPause); _vinylPause = null; }
  const now = actx.currentTime;
  const cur = vinylFadeGain.gain.value;
  vinylFadeGain.gain.cancelScheduledValues(now);
  vinylFadeGain.gain.setValueAtTime(cur, now);
  vinylFadeGain.gain.linearRampToValueAtTime(0, now + VINYL_OUT_S);
  _vinylPause = setTimeout(() => {
    _vinylPause = null;
    if (!_wantVinyl) vinylEl.pause(); // preserves currentTime
  }, Math.ceil(VINYL_OUT_S * 1000) + 80);
}

// ── Rain helpers ──────────────────────────────────────

function _fadeInRain(targetGain, filterFreq) {
  if (_rainPause !== null) { clearTimeout(_rainPause); _rainPause = null; }
  const now = actx.currentTime;
  if (lightRainEl.paused) {
    // Starting from silence — snap filter to target (inaudible at gain=0) then play
    lightRainFilter.frequency.cancelScheduledValues(now);
    lightRainFilter.frequency.setValueAtTime(filterFreq, now);
    lightRainEl.play().catch(e => console.warn('[hush audio] rain play:', e));
  } else {
    // Recovering mid-fade-out — ramp filter smoothly instead of snapping
    const curFreq = lightRainFilter.frequency.value;
    lightRainFilter.frequency.cancelScheduledValues(now);
    lightRainFilter.frequency.setValueAtTime(Math.max(curFreq, 1), now);
    lightRainFilter.frequency.exponentialRampToValueAtTime(filterFreq, now + RAIN_IN_S);
  }
  const cur = lightRainFadeGain.gain.value;
  lightRainFadeGain.gain.cancelScheduledValues(now);
  lightRainFadeGain.gain.setValueAtTime(cur, now);
  lightRainFadeGain.gain.linearRampToValueAtTime(targetGain, now + RAIN_IN_S);
}

function _fadeOutRain() {
  if (_rainPause !== null) { clearTimeout(_rainPause); _rainPause = null; }
  const now = actx.currentTime;
  const cur = lightRainFadeGain.gain.value;
  lightRainFadeGain.gain.cancelScheduledValues(now);
  lightRainFadeGain.gain.setValueAtTime(cur, now);
  lightRainFadeGain.gain.linearRampToValueAtTime(0, now + RAIN_OUT_S);
  _rainPause = setTimeout(() => {
    _rainPause = null;
    if (!_wantRain) lightRainEl.pause(); // preserves currentTime
  }, Math.ceil(RAIN_OUT_S * 1000) + 80);
}

function _adjustRainWindow(targetGain, filterFreq) {
  if (_rainPause !== null) return; // fading out — skip; correct state applied on next fade-in
  const now = actx.currentTime;
  const curGain = lightRainFadeGain.gain.value;
  lightRainFadeGain.gain.cancelScheduledValues(now);
  lightRainFadeGain.gain.setValueAtTime(curGain, now);
  lightRainFadeGain.gain.linearRampToValueAtTime(targetGain, now + RAIN_WIN_RAMP);
  const curFreq = lightRainFilter.frequency.value;
  lightRainFilter.frequency.cancelScheduledValues(now);
  lightRainFilter.frequency.setValueAtTime(Math.max(curFreq, 1), now);
  lightRainFilter.frequency.exponentialRampToValueAtTime(filterFreq, now + RAIN_WIN_RAMP);
}

// ── Central sync (called from updateUiState on every state change) ────────────

export function syncAudioToState(state) {
  // ── Vinyl ──
  const wantVinyl = !!(state.musicOn && state.musicSource === 'vinyl');
  _wantVinyl = wantVinyl;
  if (actx && vinylFadeGain && wantVinyl !== _lastAppliedVinyl) {
    _lastAppliedVinyl = wantVinyl;
    if (wantVinyl) _fadeInVinyl();
    else           _fadeOutVinyl();
  }

  // ── Radio ──
  _syncRadio(state);

  // ── Wind (snow / storm) ──
  _syncWind(state);

  // ── City ambience (window open) ──
  _syncCity(state);

  // ── Light rain ──
  const wantRain   = !!(state.weather.rain || state.weather.thunderstorm);
  const winOpen    = !!state.winOpen;
  const rainTarget = winOpen ? RAIN_GAIN_OPEN   : RAIN_GAIN_CLOSED;
  const filterFreq = winOpen ? RAIN_FREQ_OPEN   : RAIN_FREQ_CLOSED;

  _wantRain = wantRain;
  if (actx && lightRainFadeGain) {
    const rainChanged   = wantRain !== _lastAppliedRain;
    const windowChanged = winOpen  !== _lastWinOpen;
    _lastWinOpen = winOpen;

    if (rainChanged) {
      _lastAppliedRain = wantRain;
      if (wantRain) _fadeInRain(rainTarget, filterFreq);
      else          _fadeOutRain();
    } else if (wantRain && windowChanged) {
      // Rain is playing and window state changed — smooth cross-ramp
      _adjustRainWindow(rainTarget, filterFreq);
    }
  }
}

// ── Radio (v3.1) ──────────────────────────────────────
// Live streams are cross-origin. Each station is tried first on an element
// with crossOrigin set; once that element plays it is routed through musicBus
// (so Master and the speaker visualiser follow it). A station that refuses
// CORS fails on that element before it ever plays, and is retried once on a
// plain element outside Web Audio, whose volume follows Master × Music itself.
// This is decided per station, so one good station doesn't stop the retry for
// the next. If the plain retry fails too, a quiet "station unavailable" note.
let _corsEl       = null; // routed into Web Audio after its first successful play
let _plainEl      = null; // fallback for stations without CORS
let _radioEl      = null; // whichever of the two is in use
let _radioRouted  = false;
let _radioGain    = null;
let _radioPlaying = -1;   // station index currently playing, -1 = off
let _stationOk    = false; // has the current station started playing?
let _onRadioStatus = null;

export function setRadioStatusHandler(fn) { _onRadioStatus = fn; }

// Level for a radio element playing outside Web Audio (no CORS): the same
// Master × Music × 0.8 the routed path gets, worked out from the saved volumes
// (not from a bus gain that may be mid-ramp or not exist yet).
export function radioElementLevel(vol = _vol) {
  return Math.max(0, Math.min(1, BUS_DEFAULT.master * vol.master * BUS_DEFAULT.music * vol.music * 0.8));
}
function _applyRadioElementVolume() {
  if (_plainEl) _plainEl.volume = radioElementLevel();
  // The CORS element is at full volume once routed (its gain lives in Web
  // Audio); until then it plays directly, so it follows the sliders too.
  if (_corsEl) _corsEl.volume = _radioRouted ? 1 : radioElementLevel();
}

function _silence(el) {
  if (!el || !el.getAttribute('src')) return;
  el.pause();
  el.removeAttribute('src'); // stop downloading the live stream
  el.load();
}

function _stopRadio() {
  _silence(_corsEl);
  _silence(_plainEl);
  _radioPlaying = -1;
  _stationOk = false;
}

function _makeRadioEl(withCors) {
  const el = new Audio();
  el.preload = 'none';
  if (withCors) el.crossOrigin = 'anonymous';
  el.addEventListener('playing', () => {
    if (el !== _radioEl) return;
    _stationOk = true;
    // Route through Web Audio only once the stream has proved it allows CORS;
    // routing a stream that then fails CORS would leave the radio silent.
    if (!withCors || _radioRouted || !actx) return;
    try {
      _radioGain = actx.createGain();
      _radioGain.gain.value = 0.8;
      actx.createMediaElementSource(el).connect(_radioGain);
      _radioGain.connect(musicBus);
      _radioRouted = true;
      _applyRadioElementVolume();
    } catch (e) {
      console.warn('[hush audio] radio routing failed, playing direct:', e.message || e);
    }
  });
  el.addEventListener('error', () => {
    if (el !== _radioEl || !el.getAttribute('src')) return;
    const idx = _radioPlaying;
    if (withCors && !_stationOk) {
      // This station refused CORS (or failed early): retry once without it
      console.warn('[hush audio] radio CORS refused, retrying without the visualiser');
      _startRadio(idx, true);
    } else {
      console.warn('[hush audio] radio stream error');
      _stopRadio();
      _radioPlaying = idx; // don't hammer the station again until it changes
      _onRadioStatus?.('unavailable', radioStations[idx]);
    }
  });
  return el;
}

function _startRadio(idx, plain = false) {
  const station = radioStations[idx];
  if (!station) return;
  _stopRadio();
  if (plain) { if (!_plainEl) _plainEl = _makeRadioEl(false); _radioEl = _plainEl; }
  else       { if (!_corsEl)  _corsEl  = _makeRadioEl(true);  _radioEl = _corsEl; }
  _applyRadioElementVolume();
  _radioEl.src = station.url;
  _radioPlaying = idx;
  _radioEl.play().catch((e) => {
    // A refused CORS load also rejects play(); the 'error' handler does the retry
    if (e?.name !== 'NotSupportedError' && e?.name !== 'AbortError') console.warn('[hush audio] radio play:', e.message || e);
  });
}

function _syncRadio(state) {
  const want = !!(state.musicOn && state.musicSource === 'radio');
  const idx = ((state.radioStation || 0) % radioStations.length + radioStations.length) % radioStations.length;
  if (!want) { if (_radioPlaying !== -1) _stopRadio(); return; }
  if (_radioPlaying !== idx) _startRadio(idx);
}

export function getRadioStationName(state) {
  const n = radioStations.length;
  return radioStations[((state.radioStation || 0) % n + n) % n]?.name || '';
}

// ── Generated weather sound (v3.1): thunder and wind, no audio files ──────────
let _noiseBuf = null;
let _windSrc = null, _windFilter = null, _windGain = null;

function _noise() {
  if (_noiseBuf) return _noiseBuf;
  const len = actx.sampleRate * 4;
  _noiseBuf = actx.createBuffer(2, len, actx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = _noiseBuf.getChannelData(ch);
    // Brown-ish noise: warmer and less hissy than white
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
  }
  return _noiseBuf;
}

// A distant roll of thunder, arriving a moment after the flash.
// intensity 0..1; muffled further when the window is closed.
// v3.2: called by the shared storm with the strike's distance: the delay is
// the real sound travel time, and far strikes are quieter, longer and duller.
export function triggerThunder(opts = {}) {
  if (!actx || actx.state !== 'running') return;
  const near = opts.near ?? 0.5;
  const windowOpen = !!opts.windowOpen;
  const intensity = 0.45 + 0.55 * near;
  const now = actx.currentTime;
  const delay = Math.min(30, opts.delay ?? (0.4 + Math.random() * 1.8));
  const dur = 2.5 + (1 - near) * 3 + Math.random() * 2;
  const src = actx.createBufferSource();
  src.buffer = _noise();
  src.playbackRate.value = 0.55 + Math.random() * 0.25;
  const lp = actx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.8;
  const top = (windowOpen ? 520 : 260) * (0.55 + 0.6 * near);
  lp.frequency.setValueAtTime(top, now + delay);
  lp.frequency.exponentialRampToValueAtTime(90, now + delay + dur);
  const g = actx.createGain();
  const peak = (windowOpen ? 0.9 : 0.55) * intensity;
  g.gain.setValueAtTime(0.0001, now);
  g.gain.setValueAtTime(0.0001, now + delay);
  g.gain.exponentialRampToValueAtTime(peak, now + delay + 0.12 + Math.random() * 0.25);
  g.gain.exponentialRampToValueAtTime(peak * 0.35, now + delay + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
  src.connect(lp); lp.connect(g); g.connect(weatherBus);
  src.start(now, Math.random() * 2);
  src.stop(now + delay + dur + 0.1);
}

// Soft wind bed for snow and storms, with slow gusts.
function _syncWind(state) {
  if (!actx) return;
  const target = state.weather.thunderstorm ? 0.10 : state.weather.snow ? 0.07 : 0;
  if (!_windSrc && target > 0) {
    _windSrc = actx.createBufferSource();
    _windSrc.buffer = _noise();
    _windSrc.loop = true;
    _windFilter = actx.createBiquadFilter();
    _windFilter.type = 'bandpass';
    _windFilter.frequency.value = 420;
    _windFilter.Q.value = 0.6;
    _windGain = actx.createGain();
    _windGain.gain.value = 0;
    // Gusts: a very slow oscillator nudging the filter
    const lfo = actx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoDepth = actx.createGain();
    lfoDepth.gain.value = 160;
    lfo.connect(lfoDepth); lfoDepth.connect(_windFilter.frequency);
    lfo.start();
    _windSrc.connect(_windFilter); _windFilter.connect(_windGain); _windGain.connect(weatherBus);
    _windSrc.start();
  }
  if (_windGain) {
    const now = actx.currentTime;
    const level = target * (state.winOpen ? 1.6 : 1);
    _windGain.gain.cancelScheduledValues(now);
    _windGain.gain.setValueAtTime(_windGain.gain.value, now);
    _windGain.gain.linearRampToValueAtTime(level, now + 2.5);
  }
}

// ── City ambience (v3.1): faint future-city soundscape, window open only ──────
// All generated: a low detuned drone, a distant traffic wash, and occasional
// far-off events (a craft passing overhead, a soft PA chime, a siren far away).
let _city = null;          // { out, nodes... } once built
let _cityTimer = null;
let _cityWant = false;

const CITY_LEVEL = 0.22;   // overall level on cityBus (cityBus itself is 0.5)

function _buildCity() {
  const out = actx.createGain(); out.gain.value = 0;
  out.connect(cityBus);

  // Gentle stereo "space": a short feedback delay for a sense of distance
  const delay = actx.createDelay(1.0); delay.delayTime.value = 0.31;
  const fb = actx.createGain(); fb.gain.value = 0.32;
  const wet = actx.createGain(); wet.gain.value = 0.35;
  const delayLp = actx.createBiquadFilter(); delayLp.type = 'lowpass'; delayLp.frequency.value = 1800;
  delay.connect(delayLp); delayLp.connect(fb); fb.connect(delay); delayLp.connect(wet); wet.connect(out);
  const send = actx.createGain(); send.gain.value = 1; send.connect(delay);

  // 1. Drone: three detuned saws, heavily low-passed, slowly breathing
  const droneLp = actx.createBiquadFilter(); droneLp.type = 'lowpass'; droneLp.frequency.value = 220; droneLp.Q.value = 2;
  const droneG = actx.createGain(); droneG.gain.value = 0.10;
  [55, 55.4, 82.6].forEach((f) => {
    const o = actx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    o.connect(droneLp); o.start();
  });
  const dLfo = actx.createOscillator(); dLfo.frequency.value = 0.045;
  const dLfoG = actx.createGain(); dLfoG.gain.value = 90;
  dLfo.connect(dLfoG); dLfoG.connect(droneLp.frequency); dLfo.start();
  droneLp.connect(droneG); droneG.connect(out); droneG.connect(send);

  // 2. Distant traffic wash: low noise band, slowly swelling
  const wash = actx.createBufferSource(); wash.buffer = _noise(); wash.loop = true; wash.playbackRate.value = 0.8;
  const washBp = actx.createBiquadFilter(); washBp.type = 'bandpass'; washBp.frequency.value = 300; washBp.Q.value = 0.5;
  const washG = actx.createGain(); washG.gain.value = 0.35;
  const wLfo = actx.createOscillator(); wLfo.frequency.value = 0.03;
  const wLfoG = actx.createGain(); wLfoG.gain.value = 0.12;
  wLfo.connect(wLfoG); wLfoG.connect(washG.gain); wLfo.start();
  wash.connect(washBp); washBp.connect(washG); washG.connect(out); wash.start();

  return { out, send };
}

// One distant event, chosen at random
function _cityEvent() {
  if (!actx || !_city) return;
  const now = actx.currentTime;
  const roll = Math.random();
  const pan = actx.createStereoPanner ? actx.createStereoPanner() : null;
  const dest = actx.createGain(); dest.gain.value = 1;
  if (pan) { dest.connect(pan); pan.connect(_city.out); pan.connect(_city.send); }
  else { dest.connect(_city.out); dest.connect(_city.send); }

  if (roll < 0.45) {
    // Craft passing overhead: a noise band sweeping up then down, panned across
    const dur = 5 + Math.random() * 4;
    const src = actx.createBufferSource(); src.buffer = _noise(); src.loop = true;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(220, now);
    bp.frequency.exponentialRampToValueAtTime(900, now + dur * 0.5);
    bp.frequency.exponentialRampToValueAtTime(180, now + dur);
    const g = actx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.5, now + dur * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    if (pan) { const dir = Math.random() < 0.5 ? -1 : 1; pan.pan.setValueAtTime(-0.8 * dir, now); pan.pan.linearRampToValueAtTime(0.8 * dir, now + dur); }
    src.connect(bp); bp.connect(g); g.connect(dest);
    src.start(now, Math.random() * 2); src.stop(now + dur + 0.1);
  } else if (roll < 0.8) {
    // Soft PA chime: three sine tones, far away
    const base = [392, 440, 523.25][Math.floor(Math.random() * 3)];
    [0, 0.42, 0.84].forEach((t0, i) => {
      const o = actx.createOscillator(); o.type = 'sine';
      o.frequency.value = base * [1, 1.25, 1.5][i];
      const g = actx.createGain();
      g.gain.setValueAtTime(0.0001, now + t0);
      g.gain.exponentialRampToValueAtTime(0.09, now + t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + t0 + 1.6);
      o.connect(g); g.connect(dest);
      o.start(now + t0); o.stop(now + t0 + 1.7);
    });
    if (pan) pan.pan.value = Math.random() * 1.2 - 0.6;
  } else {
    // A siren, very far off
    const dur = 6;
    const o = actx.createOscillator(); o.type = 'triangle';
    const lfo = actx.createOscillator(); lfo.frequency.value = 0.35;
    const lfoG = actx.createGain(); lfoG.gain.value = 120;
    o.frequency.value = 700;
    lfo.connect(lfoG); lfoG.connect(o.frequency);
    const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const g = actx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.035, now + 2);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(lp); lp.connect(g); g.connect(dest);
    o.start(now); lfo.start(now); o.stop(now + dur); lfo.stop(now + dur);
    if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
  }
}

function _scheduleCityEvents() {
  clearTimeout(_cityTimer);
  if (!_cityWant) return;
  _cityTimer = setTimeout(() => { if (_cityWant && !document.hidden) _cityEvent(); _scheduleCityEvents(); },
    12000 + Math.random() * 26000);
}

function _syncCity(state) {
  if (!actx) return;
  const want = !!state.winOpen;
  if (want === _cityWant && _city) return;
  _cityWant = want;
  if (want && !_city) _city = _buildCity();
  if (!_city) return;
  const now = actx.currentTime;
  _city.out.gain.cancelScheduledValues(now);
  _city.out.gain.setValueAtTime(_city.out.gain.value, now);
  _city.out.gain.linearRampToValueAtTime(want ? CITY_LEVEL : 0, now + (want ? 2.5 : 1.2));
  _scheduleCityEvents();
}

// ── Debug panel access ────────────────────────────────

export function getAudioBuses() {
  if (!actx) return null;
  return { masterBus, musicBus, weatherBus, cityBus, cyberBus, vinylGain, lightRainGain };
}

// ── Music analyser tap (speaker visualiser) ───────────────────────
// Connects a parallel AnalyserNode to musicBus on first call.
// Does not interrupt the signal chain — purely a read tap.

let _musicAnalyser = null;

export function getMusicAnalyser() {
  if (!actx || !musicBus) return null;
  if (!_musicAnalyser) {
    _musicAnalyser = actx.createAnalyser();
    _musicAnalyser.fftSize               = 1024;
    _musicAnalyser.smoothingTimeConstant = 0.72;  // lower than masterBus smoothing so treble transients survive
    musicBus.connect(_musicAnalyser);  // parallel tap — playback unaffected
  }
  return _musicAnalyser;
}

// v3.2: environment audio, fed ~10 times a second from app.js (see below)
export function updateEnvironmentAudio(env, state, events) { _envAudio(env, state, events); }
let _envAudio = () => {};
