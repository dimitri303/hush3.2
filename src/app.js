import { themeVeil } from './render/detail.js';
import { signs } from './render/sign-video.js';
import { createDecemberCampaign,drawTowerPoster } from './render/december.js';
import { createChristmas } from './ui/christmas.js';
import { advanceRain, rainSlope } from './scene/weather-motion.js';
import { createState, createUi } from './core/state.js';
import { createPresenceToast } from './ui/presence-toast.js';
import { initGuestbook, openGuestbook } from './ui/guestbook.js';
import { images, loadAssets } from './assets/loader.js';
import { createLayout, hotspots, tracks } from './scene/config.js';
import { liveWeatherStatus, londonMinutes, sceneHourFor, startLiveWeather } from './scene/live-env.js';
import { createAmbient } from './ui/ambient.js';
import { createMenu } from './ui/menu.js';
import { init as init_sceneFx, drawRoomFx, fxSettings, setFx } from './render/scene-fx.js';
import { createEnvironment } from './scene/environment.js';
import { createVesperPlayer } from './scene/vesper-player.js';
import { createReplay, premiereBlock } from './scene/vesper.js';
import { EVENT_TUNING, createEventScheduler } from './scene/events.js';
import { initCityLife, addedLightOn, drawCityLifeDebug, occupancyStats, painted } from './render/city-life.js';
import { initGlass, glassDebug, glassStats } from './render/glass.js';

let settingsMenu = null; // set once the menu is wired (see createMenu below)
import { restoreSettings, saveSettings } from './core/settings.js';
import { clamp, lerp, ease, rr, gaussian, mixColor } from './core/math.js';
import { setupDebugControls } from './debug/controls.js';
import { createBloomPass } from './render/passes/bloom.js';
import { createAtmospherePass } from './render/passes/atmosphere.js';
import { createLightWrapPass } from './render/passes/light-wrap.js';
import { createMaterialPass } from './render/passes/material.js';
import { createColourGradePass } from './render/passes/colour-grade.js';
import { createLensPass } from './render/passes/lens.js';
import { createRepaintGate, lightStep } from './render/passes/repaint-gate.js';
import { lampEnvelope, settle } from './render/mastering.js';
import { createReflectionPass } from './render/passes/reflection.js';
import { createContactShadowPass } from './render/passes/contact-shadows.js';
import { createDepthPolishPass } from './render/passes/depth-polish.js';
import { setupUiControls } from './ui/controls.js';
import { updateHifiMotion, ensureAudioContext, syncAudioToState, getAudioBuses, getMusicAnalyser, getRadioStationName, triggerThunder, setRadioStatusHandler, updateEnvironmentAudio, releaseMovingAudio, setAudioFx, envAudioDebug } from './audio/engine.js';

// v3.1: honour the OS 'Reduce motion' setting (no drift, gentler lightning)
const reduceMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const prefersReducedMotion = () => !!reduceMotionQuery?.matches;
import {
  initCityFx, getCityFxNightFactor,
  drawAnimatedCityBillboards, drawCityWindowLights, drawCityFxDebugOverlay,
  cityFxSettings, billboardQuads, CITY_BILLBOARDS, cityFxState,
  saveToStorage as saveCityFxToStorage, ensureLightsDensity,
  resetBillboard, resetAllCityFx,
  lightMasks, CITY_LIGHT_MASKS, resetMaskZones, invalidateLightCache,
  cityDiag, setLightSchedule, setBillboardEnv,
} from './render/city-fx.js';
import {
  cityClaritySettings, getAtmMult, getRefMult, getGlassMult, getDepthMult,
  drawSkylineClarityPass, drawAtmosphereInfluence,
  saveClaritySettings, resetClaritySettings,
} from './render/city-clarity.js';
import {
  moonFxSettings, getMoonPos, drawMoonPathDebug,
  saveMoonFxSettings, resetMoonFxSettings,
} from './render/moon-fx.js';
import {
  speakerDrivers, DRIVER_LIST, readSpeakerEnergy,
  drawSpeakerDrivers, drawSpeakerCalibOverlay, saveSpeakerDrivers,
} from './render/speaker-drivers.js';
import { RW, RH } from './core/constants.js';
import { init as init_window, bindFrame as bindFrame_window, cityCrop, NEON_ANCHORS, checkCssScaling, drawCityDirect, drawForegroundFrame, drawRoom, drawWindowView, droneLights, logCityRenderData, rainLayers, setWindX, snowFlakes, windX } from './render/window-view.js';
import { init as init_props, bindFrame as bindFrame_props, drawAtmosphere, drawChair, drawClockAsset, drawCube, drawGuestbook, drawHeadphones, drawHifiRack, drawLamp, drawPlant, drawReactiveLighting, drawRecordPlayer, drawSpeakers, drawTV, drawTableAndProps } from './render/props.js';
import { init as init_cinematic, bindFrame as bindFrame_cinematic, drawCinematicGradePass, drawFloorAndObjectPolishPass, drawMicroLifePass, drawTvCrtIntegrationPass, drawWindowGlassRichnessPass } from './render/cinematic.js';
import { init as init_debug, bindFrame as bindFrame_debug, drawDebugLayout, drawScaleGuides, drawShadowAnchorDebug, formatDebugLine, getDebugRect } from './debug/layout-overlay.js';

const canvas = document.getElementById('c');
let cx = canvas.getContext('2d');

// Hidden video element for anime channel
const animeVideo = document.createElement('video');
const ANIME_VIDEO_SRC = 'assets/anime-video.mp4'; // v3.1: src set on first play
const ANIME_START_DELAY_MS = 4000; // v3.1: let the room load first
let _animeStartTimer = null;

// ── GFX / BLOOM SETTINGS ──────────────────────────────
const gfx = {
  debug: false,
  mastering: fxSettings.mastering,
  bloom: true,
  bloomPreview: false,
  bloomStrength: 0.55,
  bloomBlur: 14,
  contactShadows: true,
  contactPreview: false,
  contactStrength: 0.75,
  aoStrength: 0.45,
  atmosphere: true,
  atmospherePreview: false,
  floorHazeStrength: 0.30,
  midHazeStrength: 0.22,
  backFogStrength: 0.18,
  lightWrap: true,
  lightWrapPreview: false,
  wrapWindowStrength: 0.28,
  wrapLampStrength: 0.22,
  wrapTvStrength: 0.20,
  wrapAmbientStrength: 0.16,
  materialResponse: true,
  materialPreview: false,
  materialStrength: 0.55,
  woodSheenStrength: 0.45,
  glassSheenStrength: 0.50,
  metalGlintStrength: 0.38,
  leatherSheenStrength: 0.30,
  reflections: true,
  reflectionsPreview: false,
  floorReflectionStrength: 0.28,
  tableReflectionStrength: 0.22,
  tvReflectionStrength: 0.18,
  holoReflectionStrength: 0.25,
  lampReflectionStrength: 0.16,
  colourGrade: true,
  gradePreview: false,
  gradeStrength: 0.42,
  contrastStrength: 0.18,
  shadowTintStrength: 0.20,
  warmMidStrength: 0.12,
  cyanLiftStrength: 0.10,
  vignetteStrength: 0.34,
  vignetteSize: 0.72,
  supersampling: false,
  supersampleScale: 1.25,
  renderQuality: true,
  qualityMode: '900p',
  adaptiveQuality: true,
  fpsCap: (() => { try { return Number(localStorage.getItem('hush.fpsCap')) === 60 ? 60 : 30; } catch { return 30; } })(),
  renderScale: 1.0,
  lensTreatment: true,
  lensPreview: false,
  grain: true,
  grainStrength: 0.042,
  chromaticAberration: true,
  chromaStrength: 0.35,
  chromaEdgeOnly: true,
  halation: true,
  halationStrength: 0.11,
  halationBlur: 10,
  scanTexture: false,
  scanTextureStrength: 0.025,
  microMotion: true,
  microMotionStrength: 0.55,
  neonBreathStrength: 0.35,
  lampFlickerStrength: 0.18,
  tvFlickerStrength: 0.28,
  hazeDriftStrength: 0.22,
  reflectionShimmerStrength: 0.24,
  materialShimmerStrength: 0.12,
  depthPolish: true,
  depthPreview: false,
  depthStrength: 0.32,
  backgroundSoftness: 0.20,
  foregroundSoftness: 0.14,
  midgroundClarity: 0.18,
  depthVignetteStrength: 0.16,
  sources: { city: true, window: true, tv: true, holo: true, hifi: true },
  shadows: {
    chair: true, lamp: true, hifi: true, turntable: true,
    headphones: false, // disabled — keep for re-enable
    tv: true, table: true, mug: true,
    remote: false, // disabled — set to true to re-enable
    books: true, holo: true, clock: true, plant: true,
    leftSpeaker: true, rightSpeaker: true,
    guestbook: true
  },
  wraps: {
    chair: true, lamp: true, hifi: true, turntable: true,
    tv: true, books: true, mug: true, table: true, holo: true, clock: true, plant: true
  },
  materials: {
    chair: true, hifi: true, turntable: true, tv: true,
    table: true, mug: true, books: true, holo: true, floor: true, clock: true, plant: true
  },
  reflectionSources: {
    window: true, city: true, tv: true, holo: true, lamp: true, hifi: true
  },
  presenceToasts: true,
  transitioning: false,
  showShadowAnchors: false,
};

// Speaker driver calibration state
let _speakerCalibMode   = false;
let _speakerCalibActive = 0;
let _speakerEnergy      = { bass: 0, treble: 0 };

const THEMES = {
  classic: {
    stroke: (a) => `rgba(190,160,255,${a})`,
    fill:   (a) => `rgba(190,160,255,${a})`,
    glow:   (a) => `rgba(150,110,255,${a})`,
    filter: '',
  },
  'cool-world': {
    stroke: (a) => `rgba(0,240,255,${a})`,
    fill:   (a) => `rgba(255,0,185,${a})`,
    glow:   (a) => `rgba(140,0,255,${a})`,
    filter: 'contrast(1.32) saturate(1.58) hue-rotate(4deg) brightness(0.90) ',
  },
};

