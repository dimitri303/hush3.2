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
let roomBus     = null; // v3.2: the apartment itself (room tone, hum, object sounds)
let _rainWin    = null; // v3.2: rain level through the window, follows the pane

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
const BUS_DEFAULT = { master: 0.85, music: 0.80, weather: 1.15, city: 0.50, room: 0.70 };
const VOL_KEY = 'hush.volume.v1';
const _vol = { master: 1, music: 1, weather: 1, city: 1, room: 1 };
try { Object.assign(_vol, JSON.parse(localStorage.getItem(VOL_KEY) || '{}')); } catch { /* ignore */ }

export function getVolume(key) { return _vol[key] ?? 1; }
export function setVolume(key, v) {
  if (!(key in _vol)) return;
  _vol[key] = Math.max(0, Math.min(1.5, +v || 0));
  try { localStorage.setItem(VOL_KEY, JSON.stringify(_vol)); } catch { /* ignore */ }
  const bus = { master: masterBus, music: musicBus, weather: weatherBus, city: cityBus, room: roomBus }[key];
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
  roomBus    = actx.createGain(); roomBus.gain.value    = BUS_DEFAULT.room    * _vol.room;
  roomBus.connect(masterBus);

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
  _rainWin = actx.createGain(); _rainWin.gain.value = RAIN_GAIN_CLOSED;
  lightRainGain.connect(_rainWin);
  _rainWin.connect(weatherBus);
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
  const rainTarget = 1; // v3.2: the window's share is _rainWin, set continuously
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
    }
    // v3.2: window changes are followed continuously in _envAudio, in step
    // with the pane's movement, instead of one ramp when the toggle flips
    void windowChanged;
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
let _cityWinLp = null, _cityWinGain = null;
let _cityTimer = null;
let _cityWant = false;

const CITY_LEVEL = 0.22;   // overall level on cityBus (cityBus itself is 0.5)

