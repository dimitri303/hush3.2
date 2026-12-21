import { roomBalance, thunderPan } from '../render/detail.js';
import { createFoley } from './foley.js';
import { createCitySoundTracker } from './city-sound.js';
import { advanceHifi, createMeters } from './hifi-motion.js';
import { exposedTrain, carPitch } from '../scene/districts.js';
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
let tvBus = null;
let musicBus    = null;
let weatherBus  = null;
let cityBus     = null;
let cyberBus    = null;
let samples = null;
const citySounds = createCitySoundTracker();
const cityPlayback = {
  start: (cue, spatial, offset) => samples?.play(cue.key, _cityWinLp, {group: 'city', spatial, rate: cue.rate, offset}),
  stop: () => samples?.stop('city'),
  isPlaying: () => !!samples?.isPlaying('city'),
  update: (spatial) => samples?.updateSpatial('city', spatial),
};
let roomBus     = null; // v3.2: object sounds only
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
const BUS_DEFAULT = { tv: 0.85, master: 0.85, music: 0.80, weather: 1.15, city: 0.50, room: 0.70 };
const VOL_KEY = 'hush.volume.v1';
const _vol = { tv: 0.55, master: 1, music: 1, weather: 1, city: 1, room: 1 };
try { Object.assign(_vol, JSON.parse(localStorage.getItem(VOL_KEY) || '{}')); } catch { /* ignore */ }