const themeTransition = { active: false, t: 0, dur: 0.44 };

// Offscreen bloom canvas
const glowCanvas = document.createElement('canvas');
glowCanvas.width  = RW;
glowCanvas.height = RH;
const gx = glowCanvas.getContext('2d');

// Offscreen contact shadow canvas
const shadowCanvas = document.createElement('canvas');
shadowCanvas.width  = RW;
shadowCanvas.height = RH;
const sx = shadowCanvas.getContext('2d');

// Offscreen atmosphere canvas
const airCanvas = document.createElement('canvas');
airCanvas.width  = RW;
airCanvas.height = RH;
const ax = airCanvas.getContext('2d');

// Offscreen light wrap canvas
const lightCanvas = document.createElement('canvas');
lightCanvas.width  = RW;
lightCanvas.height = RH;
const lx = lightCanvas.getContext('2d');

// Offscreen material response canvas
const materialCanvas = document.createElement('canvas');
materialCanvas.width  = RW;
materialCanvas.height = RH;
const mx = materialCanvas.getContext('2d');

// Offscreen reflection canvas
const reflectionCanvas = document.createElement('canvas');
reflectionCanvas.width  = RW;
reflectionCanvas.height = RH;
const rx = reflectionCanvas.getContext('2d');

// Offscreen colour grade canvas
const gradeCanvas = document.createElement('canvas');
gradeCanvas.width  = RW;
gradeCanvas.height = RH;
const grx = gradeCanvas.getContext('2d');

// Offscreen lens treatment canvas
const lensCanvas = document.createElement('canvas');
lensCanvas.width  = RW;
lensCanvas.height = RH;
const lnx = lensCanvas.getContext('2d');

// Small grain tile — 256×256, regenerated ~12fps, tiled over the scene
const grainTileCanvas = document.createElement('canvas');
grainTileCanvas.width  = 256;
grainTileCanvas.height = 256;
const ngx = grainTileCanvas.getContext('2d');

// Offscreen depth polish canvas
const depthCanvas = document.createElement('canvas');
depthCanvas.width  = RW;
depthCanvas.height = RH;
const dx = depthCanvas.getContext('2d');
// Offscreen render target — drawn at up to 2x then downsampled to visible canvas.
// All logical coordinates (layout, hitboxes, debug) remain 1920x1080.
const renderCanvas = document.createElement('canvas');
renderCanvas.width  = RW;
renderCanvas.height = RH;
const rcx = renderCanvas.getContext('2d');
// Keep a stable reference to the visible context for interaction and CSS sizing
const visibleCtx = canvas.getContext('2d');
let frameCount = 0;
let avgFrameMs = 16.7;
let avgWorkMs = 8;
let debugPanel = { sync: () => {} };
let lowFpsStreak = 0;
let highFpsStreak = 0;
let adaptiveCooldown = 0;
let heavyPassTimer = 0;
let lensPassTimer = 0;
let contactPassTimer = 0;
let cameraTransitionTimer = 0;
let lastClockMinute = -1;
let lastTimeModeLabel = '';
let lastTimeChip = '';

const QUALITY_MODES = {
  '720p':  { label: '720p Performance', scale: 2 / 3 },
  '900p':  { label: '900p Balanced',    scale: 5 / 6 },
  '1080p': { label: '1080p Quality',    scale: 1     },
};

function getRenderScale() {
  const base = (QUALITY_MODES[gfx.qualityMode] || QUALITY_MODES['1080p']).scale;
  // Supersampling only active at 1080p — below that quality takes priority
  const ss = (gfx.supersampling && gfx.qualityMode === '1080p')
    ? Math.min(2, Math.max(1, gfx.supersampleScale))
    : 1;
  return base * ss;
}

function getRenderWidth()  { return Math.round(RW * getRenderScale()); }
function getRenderHeight() { return Math.round(RH * getRenderScale()); }
function getQualityLabel() {
  const base = (QUALITY_MODES[gfx.qualityMode] || QUALITY_MODES['1080p']).label;
  return gfx.supersampling && gfx.qualityMode === '1080p'
    ? base + ` SS×${gfx.supersampleScale.toFixed(2)}`
    : base;
}

// Scale blur/shadow pixel values proportionally so they stay visually consistent
function scaledPx(px) { return px * getRenderScale(); }

// Pass canvas sizing: physically smaller at 720p/900p, same logical coordinates
function configurePassCanvas(passCanvas) {
  const rw = getRenderWidth();
  const rh = getRenderHeight();
  if (passCanvas.width !== rw || passCanvas.height !== rh) {
    passCanvas.width  = rw;
    passCanvas.height = rh;
  }
}