function _buildCity() {
  const out = actx.createGain(); out.gain.value = 0;
  // v3.2: the city is always there; the closed window takes the top off it
  _cityWinLp = actx.createBiquadFilter(); _cityWinLp.type = 'lowpass'; _cityWinLp.frequency.value = 650; _cityWinLp.Q.value = 0.5;
  _cityWinGain = actx.createGain(); _cityWinGain.gain.value = 0.4;
  out.connect(_cityWinLp); _cityWinLp.connect(_cityWinGain); _cityWinGain.connect(cityBus);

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
  } else if (roll < 0) {
    // v3.2: the PA chime is retired (too much like an interface sound);
    // kept here, unreachable, in case it is wanted back. Soft PA chime: three sine tones, far away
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
  const want = true; // v3.2: always on; the window filter does the rest
  void state;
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
  return { masterBus, musicBus, weatherBus, cityBus, cyberBus, roomBus, vinylGain, lightRainGain };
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


// ── v3.2: environment audio ───────────────────────────────────────────────
// Fed about ten times a second from app.js with the shared environment, so the
// sound follows what is on screen: the window pane's real position, the train
// that is actually passing, the strike that was actually seen. Everything is
// generated (no new files) and kept deliberately quiet; what would need real
// recordings to sound right is listed in the pull request.
//
// Bus use: city sounds (traffic bed, trains) → cityBus through the window
// filter; rain drips → weatherBus through the window; room tone, hum and
// object sounds → roomBus (its own volume slider). Nothing here touches
// musicBus, so the speakers still move only with the music.

const ENV_AUDIO = {
  rainFreq: [RAIN_FREQ_CLOSED, RAIN_FREQ_OPEN], rainGain: [RAIN_GAIN_CLOSED, RAIN_GAIN_OPEN],
  cityFreq: [650, 9000], cityGain: [0.4, 1.0],
  roomTone: 0.05, hum: 0.0035,
  trainLevel: 0.5, dripEvery: [0.7, 4.5], settleEvery: [120, 420],
};
export const envAudioDebug = { solo: null, layers: { roomTone: true, hum: true, trains: true, drips: true, settle: true, foley: true } };

let _room = null;          // room tone + hum nodes
let _trainNodes = new Map(); // train id → { src, lp, g, pan, clackAt }
let _nextDrip = 2, _nextSettle = 90, _envLastT = 0;
let _prev = null;          // last state seen, for object sounds

const _lerp = (a, b, t) => a + (b - a) * t;
const _expLerp = (a, b, t) => a * Math.pow(b / a, t);
const _lastTarget = new WeakMap();
function _setTarget(param, v, tc = 0.12) {
  const last = _lastTarget.get(param);
  if (last !== undefined && Math.abs(last - v) <= Math.max(0.0002, Math.abs(v) * 0.005)) return;
  _lastTarget.set(param, v);
  param.setTargetAtTime(v, actx.currentTime, tc);
}

function _buildRoom() {
  const out = actx.createGain(); out.gain.value = 0; out.connect(roomBus);
  // Building resonance and far ventilation: very low brown noise, slowly breathing
  const tone = actx.createBufferSource(); tone.buffer = _noise(); tone.loop = true; tone.playbackRate.value = 0.5;
  const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140; lp.Q.value = 0.4;
  const toneG = actx.createGain(); toneG.gain.value = ENV_AUDIO.roomTone;
  const lfo = actx.createOscillator(); lfo.frequency.value = 0.021;
  const lfoG = actx.createGain(); lfoG.gain.value = ENV_AUDIO.roomTone * 0.35;
  lfo.connect(lfoG); lfoG.connect(toneG.gain); lfo.start();
  tone.connect(lp); lp.connect(toneG); toneG.connect(out); tone.start();
  // Mains hum from the electronics (50 Hz and its harmonic), only when on
  const humG = actx.createGain(); humG.gain.value = 0;
  const humLp = actx.createBiquadFilter(); humLp.type = 'lowpass'; humLp.frequency.value = 260;
  [[50, 1], [100, 0.5], [150, 0.18]].forEach(([f, a]) => {
    const o = actx.createOscillator(); o.frequency.value = f;
    const g = actx.createGain(); g.gain.value = a;
    o.connect(g); g.connect(humLp); o.start();
  });
  humLp.connect(humG); humG.connect(out);
  // Sounds made in the room (switches, the window) go straight to the room bus
  const foley = actx.createGain(); foley.gain.value = 1; foley.connect(roomBus);
  // Outside sounds that arrive through the window (drips on the sill)
  const outLp = actx.createBiquadFilter(); outLp.type = 'lowpass'; outLp.frequency.value = 2000;
  const outG = actx.createGain(); outG.gain.value = 0.5;
  outLp.connect(outG); outG.connect(weatherBus);
  return { out, toneG, humG, foley, outLp, outG };
}

// A short burst of filtered noise: clicks, ticks, drips, relays
function _burst(dest, { at = 0, dur = 0.02, freq = 2000, q = 1.5, level = 0.1, type = 'bandpass', pan = 0 }) {
  const now = actx.currentTime + at;
  const src = actx.createBufferSource(); src.buffer = _noise(); src.playbackRate.value = 2;
  const f = actx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(level, now + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  let node = g;
  if (pan && actx.createStereoPanner) { const p = actx.createStereoPanner(); p.pan.value = pan; g.connect(p); node = p; }
  src.connect(f); f.connect(g); node.connect(dest);
  src.start(now, Math.random() * 3); src.stop(now + dur + 0.05);
}
// A low thump (switch body, needle landing, CRT relay)
function _thump(dest, { at = 0, freq = 70, dur = 0.09, level = 0.12 }) {
  const now = actx.currentTime + at;
  const o = actx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(freq * 1.6, now); o.frequency.exponentialRampToValueAtTime(freq, now + dur * 0.5);
  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(level, now + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  o.connect(g); g.connect(dest); o.start(now); o.stop(now + dur + 0.05);
}

function _objectSounds(state) {
  const p = _prev;
  _prev = { musicOn: state.musicOn, src: state.musicSource, tvOn: state.tvOn, winOpen: state.winOpen, lampOn: state.lampOn };
  if (!p || !envAudioDebug.layers.foley || !_fx.objectSounds) return;
  const d = _room.foley;
  if (p.musicOn !== state.musicOn) {
    // amplifier power relay: a solid click, then the speakers' soft thump
    _burst(d, { freq: 1800, q: 4, level: 0.06, dur: 0.015, pan: -0.1 });
    _burst(d, { at: 0.018, freq: 900, q: 3, level: 0.04, dur: 0.02, pan: -0.1 });
    if (state.musicOn) _thump(d, { at: 0.35, freq: 48, level: 0.05, dur: 0.18 });
    if (state.musicOn && state.musicSource === 'vinyl') {
      // the needle setting down, a little surface noise as it finds the groove
      _thump(d, { at: 0.55, freq: 90, level: 0.05, dur: 0.07 });
      for (let i = 0; i < 9; i++) _burst(d, { at: 0.6 + Math.random() * 1.1, freq: 3000 + Math.random() * 3000, q: 1, level: 0.012 + Math.random() * 0.012, dur: 0.006 });
    }
  }
  if (p.tvOn !== state.tvOn) {
    // CRT: relay thunk and the brief rush of the tube on; a soft pop off
    _burst(d, { freq: 1400, q: 3, level: 0.04, dur: 0.012, pan: 0.6 });
    if (state.tvOn) { _thump(d, { at: 0.02, freq: 55, level: 0.08, dur: 0.25 }); _burst(d, { at: 0.05, freq: 5000, q: 0.5, level: 0.02, dur: 0.35, type: 'highpass', pan: 0.6 }); }
    else _thump(d, { at: 0.01, freq: 80, level: 0.04, dur: 0.08 });
  }
  if (p.lampOn !== state.lampOn) {
    _burst(d, { freq: 2600, q: 5, level: 0.05, dur: 0.01, pan: -0.55 });
    _burst(d, { at: 0.012, freq: 1200, q: 3, level: 0.03, dur: 0.02, pan: -0.55 });
  }
  if (p.winOpen !== state.winOpen) {
    // latch, then the pane running in its track for as long as it moves
    _burst(d, { freq: 1500, q: 3, level: 0.05, dur: 0.02 });
    _thump(d, { at: 0.01, freq: 110, level: 0.04, dur: 0.06 });
    const now = actx.currentTime;
    const src = actx.createBufferSource(); src.buffer = _noise(); src.loop = true;
    const lp = actx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 260; lp.Q.value = 0.7;
    const g = actx.createGain();
    g.gain.setValueAtTime(0.0001, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.05, now + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
    src.connect(lp); lp.connect(g); g.connect(d);
    src.start(now + 0.05); src.stop(now + 1.7);
  }
}

// Trains: a low rumble and rail joints, placed where the train is on screen
function _trains(env, open) {
  const want = new Set();
  if (envAudioDebug.layers.trains) {
    for (const tr of env.trains) {
      want.add(tr.id);
      let n = _trainNodes.get(tr.id);
      if (!n) {
        const src = actx.createBufferSource(); src.buffer = _noise(); src.loop = true; src.playbackRate.value = 0.7;
        const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
        const g = actx.createGain(); g.gain.value = 0;
        const pan = actx.createStereoPanner ? actx.createStereoPanner() : null;
        src.connect(lp); lp.connect(g);
        if (pan) { g.connect(pan); pan.connect(_city.out); } else g.connect(_city.out);
        src.start();
        n = { src, lp, g, pan, clackAt: 0 };
        _trainNodes.set(tr.id, n);
      }
      // loudest while in view, fading in and out beyond the edges
      const mid = tr.x - tr.dir * 0.08;
      const inView = Math.max(0, 1 - Math.max(0, Math.abs(mid - 0.5) - 0.5) / 0.35);
      const speed = tr.v / Math.max(1, tr.vMax);
      const level = ENV_AUDIO.trainLevel * inView * (0.25 + 0.75 * speed);
      _setTarget(n.g.gain, level, 0.4);
      _setTarget(n.lp.frequency, 160 + 160 * speed + 200 * open, 0.4);
      if (n.pan) _setTarget(n.pan.pan, Math.max(-0.8, Math.min(0.8, (mid - 0.5) * 1.4)), 0.3);
      // rail joints: pairs of soft knocks, faster with speed
      if (speed > 0.15 && inView > 0.05 && _envLastT >= n.clackAt) {
        const gap = 0.9 / speed;
        const dest = n.pan || _city.out;
        _burst(dest, { at: 0.02, freq: 700, q: 2, level: 0.05 * inView * speed, dur: 0.04 });
        _burst(dest, { at: 0.16, freq: 600, q: 2, level: 0.04 * inView * speed, dur: 0.04 });
        n.clackAt = _envLastT + gap * (0.8 + Math.random() * 0.4);
      }
    }
  }
  for (const [id, n] of _trainNodes) {
    if (want.has(id)) continue;
    n.g.gain.setTargetAtTime(0, actx.currentTime, 0.3);
    try { n.src.stop(actx.currentTime + 1.5); } catch { /* already stopping */ }
    _trainNodes.delete(id);
  }
}

let _fx = {};
export function setAudioFx(fx) { _fx = fx; }

export function updateEnvironmentAudio(env, state) {
  if (!actx || actx.state !== 'running') return;
  if (!_city) { _cityWant = true; _city = _buildCity(); _city.out.gain.setTargetAtTime(CITY_LEVEL, actx.currentTime, 1.2); _scheduleCityEvents(); }
  if (!_room) _room = _buildRoom();
  const now = actx.currentTime;
  const dt = _envLastT ? Math.min(0.5, now - _envLastT) : 0.1;
  _envLastT = now;
  const ease = (x) => x * x * (3 - 2 * x);
  const open = ease(Math.max(0, Math.min(1, state.winAnim || 0)));

  // Window acoustics, following the pane as it moves
  if (lightRainFilter) {
    _setTarget(lightRainFilter.frequency, _expLerp(ENV_AUDIO.rainFreq[0], ENV_AUDIO.rainFreq[1], open), 0.1);
    _setTarget(_rainWin.gain, _lerp(ENV_AUDIO.rainGain[0], ENV_AUDIO.rainGain[1], open), 0.1);
  }
  _setTarget(_cityWinLp.frequency, _expLerp(ENV_AUDIO.cityFreq[0], ENV_AUDIO.cityFreq[1], open), 0.1);
  _setTarget(_cityWinGain.gain, _lerp(ENV_AUDIO.cityGain[0], ENV_AUDIO.cityGain[1], open), 0.1);
  _setTarget(_room.outLp.frequency, _expLerp(1400, 9000, open), 0.1);
  _setTarget(_room.outG.gain, _lerp(0.35, 1, open), 0.1);

  // The apartment: room tone always (quiet), hum while the electronics are on
  const roomOn = _fx.roomSounds !== false;
  const L = envAudioDebug.layers;
  _setTarget(_room.out.gain, roomOn ? 1 : 0, 0.8);
  _setTarget(_room.toneG.gain, L.roomTone ? ENV_AUDIO.roomTone : 0, 0.8);
  const humOn = L.hum && (state.musicOn || state.tvOn);
  _setTarget(_room.humG.gain, humOn ? ENV_AUDIO.hum * (state.musicOn ? 1 : 0.6) : 0, 0.6);

  // Drips off the ledge outside while it rains and for a while after
  if (L.drips && roomOn && (env.raining || env.wetness > 0.25)) {
    _nextDrip -= dt;
    if (_nextDrip <= 0) {
      const heavy = Math.random() < 0.15;
      const pan = Math.random() < 0.5 ? -0.5 - Math.random() * 0.3 : 0.4 + Math.random() * 0.4;
      _burst(_room.outLp, { freq: 2200 + Math.random() * 2400, q: 6, level: (heavy ? 0.09 : 0.045) * (env.raining ? 1 : env.wetness), dur: heavy ? 0.05 : 0.025, pan });
      const [a, b] = ENV_AUDIO.dripEvery;
      _nextDrip = (a + Math.random() * (b - a)) * (env.storm.on ? 0.6 : 1) / Math.max(0.3, env.raining ? 1 : env.wetness);
    }
  }
  // Now and then the building settles, or water moves in a neighbour's pipes
  if (L.settle && roomOn) {
    _nextSettle -= dt;
    if (_nextSettle <= 0) {
      if (Math.random() < 0.6) {
        _thump(_room.out, { freq: 52 + Math.random() * 20, level: 0.05, dur: 0.12 });
        _burst(_room.out, { at: 0.01, freq: 900, q: 2, level: 0.012, dur: 0.03, pan: Math.random() - 0.5 });
      } else {
        const t0 = actx.currentTime;
        const src = actx.createBufferSource(); src.buffer = _noise(); src.loop = true;
        const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 380 + Math.random() * 200; bp.Q.value = 3;
        const g = actx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.025, t0 + 1.2);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.6);
        src.connect(bp); bp.connect(g); g.connect(_room.out);
        src.start(t0, Math.random() * 3); src.stop(t0 + 3.7);
      }
      const [a, b] = ENV_AUDIO.settleEvery;
      _nextSettle = a + Math.random() * (b - a);
    }
  }
  if (_city) _trains(env, open);
  _objectSounds(state);
}