export function getVolume(key) { return _vol[key] ?? 1; }
export function setVolume(key, v) {
  if (!(key in _vol)) return;
  _vol[key] = Math.max(0, Math.min(1.5, +v || 0));
  try { localStorage.setItem(VOL_KEY, JSON.stringify(_vol)); } catch { /* ignore */ }
  const bus = { tv: tvBus, master: masterBus, music: musicBus, weather: weatherBus, city: cityBus, room: roomBus }[key];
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
  tvBus = actx.createGain(); tvBus.gain.value = BUS_DEFAULT.tv * _vol.tv;
  tvBus.connect(masterBus);
  roomBus.connect(masterBus);
  samples = createFoley(actx);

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
  if (actx && !_room) _room = _buildRoom();
  _objectSounds(state);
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

  // ── Distant traffic ──
  _syncCity();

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
    if (!_stationOk) stationSignature();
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
  const open = _fx.cinematicDetail ? Math.max(0,Math.min(1,Number(opts.windowOpen)||0)) : Number(Number(opts.windowOpen)> .5);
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
  const top = (260 + 260*open) * (0.55 + 0.6 * near);
  lp.frequency.setValueAtTime(top, now + delay);
  lp.frequency.exponentialRampToValueAtTime(90, now + delay + dur);
  const g = actx.createGain();
  const peak = (0.55 + .35*open) * intensity;
  g.gain.setValueAtTime(0.0001, now);
  g.gain.setValueAtTime(0.0001, now + delay);
  g.gain.exponentialRampToValueAtTime(peak, now + delay + 0.12 + Math.random() * 0.25);
  g.gain.exponentialRampToValueAtTime(peak * 0.35, now + delay + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
  src.connect(lp); lp.connect(g);
  const pan = _fx.cinematicDetail && actx.createStereoPanner?.();
  if (pan) {
    pan.pan.value=thunderPan(opts.x ?? .5,near);
    g.connect(pan).connect(weatherBus);
  } else g.connect(weatherBus);
  src.onended=()=>{src.disconnect();lp.disconnect();g.disconnect();pan?.disconnect?.();};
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

// Traffic is the only continuous city layer. Stream the field recording through
// the same window and City controls as the trains. No oscillator or random FX.
let _city = null;
let _cityWinLp = null, _cityWinGain = null;
const CITY_LEVEL = 0.22;

function _syncCity() {
  if (!actx) return;
  if (!_city) {
    const out = actx.createGain();
    out.gain.value = 0;
    _cityWinLp = actx.createBiquadFilter();
    _cityWinLp.type = 'lowpass';
    _cityWinLp.frequency.value = 650;
    _cityWinLp.Q.value = 0.5;
    _cityWinGain = actx.createGain();
    _cityWinGain.gain.value = 0.4;
    out.connect(_cityWinLp);
    _cityWinLp.connect(_cityWinGain);
    _cityWinGain.connect(cityBus);
    const traffic = new Audio('assets/ambience/traffic.mp3');
    traffic.loop = true;
    const level = actx.createGain();
    level.gain.value = 1;
    const pan = actx.createStereoPanner?.();
    // A wet road has a little more tyre hiss. Keep the window filter downstream.
    const road = actx.createBiquadFilter();
    road.type = 'highshelf';
    road.frequency.value = 850;
    road.gain.value = 0;
    actx.createMediaElementSource(traffic).connect(road);
    road.connect(level);
    if (pan) { level.connect(pan); pan.connect(out); }
    else level.connect(out);
    _city = { out, traffic, level, pan, road };
    out.gain.setTargetAtTime(CITY_LEVEL, actx.currentTime, 0.65);
  }
  if (_city.traffic.paused && !_city.traffic.error) {
    _city.traffic.play().catch(e => console.warn('[hush audio] traffic play:', e));
  }
}

function _traffic(env) {
  _setTarget(_city.road.gain, -1.5 + env.wetness * 4 - (env.snowing ? 3 : 0), 3);
  const pass = env.passing[0];
  const near = pass ? Math.sin(Math.PI * pass.p) * pass.a : 0;
  const balance = pass ? (2 * pass.p - 1) * pass.dir * near : 0;
  const base = 0.65 + env.routine.traffic * 0.6;
  _setTarget(_city.level.gain, envAudioDebug.layers.traffic ? base + 0.28 * near : 0, 0.35);
  if (_city.pan) _setTarget(_city.pan.pan, 0.36 * balance, 0.25);
}

// ── Debug panel access ────────────────────────────────

export function getAudioBuses() {
  if (!actx) return null;
  return { masterBus, tvBus, musicBus, weatherBus, cityBus, cyberBus, roomBus, vinylGain, lightRainGain };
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
// that is actually passing, the strike that was actually seen. The traffic recording and
// weather stay independent of the music analyser.
//
// Bus use: city sounds (traffic bed, trains) → cityBus through the window
// filter; rain drips → weatherBus through the window;
// object sounds → roomBus (its own volume slider). Nothing here touches
// musicBus, so the speakers still move only with the music.

const ENV_AUDIO = {
  rainFreq: [RAIN_FREQ_CLOSED, RAIN_FREQ_OPEN], rainGain: [RAIN_GAIN_CLOSED, RAIN_GAIN_OPEN],
  cityFreq: [650, 9000], cityGain: [0.4, 1.0],
  trainLevel: 0.5, dripEvery: [0.7, 4.5],
};
export const envAudioDebug = { solo: null, layers: { traffic: true, trains: true, drips: true, foley: true } };

let _room = null;          // switches and rain drips
let _trainNodes = new Map(); // train id → { src, lp, g, pan, clackAt }
let _nextDrip = 2, _envLastT = 0;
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
  // Sounds made in the room (switches, the window) go straight to the room bus
  const foley = actx.createGain(); foley.gain.value = 1; foley.connect(roomBus);
  // Outside sounds that arrive through the window (drips on the sill)
  const outLp = actx.createBiquadFilter(); outLp.type = 'lowpass'; outLp.frequency.value = 2000;
  const outG = actx.createGain(); outG.gain.value = 0.5;
  outLp.connect(outG); outG.connect(weatherBus);
  return { foley, outLp, outG };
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
  if (!envAudioDebug.layers.foley || !_fx.objectSounds) {
    for (const group of ['window', 'lamp', 'tv', 'needle']) samples?.stop(group);
    return;
  }
  if (!p || !actx || !_room) return;
  const d = _room.foley;
  if (p.musicOn !== state.musicOn) {
    // amplifier power relay: a solid click, then the speakers' soft thump
    _burst(d, { freq: 1800, q: 4, level: 0.06, dur: 0.015, pan: -0.1 });
    _burst(d, { at: 0.018, freq: 900, q: 3, level: 0.04, dur: 0.02, pan: -0.1 });
    if (state.musicOn) _thump(d, { at: 0.35, freq: 48, level: 0.05, dur: 0.18 });
  }
  if (state.musicOn && state.musicSource === 'vinyl' && (!p.musicOn || p.src !== 'vinyl')) {
    if (!samples?.play('needle', d, {at: 0.15})) {
      // the needle setting down, a little surface noise as it finds the groove
      _thump(d, { at: 0.55, freq: 90, level: 0.05, dur: 0.07 });
      for (let i = 0; i < 9; i++) _burst(d, { at: 0.6 + Math.random() * 1.1, freq: 3000 + Math.random() * 3000, q: 1, level: 0.012 + Math.random() * 0.012, dur: 0.006 });
    }
  }
  if ((!state.musicOn || state.musicSource !== 'vinyl') && p.musicOn && p.src === 'vinyl') samples?.stop('needle');
  if (p.tvOn !== state.tvOn && !samples?.play(state.tvOn ? 'tvOn' : 'tvOff', d, {group: 'tv'})) {
    // CRT: relay thunk and the brief rush of the tube on; a soft pop off
    _burst(d, { freq: 1400, q: 3, level: 0.04, dur: 0.012, pan: 0.6 });
    if (state.tvOn) { _thump(d, { at: 0.02, freq: 55, level: 0.08, dur: 0.25 }); _burst(d, { at: 0.05, freq: 5000, q: 0.5, level: 0.02, dur: 0.35, type: 'highpass', pan: 0.6 }); }
    else _thump(d, { at: 0.01, freq: 80, level: 0.04, dur: 0.08 });
  }
  if (p.lampOn !== state.lampOn && !samples?.play('lamp', d)) {
    _burst(d, { freq: 2600, q: 5, level: 0.05, dur: 0.01, pan: -0.55 });
    _burst(d, { at: 0.012, freq: 1200, q: 3, level: 0.03, dur: 0.02, pan: -0.55 });
  }
  if (p.winOpen !== state.winOpen && !samples?.play(state.winOpen ? 'windowOpen' : 'windowClose', d, {group: 'window'})) {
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
  if (_fx.trains !== false && envAudioDebug.layers.trains && !document.hidden) {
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
      const exposure = exposedTrain(tr);
      const mid = tr.x - tr.dir * tr.cars * carPitch / (2 * 1071);
      const inView = Math.max(0, 1 - Math.max(0, Math.abs(mid - 0.5) - 0.5) / 0.35);
      const speed = tr.v / Math.max(1, tr.vMax);
      const level = ENV_AUDIO.trainLevel * inView * (0.3 + 0.7 * exposure) * (0.25 + 0.75 * speed);
      _setTarget(n.g.gain, level, 0.4);
      _setTarget(n.lp.frequency, 130 + 120 * speed + 100 * exposure + 150 * open, 0.4);
      if (n.pan) _setTarget(n.pan.pan, Math.max(-0.8, Math.min(0.8, (mid - 0.5) * 1.4)), 0.3);
      // rail joints: pairs of soft knocks, faster with speed
      if (speed > 0.15 && exposure > 0.03 && _envLastT >= n.clackAt) {
        const gap = carPitch / tr.v;
        const dest = n.pan || _city.out;
        _burst(dest, { at: 0.02, freq: 700, q: 2, level: 0.045 * exposure * speed, dur: 0.04 });
        _burst(dest, { at: 0.16, freq: 600, q: 2, level: 0.035 * exposure * speed, dur: 0.04 });
        n.clackAt = _envLastT + gap;
      }
    }
  }
  for (const [id, n] of _trainNodes) {
    if (want.has(id)) continue;
    _stopTrain(id, n);
  }
}

function _stopTrain(id, n) {
  const t = actx.currentTime;
  n.g.gain.cancelScheduledValues(t);
  n.g.gain.setTargetAtTime(0, t, 0.045);
  n.src.stop(t + 0.3);
  _trainNodes.delete(id);
}

// The animation clock stops in a hidden tab. Let music, weather and distant
// traffic play, but never leave a passing train looping or the traffic panned.
export function releaseMovingAudio() {
  samples?.stop('city');
  if (actx) citySounds.reset(actx.currentTime, cityPlayback);
  for (const [id, n] of _trainNodes) _stopTrain(id, n);
  if (_city) {
    _setTarget(_city.level.gain, envAudioDebug.layers.traffic ? 0.9 : 0, 0.4);
    if (_city.pan) _setTarget(_city.pan.pan, 0, 0.25);
  }
}

let _fx = {};
export function setAudioFx(fx) { _fx = fx; }

export function updateEnvironmentAudio(env, state, events) {
  if (!actx || actx.state !== 'running') return;
  if (!_city) _syncCity();
  _traffic(env);
  if (!_room) _room = _buildRoom();
  const now = actx.currentTime;
  const dt = _envLastT ? Math.min(0.5, now - _envLastT) : 0.1;
  _envLastT = now;
  const ease = (x) => x * x * (3 - 2 * x);
  const open = ease(Math.max(0, Math.min(1, state.winAnim || 0)));
  const mix = _fx.cinematicDetail ? roomBalance(state,_vol) : {city:1,rain:1};

  // Window acoustics, following the pane as it moves
  if (lightRainFilter) {
    _setTarget(lightRainFilter.frequency, _expLerp(ENV_AUDIO.rainFreq[0], ENV_AUDIO.rainFreq[1], open), 0.1);
    _setTarget(_rainWin.gain, _lerp(ENV_AUDIO.rainGain[0], ENV_AUDIO.rainGain[1], open)*mix.rain, _fx.cinematicDetail ? .25 : .1);
  }
  _setTarget(_cityWinLp.frequency, _expLerp(ENV_AUDIO.cityFreq[0], ENV_AUDIO.cityFreq[1], open), 0.1);
  _setTarget(_cityWinGain.gain, _lerp(ENV_AUDIO.cityGain[0], ENV_AUDIO.cityGain[1], open)*mix.city, _fx.cinematicDetail ? .25 : .1);
  _setTarget(_room.outLp.frequency, _expLerp(1400, 9000, open), 0.1);
  _setTarget(_room.outG.gain, _lerp(0.35, 1, open), 0.1);

  const L = envAudioDebug.layers;
  // Drips off the ledge outside while it rains and for a while after
  if (L.drips && _fx.roomSounds !== false && (env.raining || env.wetness > 0.25)) {
    _nextDrip -= dt;
    if (_nextDrip <= 0) {
      const heavy = Math.random() < 0.15;
      const pan = Math.random() < 0.5 ? -0.5 - Math.random() * 0.3 : 0.4 + Math.random() * 0.4;
      _burst(_room.outLp, { freq: 2200 + Math.random() * 2400, q: 6, level: (heavy ? 0.09 : 0.045) * (env.raining ? 1 : env.wetness), dur: heavy ? 0.05 : 0.025, pan });
      const [a, b] = ENV_AUDIO.dripEvery;
      _nextDrip = (a + Math.random() * (b - a)) * (env.storm.on ? 0.6 : 1) / Math.max(0.3, env.raining ? 1 : env.wetness);
    }
  }
  if (_city) _trains(env, open);
  // New city pass-by samples share the existing window filter and City volume.
  const cityEnabled = _fx.citySoundEvents !== false && L.traffic && !document.hidden && _vol.city > 0 && _vol.master > 0;
  citySounds.tick({
    now, enabled: cityEnabled,
    flights: _fx.flyingCars === false ? [] : env.airCars,
    passes: _fx.passingLight === false ? [] : env.passing,
    response: _fx.response && _fx.rareEvents && !env.reduced ? events?.get('response') : null,
  }, cityPlayback);
}

// Short station signatures only at tune-in. No scheduled interruptions.
import { broadcast } from '../scene/media.js';
function stationSignature() {
  if (!musicBus || actx?.state !== 'running' || !broadcast.ident) return;
  const root = [196,220,247,165,185,147,147,147,165,165,233,175,208][broadcast.brand] ?? 196;
  for (const [i, ratio] of [1,1.5,2].entries()) {
    const source = actx.createOscillator(), gain = actx.createGain();
    const t = actx.currentTime+i*.17;
    source.frequency.value=root*ratio;
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(.027,t+.035);
    gain.gain.exponentialRampToValueAtTime(.0001,t+.64);
    source.connect(gain).connect(musicBus);
    source.start(t);
    source.stop(t+.65);
  }
}

export function distantPop(open) {
  if (!actx || actx.state!=='running') return;
  const src=actx.createBufferSource(), filter=actx.createBiquadFilter(), gain=actx.createGain();
  const t=actx.currentTime;
  src.buffer=_noise();
  filter.frequency.value=155+open*115;
  gain.gain.setValueAtTime(.055+.05*open,t);
  gain.gain.exponentialRampToValueAtTime(.0001,t+.87);
  src.connect(filter).connect(gain).connect(cityBus);
  src.start(t);
  src.stop(t+.9);
}

let meterTap;
export function updateHifiMotion(state, dt, reduced) {
  const active = !reduced && state.musicOn && actx?.state === 'running';
  const vinyl = active && state.musicSource === 'vinyl' && !vinylEl.paused &&
    !vinylEl.seeking && vinylEl.readyState >= 2;
  const radio = active && state.musicSource === 'radio' && _radioRouted &&
    _radioEl === _corsEl && _radioEl && !_radioEl.paused;
  const signal = (vinyl || radio) && _vol.master > 0 && _vol.music > 0;
  if (signal && !meterTap) meterTap = createMeters(actx, musicBus);
  advanceHifi(state, dt, vinyl, signal ? meterTap : null, _fx.cinematicDetail, reduced);
}