function resetPassContext(ctx) {
  const s = getRenderScale();
  ctx.setTransform(s, 0, 0, s, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
}

function resetLogicalTransform() {
  // v3.1: during a frame cx is always the render target at render scale,
  // whether that is rcx or (when sizes match) the visible canvas itself.
  const s = getRenderScale();
  cx.setTransform(s, 0, 0, s, 0, 0);
}

function configureSupersampleCanvas() {
  const s = getRenderScale();
  const rw = Math.round(RW * s);
  const rh = Math.round(RH * s);
  if (renderCanvas.width !== rw || renderCanvas.height !== rh) {
    renderCanvas.width  = rw;
    renderCanvas.height = rh;
  }
  gfx.renderScale = s;
  return s;
}

function beginSupersampledRender() {
  const scale = configureSupersampleCanvas();
  // v3.1: when the render size already equals the visible canvas size, draw
  // straight to it and skip the full-frame copy in endSupersampledRender.
  const offscreen = renderCanvas.width !== canvas.width || renderCanvas.height !== canvas.height;
  cx = offscreen ? rcx : visibleCtx;
  bindModules();
  cx.setTransform(scale, 0, 0, scale, 0, 0);
  cx.clearRect(0, 0, RW, RH);
  return { scale, offscreen };
}

function endSupersampledRender(info) {
  if (!info.offscreen) {
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx = visibleCtx;
    bindModules();
    return;
  }
  visibleCtx.save();
  visibleCtx.setTransform(1, 0, 0, 1, 0, 0);
  visibleCtx.clearRect(0, 0, canvas.width, canvas.height);
  visibleCtx.imageSmoothingEnabled = true;
  visibleCtx.imageSmoothingQuality = 'high';
  visibleCtx.drawImage(renderCanvas, 0, 0, renderCanvas.width, renderCanvas.height, 0, 0, canvas.width, canvas.height);
  visibleCtx.restore();
  cx = visibleCtx;
  bindModules();
}
animeVideo.loop = true;
animeVideo.muted = true;
animeVideo.playsInline = true;
animeVideo.preload = 'none';
animeVideo.style.display = 'none';
document.body.appendChild(animeVideo);

const UI = createUi();

// v3.1: frame cap chips in the bottom-left quality menu (choice is remembered)
const fpsChips = Array.from(document.querySelectorAll('[data-fps]'));
fpsChips.forEach((el) => el.addEventListener('click', () => {
  setFx("lowPower",false);
  gfx.fpsCap = Number(el.dataset.fps) === 60 ? 60 : 30;
  try { localStorage.setItem('hush.fpsCap', String(gfx.fpsCap)); } catch {}
  showLabel(`[ ${gfx.fpsCap} FPS ]`, '#b8f3ff', 1);
  updateUiState();
}));
UI.clock.style.display = 'none'; // hidden by default; Settings → Display → Clock shows it
createPresenceToast(() => gfx.presenceToasts && fxSettings.sceneNotes); // Settings → Effects → Building notes
initGuestbook();
initCityFx(timeProfile);

let SCALE = 1;
let focusUiTimer = null;
const state = createState();

// v3.2: the shared environment (city routine, storm, trains, passing light,
// wetness) and the rare-event scheduler. See src/scene/environment.js.
// envDebug holds the debug-only overrides (environment panel, debug mode).
const envDebug = { hourOverride: null, showCityLife: false, eventsPaused: false };
const env = createEnvironment({
  seed: (Date.now() / 1000) | 0,
  onThunder: ({ delay, near, x }) => triggerThunder({ delay, near, x, windowOpen: state.winAnim }),
});
import { distantPop } from './audio/engine.js';
import { tune, premiereAt, broadcast } from './scene/media.js';
let cityStorage;
try { cityStorage=localStorage; } catch {}
const events = createEventScheduler({ rng: env.rng, storage:cityStorage });
window.addEventListener('pagehide',events.persist);
document.addEventListener('visibilitychange',()=>{ if(document.hidden) events.persist(); });
events.enabled = fxSettings.rareEvents !== false;
restoreSettings(state);
const december = createDecemberCampaign();
const christmas = createChristmas(showLabel, () => setFocus(null));
try {
  const res=localStorage.getItem('hush.resolution');
  if(['720p','900p','1080p'].includes(res)) gfx.qualityMode=res;
} catch {}

// Reused every call — avoids a heap allocation per timeProfile() call.
const _tp = { day: 0, sunset: 0, night: 1, neon: 1.0 };
function timeProfile() {
  const w = state.timeBlend || { day: 0, sunset: 0, night: 1 };
  _tp.day    = w.day;
  _tp.sunset = w.sunset;
  _tp.night  = w.night;
  _tp.neon   = 0.10 * w.day + 0.55 * w.sunset + 1.0 * w.night;
  return _tp;
}

function mixRGB3(day,sunset,night){
  const tp=timeProfile();
  return [
    day[0]*tp.day+sunset[0]*tp.sunset+night[0]*tp.night,
    day[1]*tp.day+sunset[1]*tp.sunset+night[1]*tp.night,
    day[2]*tp.day+sunset[2]*tp.sunset+night[2]*tp.night,
  ];
}
function rgbaFromRGB(rgb,a){return `rgba(${rgb[0]|0},${rgb[1]|0},${rgb[2]|0},${a.toFixed(3)})`;}

const layout = createLayout(RW, RH);

// ── TEMP LAYOUT DEBUGGER ──────────────────────────────
// Set to false when the scene layout is locked.
let DEBUG_LAYOUT = false;
let debugTarget = 'hifi';

// ── HUMAN SCALE DEBUG ─────────────────────────────────
let DEBUG_SCALE = false;
// Preset floor positions — one per depth plane. x = horizontal, floorY = feet.
const scaleGuides = [
  { label: 'BACK WALL',  x: 960,  floorY: 510,  scale: 0.72, col: 'rgba(100,220,255,0.55)' },
  { label: 'RACK PLANE', x: 700,  floorY: 620,  scale: 0.92, col: 'rgba(180,100,255,0.55)' },
  { label: 'TABLE PLANE',x: 960,  floorY: 760,  scale: 1.18, col: 'rgba(255,180,80,0.55)'  },
  { label: 'FOREGROUND', x: 960,  floorY: 900,  scale: 1.40, col: 'rgba(100,255,160,0.55)' },
];
let scaleGuideIndex = 0; // which guide is active / draggable

const debugTargets = [
  'win',
  'hifi',
  'rackDisplay',
  // 'rackKnobs',
  'recordPlayer',
  'recordSleeve',
  // 'headphones',  // disabled — keep for re-enable
  'leftSpeaker',
  'rightSpeaker',
  'tv',
  'screen',
  'chair',
  'lamp',
  'table',
  'mug',
  'remote',
  'books',
  'cube',
  'cubeGlow',
  'moon',
  'lampMouth',
  'lampTarget',
  'tvGlowOrigin',
  'tvGlowSpill',
  'hifiGlowOrigin',
  'hifiGlowSpill',
  'clock',
  'clockScreen',
  'plant',
  'guestbook',
  'hit.window', 'hit.hifi', 'hit.tv', 'hit.holo', 'hit.lamp', 'hit.clock',
  'focus.window', 'focus.hifi', 'focus.tv', 'focus.holo', 'focus.lamp', 'focus.clock'
];


// No-op — hit/focus boxes are now independent of layout
function syncHotspotsFromLayout() {}

function hotspotRect(h, kind = 'hit') {
  if (!h) return null;
  return h[kind] || h.hit || h.focus || null;
}

function hotspotCentre(h, kind = 'focus') {
  const r = hotspotRect(h, kind) || hotspotRect(h, 'hit');
  if (!r) return { x: RW / 2, y: RH / 2 };
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}


function resize() {
  const sx = innerWidth / RW;
  const sy = innerHeight / RH;
  SCALE = Math.min(sx, sy);
  const dpr = window.devicePixelRatio || 1;
  canvas.width  = Math.round(RW * SCALE * dpr);
  canvas.height = Math.round(RH * SCALE * dpr);
  canvas.style.width  = `${RW * SCALE}px`;
  canvas.style.height = `${RH * SCALE}px`;
  applyFocusTransform(true);
}
addEventListener('resize', resize);

function updateClock(dt) {
  if (state.timeCycle) {
    const elapsedMinutes = ((performance.now() - state.cycleAt) / 1000) * 5;
    state.currentMinutes = (state.cycleMinutesBase + elapsedMinutes) % 1440;
  } else if (state.timeMode === 'auto') {
    // v3.1: AUTO follows the London clock (see src/scene/live-env.js)
    state.currentMinutes = londonMinutes();
  }

  if (state.timeMode === 'day') state.currentMinutes = 13 * 60;
  if (state.timeMode === 'sunset') state.currentMinutes = 18 * 60 + 25;
  if (state.timeMode === 'night') state.currentMinutes = 22 * 60 + 47;

  const h = Math.floor(state.currentMinutes / 60) % 24;
  const m = Math.floor(state.currentMinutes % 60);
  const minuteKey = h * 60 + m;
  if (minuteKey !== lastClockMinute) {
    lastClockMinute = minuteKey;
    UI.clkTxt.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  // v3.1: in AUTO, light follows today's real London sunrise and sunset
  const liveSun = state.timeMode === 'auto' && !state.timeCycle;
  const hour = liveSun ? sceneHourFor(state.currentMinutes) : state.currentMinutes / 60;
  const day = gaussian(hour, 13, 4.4);
  // Dawn: a softer, shorter warm glow at sunrise (scene hour 7.6), using the
  // sunset palette so the room's warm styling carries over to the morning.
  const dawn = gaussian(hour, 7.6, 0.8) * 0.7;
  const sunset = gaussian(hour, 18.4, 1.35) * 1.5 + dawn;
  const night = Math.max(gaussian(hour, 23.4, 4.0), gaussian(hour, 3.0, 3.2));
  const total = Math.max(0.001, day + sunset + night);
  state.timeBlend.day = day / total;
  state.timeBlend.sunset = sunset / total;
  state.timeBlend.night = night / total;

  const dom = dominantTimeMode();
  const mode = state.timeCycle ? 'CYCLE' : (dom === 'sunset' && hour < 12 ? 'DAWN' : dom.toUpperCase());
  if (mode !== lastTimeModeLabel) {
    lastTimeModeLabel = mode;
    UI.timeTxt.textContent = mode;
  }
  const activeChip = state.timeCycle ? 'cycle' : state.timeMode;
  if (activeChip !== lastTimeChip) {
    lastTimeChip = activeChip;
    UI.timeChips.forEach((el) => el.classList.toggle('on', el.dataset.time === activeChip));
  }
}

const _TM_KEYS = ['day', 'sunset', 'night'];
function dominantTimeMode() {
  const w = state.timeBlend;
  let best = _TM_KEYS[0], bestV = w[best];
  for (let i = 1; i < _TM_KEYS.length; i++) {
    const v = w[_TM_KEYS[i]];
    if (v > bestV) { best = _TM_KEYS[i]; bestV = v; }
  }
  return best;
}


// ── MICRO-MOTION SYSTEM ───────────────────────────────
// "Ambient life, not animation." All values stay close to 1 — multiplicative modifiers only.
const micro = {
  lampWarmth: 1, tvPulse: 1, neonPulse: 1, holoPulseMul: 1,
  hazeDriftX: 0, hazeDriftY: 0,
  reflectionShimmer: 1, materialShimmer: 1,
  lastRandomFlicker: 0, randomTvFlicker: 1, randomLampFlicker: 1
};

function microEnabled() { return gfx.microMotion && gfx.microMotionStrength > 0; }

// cx is a `let` that switches between rcx (renderCanvas, during frame) and visibleCtx
// (after endSupersampledRender). Pass factories capture cx by value at init time, so
// without a proxy every composite* function would draw to the stale visibleCtx and get
// wiped by endSupersampledRender. cxProxy always forwards to the current cx target.
// ── Split-out render modules (v3.1) ───────────────────
function winterSkyline(c,dt,night){
  if(!christmas.enabled)return;
  christmas.city(c,dt,env.reduced,_speakerEnergy,fxSettings.lowPower,night,events.get('blackout'));
  if(december.slot)drawTowerPoster(c,december,events,night,cityFxSettings.billboardIntensity,env.reduced);
}
init_window({ winterSkyline, canvas, layout, mixRGB3, rgbaFromRGB, state, timeProfile, visibleCtx });
init_props({ THEMES, animeVideo, getRenderScale, layout, state, timeProfile });
init_cinematic({ gfx, layout, state, timeProfile });
init_sceneFx({ layout, state, timeProfile, env, events });
initGlass({ state, env, fx: fxSettings, timeProfile, layout });
setAudioFx(fxSettings);
initCityLife({ env, events, getCrop: () => (cityCrop.ok ? cityCrop : null), fx: fxSettings, state });
setBillboardEnv({
  december,
  get reduced() { return env.reduced; },
  get time() { return env.time; },
  get hour() { return fxSettings.cityRoutine ? env.hour : 22; },
  get campaigns() { return fxSettings.campaigns; },
  get mastering() { return fxSettings.mastering; },
  events,
});

const replay = createReplay();
const player = createVesperPlayer(state,prefersReducedMotion);
reduceMotionQuery?.addEventListener('change',()=>player.sync());
document.getElementById('interview').addEventListener('click',()=>{
  if(prefersReducedMotion()) return showLabel('[ REDUCED MOTION IS ON ]','#ffe2bb',3);
  replay.stop();
  syncReplay();
  player.listen();
  state.tvOn=true;
  state.tvCh=3;
  player.sync(true);
  updateUiState();
});
document.querySelectorAll('[data-tvch="3"]').forEach(el=>el.addEventListener('click',()=>{
  if (!prefersReducedMotion()) player.listen();
}));
document.querySelectorAll('[data-vol="tv"]').forEach(el=>el.addEventListener('input',()=>{
  if(state.tvOn && state.tvCh===3 && !prefersReducedMotion()) player.listen();
}));
const replayButtons = [...document.querySelectorAll('[data-replay]')];
function syncReplay() {
  for (const button of replayButtons) {
    button.textContent = replay.current ? 'STOP PREMIERE' :
      button.closest('#tvUi') ? 'PLAY PREMIERE' : 'PLAY MIDNIGHT PREMIERE';
    button.classList.toggle('on', !!replay.current);
  }
}
for (const button of replayButtons) button.addEventListener('click', () => {
  if (replay.current) {
    replay.stop();
  } else {
    const reason = premiereBlock(fxSettings,prefersReducedMotion());
    if (reason) return showLabel('[ '+reason+' ]','#ffe2bb',3);
    if (events.active.some(a => EVENT_TUNING.defs[a.name].major))
      return showLabel('[ CITY EVENT IN PROGRESS ]','#ffe2bb',3);
    state.tvOn=true;
    state.tvCh=3;
    broadcast.reelTime=0;
    player.listen();
    player.sync(true);
    replay.start();
    settingsMenu?.close();
    setFocus(null);
  }
  syncReplay();
});

// v3.2: advance the shared environment and rare events once per frame
let _routineOn = null, _envAudioT = 0;
const advertBlock = Math.floor(Date.now()/180000)%4;
function updateEnvironment(dt) {
  const night = clamp(state.timeBlend.night + state.timeBlend.sunset * 0.5, 0, 1);
  env.windX = windX;
  const hour = envDebug.hourOverride ?? (state.currentMinutes / 60);
  env.update(dt, {
    hour, night, weather: state.weather, windowOpen: state.winAnim,
    trains: fxSettings.trains, flyingCars: fxSettings.flyingCars, cityRoutine: fxSettings.cityRoutine, reduced: prefersReducedMotion(),
  });
  const watching = state.tvOn && state.tvCh===3;
  broadcast.still=env.reduced;
  broadcast.reelTime=watching ? (broadcast.reelTime || 0)+dt : 0;
  broadcast.adverts=fxSettings.campaigns && fxSettings.broadcasts;
  player.tick();
  if (replay.current) {
    replay.advance(dt, watching && !premiereBlock(fxSettings,env.reduced));
    if (!replay.current) syncReplay();
  }
  events.enabled = fxSettings.rareEvents && !envDebug.eventsPaused && !replay.current;
  const w = state.weather;
  events.update(dt, {
    fx:fxSettings, hour, reduced:env.reduced,
    night, clear: !w.rain && !w.snow && !w.thunderstorm, raining: !!w.rain, storm: !!w.thunderstorm,
    trainsRunning: fxSettings.trains && env.routine.trains > 0.1,
  });
  broadcast.ident = fxSettings.idents && fxSettings.broadcasts && fxSettings.campaigns;
  const fireworks=events.get('fireworks');
  if(fireworks && fxSettings.rareEvents && fxSettings.fireworks && !env.reduced){
    const burst=Math.floor((fireworks.t-2.3)/4);
    if(burst>=0 && burst<5 && fireworks.heard!==burst){
      fireworks.heard=burst;
      distantPop(state.winAnim);
    }
  }
  tune(env.time, fxSettings.broadcasts && fxSettings.campaigns, advertBlock);
  premiereAt(replay.current || events.get("premiere"),fxSettings,env.reduced);
  // A train held at a signal: the next train in view stops short of the middle
  const hold = events.get('trainHold');
  if (hold && !hold.used) {
    const tr = env.trains.find((t) => t.state === 'run' && t.stopAt == null && (t.dir > 0 ? t.x < 0.3 : t.x > 0.7));
    if (tr) { tr.stopAt = tr.dir > 0 ? 0.58 : 0.42; tr.holdFor = Math.max(15, hold.dur - hold.t); hold.used = true; }
  }
  if (fxSettings.cityRoutine !== _routineOn) {
    _routineOn = fxSettings.cityRoutine;
    setLightSchedule(_routineOn ? addedLightOn : null, () => env.hour);
  }
  state.lightningFlash = env.storm.flash * (env.reduced ? 0.25 : 1);
  state.lightningNear = env.storm.near;
  _envAudioT -= dt;
  if (_envAudioT <= 0) { _envAudioT = 0.1; updateEnvironmentAudio(env, state, events); }
}
init_debug({ debugTargets, gfx, layout, scaleGuides });

function bindModules() {
  bindFrame_window({ cx });
  bindFrame_props({ DEBUG_LAYOUT, cx });
  bindFrame_cinematic({ DEBUG_LAYOUT, cx });
  bindFrame_debug({ DEBUG_LAYOUT, DEBUG_SCALE, cx, debugTarget, scaleGuideIndex });
}

const cxProxy = new Proxy({}, {
  get(_t, prop) { const v = cx[prop]; return typeof v === 'function' ? v.bind(cx) : v; },
  set(_t, prop, value) { cx[prop] = value; return true; }
});

// ── BLOOM + ATMOSPHERE PASSES ─────────────────────────
const { renderBloomPass, compositeBloom } = createBloomPass({
  gfx,
  layout,
  state,
  RW,
  RH,
  gx,
  glowCanvas,
  cx: cxProxy, // composite draws to current rcx, not stale visibleCtx
  scaledPx,
  configurePassCanvas,
  resetPassContext,
  timeProfile,
  neonAnchors: NEON_ANCHORS
});

const { renderAtmospherePass, compositeAtmosphere } = createAtmospherePass({
  gfx,
  layout,
  RW,
  RH,
  ax,
  airCanvas,
  cx: cxProxy,
  scaledPx,
  configurePassCanvas,
  resetPassContext,
  microEnabled,
  micro
});

const { renderLightWrapPass, compositeLightWrap } = createLightWrapPass({
  gfx,
  layout,
  state,
  RW,
  RH,
  lx,
  lightCanvas,
  cx: cxProxy,
  configurePassCanvas,
  resetPassContext,
  microEnabled,
  micro
});

const { renderMaterialPass, compositeMaterialResponse } = createMaterialPass({
  gfx,
  layout,
  RW,
  RH,
  mx,
  materialCanvas,
  cx: cxProxy,
  configurePassCanvas,
  resetPassContext,
  microEnabled,
  micro
});

const { renderDepthPolishPass } = createDepthPolishPass({
  gfx,
  layout,
  RW,
  RH,
  dx,
  depthCanvas,
  configurePassCanvas,
  resetPassContext,
  timeProfile
});

const { renderColourGradePass, compositeColourGrade } = createColourGradePass({
  gfx,
  RW,
  RH,
  grx,
  gradeCanvas,
  depthCanvas,
  renderDepthPolishPass,
  cx: cxProxy,
  scaledPx,
  configurePassCanvas,
  resetPassContext,
  timeProfile
});

// ── MICRO-MOTION SYSTEM ───────────────────────────────
// "Ambient life, not animation." All values stay close to 1 — multiplicative modifiers only.
function updateMicroMotion(dt) {
  if (!gfx.microMotion) {
    micro.lampWarmth = micro.tvPulse = micro.neonPulse = micro.holoPulseMul = 1;
    micro.reflectionShimmer = micro.materialShimmer = 1;
    micro.hazeDriftX = micro.hazeDriftY = 0;
    return;
  }
  const s  = gfx.microMotionStrength;
  const tp = timeProfile();
  const nightV = 0.55 + tp.night * 0.45 + tp.sunset * 0.20;
  const storm  = state.weather?.thunderstorm ? 1.4 : state.weather?.rain ? 1.15 : 1.0;

  // Each value uses two out-of-phase sines so no two lights breathe together
  micro.neonPulse =
    1 + (Math.sin(state.t * 0.42) * 0.035 + Math.sin(state.t * 0.91 + 1.7) * 0.018)
    * gfx.neonBreathStrength * s * nightV;

  micro.lampWarmth =
    1 + (Math.sin(state.t * 0.63 + 0.4) * 0.022 + Math.sin(state.t * 1.31 + 2.1) * 0.009)
    * gfx.lampFlickerStrength * s;

  micro.tvPulse =
    1 + (Math.sin(state.t * 1.8 + 0.8) * 0.030 + Math.sin(state.t * 5.2 + 1.4) * 0.009)
    * gfx.tvFlickerStrength * s * nightV;

  micro.holoPulseMul =
    1 + (Math.sin(state.t * 1.15 + 2.4) * 0.040 + Math.sin(state.t * 2.3 + 1.2) * 0.018)
    * s * nightV;

  micro.hazeDriftX = Math.sin(state.t * 0.055) * 22 * gfx.hazeDriftStrength * s * storm;
  micro.hazeDriftY = Math.sin(state.t * 0.041 + 1.6) * 10 * gfx.hazeDriftStrength * s * storm;

  micro.reflectionShimmer =
    1 + (Math.sin(state.t * 0.9 + 0.3) * 0.030 + Math.sin(state.t * 2.1 + 2.2) * 0.015)
    * gfx.reflectionShimmerStrength * s * storm;

  micro.materialShimmer =
    1 + Math.sin(state.t * 0.72 + 0.9) * 0.022 * gfx.materialShimmerStrength * s;

  // Rare random micro-flicker — throttled, not every frame
  const now = performance.now();
  if (now - micro.lastRandomFlicker > 120) {
    micro.lastRandomFlicker = now;
    micro.randomTvFlicker    = Math.random() < 0.05  * gfx.tvFlickerStrength  * s ? 0.93 + Math.random() * 0.09 : 1;
    micro.randomLampFlicker  = Math.random() < 0.018 * gfx.lampFlickerStrength * s ? 0.97 + Math.random() * 0.04 : 1;
  }
  micro.tvPulse   *= micro.randomTvFlicker;
  micro.lampWarmth *= micro.randomLampFlicker;
}


const { renderLensPass, compositeLensTreatment } = createLensPass({
  gfx,
  state,
  RW,
  RH,
  lnx,
  lensCanvas,
  glowCanvas,
  grainTileCanvas,
  ngx,
  filmGrain: () => fxSettings.filmGrain,
  cx: cxProxy,
  scaledPx,
  configurePassCanvas,
  resetPassContext
});

const { renderReflectionPass, compositeReflections } = createReflectionPass({
  gfx,
  state,
  layout,
  RW,
  RH,
  rx,
  reflectionCanvas,
  cx: cxProxy,
  configurePassCanvas,
  resetPassContext,
  microEnabled,
  micro
});

const { renderContactShadowPass, compositeContactShadows } = createContactShadowPass({
  gfx,
  layout,
  RW,
  RH,
  sx,
  shadowCanvas,
  cx: cxProxy,
  configurePassCanvas,
  resetPassContext
});

// All 9 pass composite functions receive cxProxy so they always draw to the active
// render target (rcx during frame, visibleCtx after endSupersampledRender).
// Pipeline order (each step composites onto rcx):
//   room geometry → contact-shadows (multiply) → atmosphere (screen+source-over)
//   → light-wrap (screen+lighter) → material (screen) → reflections (screen+lighter)
//   → bloom (screen) → colour-grade (multiply/screen/soft-light) → depth-polish
//   → lens-treatment → theme-transition → focus-highlight → [endSupersampledRender → visibleCtx]
console.debug('[HUSH] cxProxy wired: composite passes target rcx during render, visibleCtx at rest.');

function drawGraphicsDebugOverlay() {
  debugPanel.sync();
}


function applyAdaptiveQuality(dt) {
  if (!gfx.adaptiveQuality || !gfx.renderQuality) return;
  if (!dt || !Number.isFinite(dt)) return;

  // v3.1: with a frame cap, dt sits at the cap interval even on fast machines,
  // so step down when frames arrive late and step up when the measured
  // per-frame work leaves plenty of headroom.
  const frameMs = dt * 1000;
  avgFrameMs = avgFrameMs * 0.92 + frameMs * 0.08;
  const capMs = 1000 / (fxSettings.lowPower ? 20 : gfx.fpsCap || 30);

  if (adaptiveCooldown > 0) {
    adaptiveCooldown -= dt;
    return;
  }

  const lowThresholdMs = capMs * 1.35;  // frames regularly missing the cap
  const highThresholdMs = capMs * 0.45; // work well inside the budget
  const qualityOrder = ['900p', '1080p'];
  const idx = qualityOrder.indexOf(gfx.qualityMode);
  if (idx === -1) return;

  if (avgFrameMs > lowThresholdMs) {
    lowFpsStreak += 1;
    highFpsStreak = 0;
  } else if (!fxSettings.lowPower && avgWorkMs < highThresholdMs) {
    highFpsStreak += 1;
    lowFpsStreak = 0;
  } else {
    lowFpsStreak = 0;
    highFpsStreak = 0;
  }

  if (lowFpsStreak >= 90 && idx > 0) {
    gfx.qualityMode = qualityOrder[idx - 1];
    lowFpsStreak = 0;
    highFpsStreak = 0;
    adaptiveCooldown = 4.0;
    showLabel(`[ ADAPTIVE QUALITY: ${gfx.qualityMode.toUpperCase()} ]`, '#ffe7a8', 1.2);
    return;
  }

  if (highFpsStreak >= 180 && idx < qualityOrder.length - 1) {
    gfx.qualityMode = qualityOrder[idx + 1];
    lowFpsStreak = 0;
    highFpsStreak = 0;
    adaptiveCooldown = 6.0;
    showLabel(`[ ADAPTIVE QUALITY: ${gfx.qualityMode.toUpperCase()} ]`, '#b8f3ff', 1.2);
  }
}

function getAdaptiveIntervals() {
  if (gfx.transitioning) return { contact: 9999, heavy: 9999, lens: 1 / 20 };
  if (!gfx.adaptiveQuality) return { contact: 1 / 30, heavy: 1 / 30, lens: 1 / 20 };
  // v3.1: judged on measured per-frame work against the frame-cap budget, so a
  // capped 30fps frame rate is not mistaken for a struggling machine.
  const budget = 1000 / (fxSettings.lowPower ? 20 : gfx.fpsCap || 30);
  if (avgWorkMs > budget * 0.90) return { contact: 1 / 14, heavy: 1 / 12, lens: 1 / 10 };
  if (avgWorkMs > budget * 0.70) return { contact: 1 / 20, heavy: 1 / 18, lens: 1 / 14 };
  if (avgWorkMs > budget * 0.55) return { contact: 1 / 24, heavy: 1 / 24, lens: 1 / 18 };
  return { contact: 1 / 30, heavy: 1 / 30, lens: 1 / 20 };
}

function drawFocusHighlight() {
  if (!state.hover) return;
  const h = hotspots.find(s => s.id === state.hover.id);
  if (!h) return;
  const r = hotspotRect(h, 'hit');
  cx.save();
  cx.strokeStyle = 'rgba(205,235,255,.24)';
  cx.setLineDash([5, 7]);
  rr(cx, r.x, r.y, r.w, r.h, 8);
  cx.stroke();
  cx.restore();
}

function updateParticles(dt) {
  // main city is static; TV miniature city scrolls slowly
  state.cityOffset += dt * 10;

  // Smooth parallax
  state.parallaxX += (state.mx - state.parallaxX) * dt * 3;
  state.parallaxY += (state.my - state.parallaxY) * dt * 3;

  // Window open/close animation
  const winTarget = state.winOpen ? 1 : 0;
  state.winAnim = settle(state.winAnim, winTarget, dt, 2.5, prefersReducedMotion());

  // v3.1: the draught through the open window. Gusty, stronger in bad weather.
  // Plant, mug steam and lamp dust all read it (Settings → Effects → Window breeze).
  {
    const t = state.t;
    const w = state.weather;
    const mul = w.thunderstorm ? 1.9 : w.rain ? 1.3 : w.snow ? 1.2 : 1;
    let gust = 0.5 + 0.5 * Math.sin(t * 0.23) * Math.sin(t * 0.61);
    if (w.thunderstorm) gust += 0.6 * Math.max(0, Math.sin(t * 1.7) * Math.sin(t * 0.37));
    state.draught = fxSettings.windowBreeze ? state.winAnim * mul * (0.55 + 0.6 * gust) : 0;
    state.draughtX = state.draught * (0.65 + 0.35 * Math.sin(t * 0.13));
    state.draughtGust = gust;
  }

  // v3.1: the lamp warms up and cools down instead of snapping, with a brief
  // filament flutter as it comes on
  {
    const target = state.lampOn ? 1 : 0;
    const prev = state.lampLevel ?? target;
    const lv = settle(prev, target, dt, state.lampOn ? 3.2 : 2.2, prefersReducedMotion());
    state.lampLevel = lv;
    state.lampGlow = !fxSettings.cinematicDetail && state.lampOn && lv < 0.85 && !prefersReducedMotion()
      ? lv * (0.82 + 0.18 * Math.sin(state.t * 47) * Math.sin(state.t * 13))
      : lv;
  }

  // v3.2: lightning now comes from the shared storm in src/scene/environment.js
  // (each strike has a distance: flash, room light and thunder delay follow it)

  // Helicopter — rare Poisson event
  state.helicopterNext -= dt;
  if (state.helicopterNext <= 0 && !state.helicopterActive) {
    state.helicopterActive = true;
    state.helicopterX = -0.15;
    state.helicopterY = 0.08 + Math.random() * 0.28;
    state.helicopterNext = 40 + Math.random() * 80;
  }
  if (state.helicopterActive) {
    state.helicopterX += dt * 0.045;
    state.helicopterAngle = Math.sin(state.t * 0.8) * 0.3;
    if (state.helicopterX > 1.15) state.helicopterActive = false;
  }

  // (v3.2: condensation now lives on the glass, src/render/glass.js)

  // Keep the air moving in dry weather, too, so vapour and snow follow it.
  setWindX(windX + (Math.sin(state.t * 0.07) * 0.055 - windX) * dt * 0.3);
  if (state.weather.rain || state.weather.thunderstorm) {
    const slope = rainSlope(windX, state.t);
    const aspect = layout.win.w / layout.win.h;
    for (const layer of rainLayers) {
      if (fxSettings.lowPower && layer===rainLayers[1]) continue;
      for (const d of layer) advanceRain(d, dt, slope, aspect, state.weather.thunderstorm);
    }
  }

  // Snow layers — gentle layered drift
  if (state.weather.snow) {
    snowFlakes.forEach((layer, li) => {
      if (fxSettings.lowPower && li===1) return;
      const speedMul = [0.55, 0.75, 1.0][li];
      layer.forEach(f => {
        f.y += f.vy * dt * speedMul;
        // Wind nudge (much gentler than rain)
        f.x += windX * f.vy * dt * speedMul * 0.25;
        if (f.y > 1.06) { f.y = -0.06; f.x = Math.random(); }
        if (f.x > 1.05) f.x -= 1.1;
        if (f.x < -0.05) f.x += 1.1;
      });
    });
  }
  droneLights.forEach(d => {
    d.x += d.speed * dt;
    if (d.x > 1.08) { d.x = -0.08; d.y = 0.08 + Math.random() * 0.34; d.speed = 0.006 + Math.random() * 0.012; }
  });
}

// Reset canvas context to a known clean state between major draw calls.
// Guards against any sub-function leaving globalAlpha/compositeOp dirty.
function resetCtx() {
  cx.globalAlpha = 1;
  cx.globalCompositeOperation = 'source-over';
  cx.shadowBlur = 0;
  cx.shadowColor = 'transparent';
  cx.setLineDash([]);
  cx.lineWidth = 1;
}

// v3.1: frame cap (30fps default, 60 optional) and no rendering while hidden.
// An ambient scene gains nothing from 144fps; this halves or better the work.
const repaint = createRepaintGate();
canvas.addEventListener('contextrestored', repaint.reset);
let _lastFrameTs = 0;
let _lastWorkMs = 0;
// v3.1: exactly one animation frame is ever queued. It's cancelled when the
// tab hides and only re-queued on return if none is pending, so a quick
// hide/show can't leave two render loops running.
let _rafId = 0;
function scheduleRender() {
  if (!_rafId) _rafId = requestAnimationFrame(render);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    releaseMovingAudio();
    signs.stop();
    if (_rafId) { cancelAnimationFrame(_rafId); _rafId = 0; }
  } else {
    state.lastTs = 0; _lastFrameTs = 0;
    repaint.reset(); // the browser may have dropped canvas contents meanwhile
    scheduleRender();
  }
});

let idleShade=0;
function render(ts) {
  _rafId = 0;
  if (document.hidden) return; // resumed by visibilitychange
  const frameInterval = 1000 / (fxSettings.lowPower ? 20 : gfx.fpsCap || 30);
  // 1.5ms tolerance so a 60Hz display lands cleanly on every 2nd vsync at 30fps
  if (_lastFrameTs && ts - _lastFrameTs < frameInterval - 1.5) {
    scheduleRender();
    return;
  }
  _lastFrameTs = ts;
  const _workStart = performance.now();
  frameCount += 1;

  const frameSeconds = state.lastTs ? (ts - state.lastTs) / 1000 : 0.016;
  const dt = Math.min(0.05, frameSeconds);
  state.lastTs = ts;
  state.t = ts / 1000;
  state.dt = dt;
  updateClock(dt);
  updateEnvironment(dt);
  ambient.update(dt, state.t);
  updateParticles(dt);
  updateMicroMotion(dt);
  updateHifiMotion(state, frameSeconds, !fxSettings.hifiMotion || prefersReducedMotion());
  _speakerEnergy = readSpeakerEnergy(getMusicAnalyser(), state.musicOn);
  if (themeTransition.active) themeTransition.t += dt;
  // Animation steps are clamped. The 20 fps budget needs actual frame intervals.
  applyAdaptiveQuality(Math.min(.25, frameSeconds));
  if (cameraTransitionTimer > 0) {
    cameraTransitionTimer = Math.max(0, cameraTransitionTimer - dt);
    gfx.transitioning = cameraTransitionTimer > 0;
  }
  const passIntervals = getAdaptiveIntervals();
  contactPassTimer += dt;
  heavyPassTimer += dt;
  lensPassTimer += dt;
  const updateContactPass = contactPassTimer >= passIntervals.contact;
  const updateHeavyPasses = heavyPassTimer >= passIntervals.heavy;
  const updateLensPass = lensPassTimer >= passIntervals.lens;
  if (updateContactPass) contactPassTimer = 0;
  if (updateHeavyPasses) heavyPassTimer = 0;
  if (updateLensPass) lensPassTimer = 0;
  // Layers whose inputs have not changed keep their last painting.
  gfx.mastering = fxSettings.mastering;
  const paint = { contact: false, air: false, wrap: false, material: false, reflection: false, grade: false };
  if (updateContactPass || updateHeavyPasses) {
    const { transitioning, ...lookSettings } = gfx;
    const look = JSON.stringify([lookSettings, layout]);
    if (updateContactPass) paint.contact = repaint.needs('contact', look);
    if (updateHeavyPasses) {
      const { day, sunset, night } = state.timeBlend;
      const lamp = lampEnvelope(state);
      const lampWarmth = lamp && lightStep(micro.lampWarmth);
      const tv = state.tvOn && lightStep(micro.tvPulse);
      paint.air = repaint.needs('air', look, Math.round(micro.hazeDriftX), Math.round(micro.hazeDriftY));
      paint.wrap = repaint.needs('wrap', look, lamp, lampWarmth, tv);
      paint.material = repaint.needs('material', look, lightStep(micro.materialShimmer));
      paint.reflection = repaint.needs('reflection', look, lamp, lampWarmth, state.tvOn, state.musicOn, lightStep(micro.reflectionShimmer));
      paint.grade = repaint.needs('grade', look, day.toFixed(2), sunset.toFixed(2), night.toFixed(2));
    }
  }

  const ssInfo = beginSupersampledRender();

  cx.clearRect(0, 0, RW, RH);
  resetCtx(); drawRoom();
  december.update(christmas.enabled && fxSettings.campaigns && cityFxSettings.enabled &&
    cityFxSettings.billboardMode==='alive' && cityFxSettings.billboardIntensity>0, env, broadcast.premiere);
  signs.begin(env.time,fxSettings.videoSigns && fxSettings.campaigns && !env.reduced &&
    !fxSettings.lowPower && !broadcast.premiere);
  resetCtx(); drawWindowView(dt);
  signs.end();
  resetCtx(); drawForegroundFrame();
  resetCtx(); drawWindowGlassRichnessPass();
  resetCtx(); drawLamp();
  resetCtx(); drawHifiRack();
  resetCtx(); drawSpeakers();
  resetCtx(); drawClockAsset();
  resetCtx(); drawPlant();
  resetCtx(); drawRecordPlayer();
  resetCtx(); drawHeadphones();
  resetCtx(); drawChair();
  resetCtx(); christmas.draw(cx, Math.min(.25,frameSeconds), prefersReducedMotion(), _speakerEnergy, state.t, fxSettings.lowPower);
  resetCtx(); drawTV();
  resetCtx(); drawTvCrtIntegrationPass();
  resetCtx(); drawTableAndProps();
  resetCtx(); christmas.table(cx);
  resetCtx(); drawGuestbook();
  resetCtx(); drawCube();
  resetCtx(); drawReactiveLighting();
  resetCtx(); drawAtmosphere();
  resetCtx(); drawFloorAndObjectPolishPass();
  resetCtx(); drawMicroLifePass();
  resetCtx(); drawCinematicGradePass();
  resetCtx(); drawRoomFx(cx, RW, RH, dt); // v3.1: optional effects (Settings → Effects)
  if (envDebug.showCityLife) { resetCtx(); drawCityLifeDebug(cx, true); }

  // Post passes in pipeline order. In debug mode a pass can be previewed on its
  // own: the first active preview replaces the frame and later passes are skipped.
  // (v3.1: one table + helper instead of nine hand-written if/else chains.)
  let previewShown = false;
  const runPass = (update, renderFn, previewKey, canvasEl, bg, compositeFn, afterComposite) => {
    if (update) renderFn();
    if (previewShown) return;
    if (gfx.debug && gfx[previewKey]) {
      previewShown = true;
      cx.save();
      resetLogicalTransform();
      cx.clearRect(0, 0, RW, RH);
      if (bg) { cx.fillStyle = bg; cx.fillRect(0, 0, RW, RH); }
      cx.drawImage(canvasEl, 0, 0, canvasEl.width, canvasEl.height, 0, 0, RW, RH);
      cx.restore();
      return;
    }
    resetCtx(); compositeFn();
    if (afterComposite) afterComposite();
  };
  runPass(paint.contact,     renderContactShadowPass, 'contactPreview',    shadowCanvas,     '#1a1a1f', compositeContactShadows, drawShadowAnchorDebug); // [1] multiply
  runPass(paint.air,         renderAtmospherePass,    'atmospherePreview', airCanvas,        '#0b0b10', compositeAtmosphere);       // [2] screen + source-over
  runPass(paint.wrap,        renderLightWrapPass,     'lightWrapPreview',  lightCanvas,      '#090910', compositeLightWrap);        // [3] screen + lighter
  runPass(paint.material,    renderMaterialPass,      'materialPreview',   materialCanvas,   '#08080d', compositeMaterialResponse); // [4] screen
  runPass(paint.reflection,  renderReflectionPass,    'reflectionsPreview',reflectionCanvas, '#07070c', compositeReflections);      // [5] screen + lighter
  runPass(updateHeavyPasses, renderBloomPass,         'bloomPreview',      glowCanvas,       null,      compositeBloom);            // [6] screen
  runPass(paint.grade,       renderColourGradePass,   'gradePreview',      gradeCanvas,      '#101014', compositeColourGrade);      // [7] baked: multiply + lighter
  runPass(false,             null,                    'depthPreview',      depthCanvas,      '#101014', () => {});                  // [8] painted and composited with [7]
  runPass(updateLensPass,    renderLensPass,          'lensPreview',       lensCanvas,       '#101014', compositeLensTreatment);    // [9] grain/chroma/halation

  resetCtx(); drawThemeTransitionOverlay();
  if (gfx.debug) { resetCtx(); drawFocusHighlight(); }
  resetCtx(); drawDebugLayout();
  resetCtx(); drawScaleGuides();
  resetCtx(); drawGraphicsDebugOverlay();
  resetCtx(); drawSpeakerDrivers(cx, _speakerEnergy);
  if (_speakerCalibMode) { resetCtx(); drawSpeakerCalibOverlay(cx, _speakerCalibActive, _speakerEnergy); }

  if (state.labelHold > 0) {
    state.labelHold -= dt;
    if (state.labelHold <= 0) UI.label.classList.remove('show');
  }

  const targetShade=fxSettings.dimIdle && document.body.classList.contains('hush-idle') ? .18 : 0;
  idleShade+=(targetShade-idleShade)*(1-Math.exp(-dt*(targetShade?.4:3)));
  if(idleShade>.001){
    resetCtx();
    cx.fillStyle='rgba(0,0,0,'+idleShade+')';
    cx.fillRect(0,0,RW,RH);
  }
  endSupersampledRender(ssInfo);
  if (cityDiag.directTest) drawCityDirect();
  _lastWorkMs = performance.now() - _workStart;
  avgWorkMs = avgWorkMs * 0.92 + _lastWorkMs * 0.08;
  if (_probe.on) { _probe.size = [renderCanvas.width, renderCanvas.height]; _probe.frames++; _probe.totalWork += _lastWorkMs; _probe.work[(_probe.frames - 1) % 4000] = _lastWorkMs; }
  scheduleRender();
}

function showLabel(text, color = '#b4f2ff', hold = 1.1) {
  UI.label.textContent = text;
  UI.label.style.color = color;
  UI.label.classList.add('show');
  state.labelHold = hold;
}

function updateUiState() {
  syncHotspotsFromLayout();

  const activeCard=hotspots.find(h=>h.id===state.focus)?.card;
  document.querySelectorAll('.fcard').forEach(el => {
    if(el.id!==activeCard) el.classList.remove('show');
    el.inert = el.id !== activeCard;
  });

  if (focusUiTimer) {
    clearTimeout(focusUiTimer);
    focusUiTimer = null;
  }

  if (state.focus) {
    const focusId = state.focus;
    const h = hotspots.find(s => s.id === focusId);

    if (h?.card && UI[h.card] && !UI[h.card].classList.contains('show')) {
      focusUiTimer = setTimeout(() => {
        if (state.focus !== focusId) return;
        UI[h.card].classList.add('show');
      }, 420);
    }
  }

  UI.back.classList.toggle('show', !!state.focus);

  document.querySelectorAll('[data-source]').forEach(el => {
    const on = el.dataset.source === state.musicSource;
    el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on));
  });
  document.querySelectorAll('[data-tvch]').forEach(el => el.classList.toggle('on', state.tvOn && +el.dataset.tvch === state.tvCh));
  document.querySelectorAll('[data-weather]').forEach(el => el.classList.toggle('on', !!state.weather[el.dataset.weather]));
  document.getElementById('weatherLive')?.classList.toggle('on', !!state.weatherLive);
  updateWeatherAge();
  saveSettings(state);
  document.querySelectorAll('[data-theme]').forEach(el => el.classList.toggle('on', el.dataset.theme === state.theme));
  const themeOverlayEl = document.getElementById('themeOverlay');
  if (themeOverlayEl) themeOverlayEl.classList.toggle('active', state.theme === 'cool-world');
  applyFocusTransform();
  UI.musicPow.classList.toggle('on', state.musicOn);
  UI.tvPow.classList.toggle('on', state.tvOn);
  UI.winToggle.classList.toggle('on', state.winOpen);
  UI.winToggle.textContent = state.winOpen ? 'CLOSE WINDOW' : 'OPEN WINDOW';
  UI.winLean.classList.toggle('on', state.leanOut);
  UI.winLean.textContent = state.leanOut ? 'STEP BACK' : 'LEAN OUT';
  settingsMenu?.sync();
  UI.adaptiveToggle.classList.toggle('on', gfx.adaptiveQuality);
  UI.resChips.forEach((el) => el.classList.toggle('on', el.dataset.res === gfx.qualityMode));
  fpsChips.forEach((el) => el.classList.toggle('on', !fxSettings.lowPower && Number(el.dataset.fps) === gfx.fpsCap));

  // Anime video — play only when TV is on and anime channel is active
  const shouldPlay = state.tvOn && state.tvCh === 1;
  if (shouldPlay) {
    // v3.1: anime is the default channel, so its ~4MB video would compete with
    // the room's own images on a cold start. Hold it back for the first few
    // seconds; the TV shows its idle picture until then.
    if (!animeVideo.src) {
      const wait = ANIME_START_DELAY_MS - performance.now();
      if (wait > 0) {
        if (!_animeStartTimer) _animeStartTimer = setTimeout(() => { _animeStartTimer = null; updateUiState(); }, wait);
      } else {
        animeVideo.preload = 'auto';
        animeVideo.src = ANIME_VIDEO_SRC;
      }
    }
    if (animeVideo.src) animeVideo.play().catch(() => {}); // catch autoplay policy blocks silently
  } else if (!animeVideo.paused) {
    animeVideo.pause();
  }

  player.sync();
  syncAudioToState(state);
}

function applyTheme(newTheme) {
  if (state.theme === newTheme) return;
  state.theme = newTheme;
  state.holoPulse = 1;
  themeTransition.active = !prefersReducedMotion();
  themeTransition.t = 0;
  themeTransition.dur = fxSettings.cinematicDetail ? .72 : .44;
  updateUiState();
}

function drawThemeTransitionOverlay() {
  if (!themeTransition.active) return;

  const p = Math.min(1, themeTransition.t / themeTransition.dur);
  if (p >= 1) {
    themeTransition.active = false;
    return;
  }

  cx.save();
  cx.globalCompositeOperation = 'source-over';

  if (fxSettings.cinematicDetail) {
    cx.globalAlpha = themeVeil(p);
    cx.fillStyle = '#100d18'; cx.fillRect(0,0,RW,RH);
    cx.restore();
    return;
  }
  // Phase 1 — dim: rises to peak at p=0.22, gone by p=0.56
  const dimAlpha = p < 0.22
    ? (p / 0.22) * 0.38
    : p < 0.56
      ? ((0.56 - p) / 0.34) * 0.38
      : 0;

  if (dimAlpha > 0.003) {
    cx.globalAlpha = dimAlpha;
    cx.fillStyle = '#030108';
    cx.fillRect(0, 0, RW, RH);
    cx.globalAlpha = 1;
  }

  // Phase 2 — radial wipe: clear circle expands from window centre outward
  // starts at p=0.10, completes at p=1.0
  if (p > 0.10) {
    const sweepRaw = (p - 0.10) / 0.90;
    const swept = 1 - Math.pow(1 - sweepRaw, 2.5); // ease-out
    const wx = layout.win ? layout.win.x + layout.win.w * 0.50 : RW * 0.50;
    const wy = layout.win ? layout.win.y + layout.win.h * 0.28 : RH * 0.25;
    const maxR = Math.hypot(RW, RH) * 0.70;
    const currentR = swept * maxR;
    const feather = maxR * 0.18;
    const veilAlpha = (1 - swept) * 0.30;

    if (veilAlpha > 0.004) {
      const r0 = Math.max(0, currentR - feather);
      const r1 = currentR + feather * 0.45;
      const g = cx.createRadialGradient(wx, wy, r0, wx, wy, r1);
      g.addColorStop(0, 'rgba(3,1,8,0)');
      g.addColorStop(1, `rgba(3,1,8,${veilAlpha.toFixed(3)})`);
      cx.fillStyle = g;
      cx.fillRect(0, 0, RW, RH);
    }
  }

  cx.restore();
}

function applyFocusTransform(instant = false) {
  // Slow, breathing transitions — this is a relaxing space
  canvas.style.transition = instant || prefersReducedMotion()
    ? 'none'
    : state.focus
      ? 'transform 1s cubic-bezier(0.22, 0.8, 0.25, 1), filter 0.3s ease'
      : 'transform 0.85s cubic-bezier(0.22, 0.8, 0.25, 1), filter 0.3s ease';

  const themeFilter = THEMES[state.theme]?.filter ?? '';
  if (!state.focus) {
    canvas.style.transformOrigin = '0 0';
    canvas.style.transform = 'translate(0px,0px) scale(1)';
    canvas.style.filter = themeFilter || 'none';
    return;
  }
  const h = hotspots.find(s => s.id === state.focus);
  if (!h) return;
  const c = hotspotCentre(h, 'focus');
  const s = h.zoom.s;
  const baseW = RW * SCALE;
  const baseH = RH * SCALE;
  const baseLeft = (innerWidth - baseW) / 2;
  const baseTop  = (innerHeight - baseH) / 2;
  const desiredX = innerWidth  * h.zoom.ax;
  // Leave the lower portion of short screens for TV controls and captions.
  const desiredY = state.focus==='tv' && innerHeight<=620
    ? Math.min(innerHeight*h.zoom.ay, (innerHeight-155)/2+6)
    : innerHeight*h.zoom.ay;
  const tx = desiredX - baseLeft - c.x * SCALE * s;
  const ty = desiredY - baseTop  - c.y * SCALE * s;
  canvas.style.transformOrigin = '0 0';
  canvas.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
  canvas.style.filter = state.focus === 'window'
    ? `${themeFilter}brightness(1.04) contrast(1.03) drop-shadow(0 0 30px rgba(122,190,255,.18))`
    : `${themeFilter}brightness(1.03) contrast(1.02) drop-shadow(0 0 28px rgba(178,130,255,.16))`;
}

function setFocus(id) {
  if(id==='tv' && state.tvOn && state.tvCh===3 && !prefersReducedMotion()) player.listen();
  state.focus = id;
  cameraTransitionTimer = 1.4;
  gfx.transitioning = true;
  updateUiState();
  applyFocusTransform();
  if (!id) {
    UI.label.classList.remove('show');
    return;
  }
  if (id === 'tv') showLabel('[ CLICK TV TO CHANGE CHANNEL ]', '#b4f2ff', 1.8);
  if (id === 'hifi') showLabel('[ CLICK HI-FI TO CHANGE SOURCE ]', '#ffd8ff', 1.8);
  if (id === 'window') showLabel('[ WINDOW / WEATHER ]', '#c7f0ff', 1.4);
  if (id === 'holo') showLabel('[ HOLOCUBE / THEME ]', '#d8c2ff', 1.4);
}

function hitTest(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = (clientX - rect.left) * (RW / rect.width);
  const y = (clientY - rect.top)  * (RH / rect.height);

  if (DEBUG_LAYOUT) console.log(`hitTest: canvas px (${Math.round(x)}, ${Math.round(y)}) | rect w=${Math.round(rect.width)} left=${Math.round(rect.left)}`);

  // Specific objects first, then big background areas
  const priority = ['tv', 'holo', 'lamp', 'clock', 'hifi', 'window', 'guestbook'];
  for (const id of priority) {
    const h = hotspots.find(s => s.id === id);
    if (!h) continue;
    const r = hotspotRect(h, 'hit');
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return h;
  }
  return null;
}

setupUiControls({
  canvas,
  RW,
  RH,
  state,
  UI,
  tracks,
  hitTest,
  setFocus,
  updateUiState,
  showLabel,
  applyTheme,
  onAudioInteract: ensureAudioContext,
  onVesper: () => { if(!prefersReducedMotion()) player.listen(); },
  openGuestbook,
  getRadioStationName,
});

// v3.1: live London weather on the window (LIVE chip in the window card)
function updateWeatherAge() {
  const { text, stale } = liveWeatherStatus(state);
  for (const id of ['weatherAge', 'weatherAgeMenu']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.textContent = text ? (id === 'weatherAgeMenu' ? `· ${text}` : text) : '';
    el.classList.toggle('stale', stale);
  }
}
setInterval(updateWeatherAge, 60 * 1000); // so 'updated' turns into 'not updated since' on its own
const liveWeather = startLiveWeather({
  state,
  onStatus: updateWeatherAge,
  onChange: (w) => {
    updateUiState();
    const name = w.thunderstorm ? 'STORM' : w.snow ? 'SNOW' : w.rain ? 'RAIN' : 'CLEAR';
    showLabel(`[ LIVE WEATHER · ${name} ]`, '#c7f0ff', 1.6);
  },
});
document.getElementById('weatherLive')?.addEventListener('click', () => {
  ensureAudioContext();
  state.weatherLive = !state.weatherLive;
  try { localStorage.setItem('hush.weatherLive', state.weatherLive ? '1' : '0'); } catch {}
  showLabel(state.weatherLive ? '[ LIVE WEATHER ]' : '[ LIVE WEATHER OFF ]', '#c7f0ff');
  if (state.weatherLive) liveWeather.refresh();
  updateUiState();
});

// v3.1: a quiet note when a radio station can't be played at all
setRadioStatusHandler((status, station) => {
  if (status === 'unavailable') showLabel(`[ ${(station?.name || 'STATION').toUpperCase()} UNAVAILABLE ]`, '#ffd9a8', 2.2);
});

// v3.1: the one Settings menu (⚙, the clock, or M)
settingsMenu = createMenu({
  state,
  UI,
  updateUiState,
  showLabel,
  onAudioInteract: ensureAudioContext,
  onVesper: () => { if(!prefersReducedMotion()) player.listen(); },
  refreshLiveWeather: () => liveWeather.refresh(),
});

// v3.1: idle fade, slow drift camera and full-screen mode (F)
const ambient = createAmbient({ state, showLabel, prefersReducedMotion });

state.toggleAdaptiveQuality = () => {
  gfx.adaptiveQuality = !gfx.adaptiveQuality;
  showLabel(gfx.adaptiveQuality ? '[ ADAPTIVE ON ]' : '[ ADAPTIVE OFF ]', '#b4f2ff', 1.1);
};
state.setQualityMode = (mode) => {
  if (!mode) return;
  if (!['720p', '900p', '1080p'].includes(mode)) return;
  try {localStorage.setItem('hush.resolution',mode);} catch {}
  gfx.qualityMode = mode;
  gfx.renderScale = getRenderScale();
  showLabel(`[ ${mode.toUpperCase()} ]`, '#ffffa8', 1.1);
};



// ── TEMP LAYOUT DEBUGGER CONTROLS ─────────────────────
setupDebugControls({
  gfx,
  scaleGuides,
  debugTargets,
  getDebugLayout: () => DEBUG_LAYOUT,
  setDebugLayout: (value) => { DEBUG_LAYOUT = value; },
  getDebugScale: () => DEBUG_SCALE,
  setDebugScale: (value) => { DEBUG_SCALE = value; },
  getDebugTarget: () => debugTarget,
  setDebugTarget: (value) => { debugTarget = value; },
  getScaleGuideIndex: () => scaleGuideIndex,
  setScaleGuideIndex: (value) => { scaleGuideIndex = value; },
  getDebugRect,
  formatDebugLine,
  showLabel,
});

// v3.1: the two debug panels (~1,400 lines) are loaded only when first opened,
// so normal visitors never download or parse them.
//   Ctrl+Shift+G → graphics panel      L → city panel
let _gfxPanelLoad = null;
window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'g') || _gfxPanelLoad) return;
  e.preventDefault();
  _gfxPanelLoad = import('./debug/panel.js').then(({ createDebugPanel }) => {
    debugPanel = createDebugPanel(gfx, debugPanelDeps);
    // The panel registers its own Ctrl+Shift+G toggle from now on; open it for this press.
    gfx.debug = true;
    const el = document.getElementById('gfx-panel');
    if (el) el.style.display = 'flex';
  }).catch((err) => { _gfxPanelLoad = null; console.error('[hush] debug panel failed to load', err); });
});

const debugPanelDeps = {
  getRenderWidth,
  getRenderHeight,
  getRenderScale,
  getQualityLabel,
  getAvgFrameMs: () => avgWorkMs, // v3.1: render work per frame, not frame interval
  getLayout: () => layout,
  getHotspots: () => hotspots,
  getScaleGuides: () => scaleGuides,
  showLabel,
  getAudio: getAudioBuses,
  getDebugTargets: () => debugTargets,
  getDebugTarget: () => debugTarget,
  setDebugTarget: (t) => { debugTarget = t; },
  getDebugRect,
};

// v3.2: environment panel (debug mode, then E)
let _envPanel = null, _envPanelLoad = null;
window.addEventListener('keydown', (e) => {
  if (!gfx.debug) return;
  if (!(e.key === 'e' || e.key === 'E') || e.ctrlKey || e.metaKey || e.altKey) return;
  const active = document.activeElement;
  if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) return;
  e.preventDefault();
  if (_envPanel) { _envPanel.toggle(); return; }
  if (_envPanelLoad) return;
  _envPanelLoad = import('./debug/env-panel.js').then(({ initEnvPanel }) => {
    _envPanel = initEnvPanel({
      env, events, envDebug, fx: fxSettings, setFx, envAudioDebug, glassDebug, glassStats,
      occupancyStats, painted, getWorkMs: () => avgWorkMs, updateUiState,
    });
  }).catch((err) => { _envPanelLoad = null; console.error('[hush] environment panel failed to load', err); });
});

let _cityPanelLoad = null;
window.addEventListener('keydown', (e) => {
  if (!gfx.debug) return; // v3.1: developer panel, debug mode only
  if (!(e.key === 'l' || e.key === 'L') || e.ctrlKey || e.metaKey || e.altKey || _cityPanelLoad) return;
  const active = document.activeElement;
  if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) return;
  e.preventDefault();
  _cityPanelLoad = import('./debug/city-panel.js').then(({ initCityPanel }) => {
    initCityPanel(cityPanelDeps);
    // The panel registers its own L toggle from now on; open it for this press.
    document.getElementById('cfx-panel')?.classList.add('open');
  }).catch((err) => { _cityPanelLoad = null; console.error('[hush] city panel failed to load', err); });
});

const cityPanelDeps = {
  isDebug: () => gfx.debug,
  settings:           cityFxSettings,
  quads:              billboardQuads,
  billboards:         CITY_BILLBOARDS,
  fxState:            cityFxState,
  saveToStorage:      saveCityFxToStorage,
  getCityFxNightFactor,
  ensureLightsDensity,
  resetBillboard,
  resetAllCityFx,
  lightMasks,
  resetMaskZones,
  invalidateLightCache,
  cityDiag,
  logCityRenderData,
  checkCssScaling,
  claritySettings:    cityClaritySettings,
  saveClaritySettings,
  resetClaritySettings,
  moonSettings:       moonFxSettings,
  saveMoonFxSettings,
  resetMoonFxSettings,
};

// ── Asset drag repositioning (debug layout mode only) ──
{
  let _drag = null;
  canvas.addEventListener('mousedown', e => {
    if (!gfx.debug || !DEBUG_LAYOUT) return;
    const r = getDebugRect(debugTarget);
    if (!r || r.w == null || r.h == null) return;
    const cr = canvas.getBoundingClientRect();
    const mx = (e.clientX - cr.left) * (RW / cr.width);
    const my = (e.clientY - cr.top)  * (RH / cr.height);
    if (mx < r.x || mx > r.x + r.w || my < r.y || my > r.y + r.h) return;
    _drag = { ox: mx, oy: my, rx: r.x, ry: r.y, rect: r };
    e.preventDefault();
  });
  document.addEventListener('mousemove', e => {
    if (!_drag) return;
    const cr = canvas.getBoundingClientRect();
    const mx = (e.clientX - cr.left) * (RW / cr.width);
    const my = (e.clientY - cr.top)  * (RH / cr.height);
    _drag.rect.x = Math.round(_drag.rx + mx - _drag.ox);
    _drag.rect.y = Math.round(_drag.ry + my - _drag.oy);
  });
  document.addEventListener('mouseup', () => { _drag = null; });
}


// W key — speaker driver calibration mode
window.addEventListener('keydown', (e) => {
  // Toggle calibration — skip if user is typing in an input or debug layout is active
  // v3.1: developer tool, only while debug mode (Ctrl+Shift+G) is on
  if (!gfx.debug && !_speakerCalibMode) return;
  if ((e.key === 'w' || e.key === 'W') && !e.ctrlKey && !e.metaKey && !e.shiftKey && !DEBUG_LAYOUT) {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    _speakerCalibMode = !_speakerCalibMode;
    e.preventDefault();
    return;
  }

  // All remaining controls only fire inside calibration mode
  if (!_speakerCalibMode || DEBUG_LAYOUT) return;

  const d    = DRIVER_LIST[_speakerCalibActive];
  const conf = speakerDrivers[d.side][d.key];
  const step = e.altKey ? 10 : 1;

  if (e.key === 'Tab') {
    e.preventDefault();
    _speakerCalibActive = (_speakerCalibActive + 1) % DRIVER_LIST.length;
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    _speakerCalibMode = false;
    return;
  }
  if (e.key === 'ArrowLeft'  && !e.shiftKey) { e.preventDefault(); conf.x -= step; return; }
  if (e.key === 'ArrowRight' && !e.shiftKey) { e.preventDefault(); conf.x += step; return; }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (e.shiftKey) conf.r = Math.max(2, conf.r - (e.altKey ? 5 : 1));
    else            conf.y -= step;
    return;
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (e.shiftKey) conf.r = Math.min(80, conf.r + (e.altKey ? 5 : 1));
    else            conf.y += step;
    return;
  }
  if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    const text = JSON.stringify(speakerDrivers, null, 2);
    console.log('[speaker drivers]\n' + text);
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text);
    saveSpeakerDrivers();
    return;
  }
});

// Measurement hook for the browser perf script (scripts/perf.mjs): render work
// per frame is only recorded while _probe.on is set, so normal use pays nothing.
const _probe = { on: false, work: [], frames: 0, totalWork: 0 };
window.__hush = { fxSettings, replay, broadcast, state, gfx, updateUiState, probe: _probe, env, events, envDebug, glassDebug, glassStats, envAudioDebug, audio: getAudioBuses, signStats: signs.stats };

// snow + rain seeded at module level
loadAssets(UI);
resize();
updateUiState();
scheduleRender();

