import { flightGlint, softPool, quantizedColour } from './detail.js';
import { masterScale } from './mastering.js';
import { paneTravel } from '../scene/weather-motion.js';
// v3.1: optional scene effects, each switchable in Settings → Effects.
// Window effects are called from window-view.js (inside the window clip);
// room effects from render() in app.js, before the post passes.
// Everything here is cheap by design: cached sprites, no per-frame blur filters,
// and nothing runs while its effect is off.

const FX_KEY = 'hush.fx.v1';

export const FX_LIST = [
  ['lowPower','LOW POWER'],
  ['dimIdle','DIM WHEN IDLE'],
  ['lightningRoom', 'LIGHTNING IN ROOM'],
  ['glassDrops', 'RAIN ON GLASS'],
  ['flyingCars', 'FLYING CARS'],
  ['cityReflections', 'CITY REFLECTIONS'],
  ['searchlights', 'SEARCHLIGHTS'],
  ['moonPhase', 'REAL MOON PHASE'],
  ['lampShafts', 'LAMP LIGHT SHAFTS'],
  ['focusDepth', 'FOCUS DEPTH'],
  ['ventSteam', 'STREET STEAM'],
  ['seasonTint', 'SEASONAL TINT'],
  ['towerBeacons', 'TOWER BEACONS'],
  ['windowBreeze', 'WINDOW BREEZE'],
  ['crtSwitch', 'CRT SWITCHING'],
  ['hifiMotion', 'HI-FI MOTION'],
  ['clockBlink', 'CLOCK BLINK'],
  ['weatherIndoors', 'WEATHER INDOORS'],
  ['tvLight', 'TV LIGHT ON ROOM'],
  ['sceneNotes', 'BUILDING NOTES'],
  // v3.2 immersion pass
  ['campaigns', 'LOCAL ADVERTS'],
  ['videoSigns', 'VIDEO BILLBOARDS'],
  ['cityRoutine', 'CITY ROUTINES'],
  ['trains', 'TRAINS'],
  ['passingLight', 'PASSING LIGHTS'],
  ['neonSpill', 'NEON ON ROOM'],
  ['filmGrain', 'FILM GRAIN'],
  ['mastering', 'CINEMATIC MASTERING'],
  ['cinematicDetail', 'CINEMATIC DETAIL'],
  ['glassReflect', 'ROOM IN GLASS'],
  ['condensation', 'CONDENSATION'],
  ['broadcasts', 'CITY BROADCASTS'],
  ['idents', 'RADIO IDENTS'],
  ['airship', 'AIRSHIP'],
  ['fireworks', 'FIREWORKS'],
  ['response', 'STREET BEACONS'],
  ['premiere', 'MIDNIGHT PREMIERE'],
  ['harbourMist', 'HARBOUR MIST'],
  ['rareEvents', 'RARE EVENTS'],
  ['roomSounds', 'SILL DRIPS'],
  ['objectSounds', 'OBJECT SOUNDS'],
  ['citySoundEvents', 'DISTANT CITY SOUNDS'],
];

export const fxSettings = Object.fromEntries(FX_LIST.map(([k]) => [k, !['lowPower','dimIdle'].includes(k)]));
try {
  const saved = JSON.parse(localStorage.getItem(FX_KEY) || '{}');
  for (const k of Object.keys(fxSettings)) if (typeof saved[k] === 'boolean') fxSettings[k] = saved[k];
} catch {}

export function setFx(key, on) {
  if (!(key in fxSettings)) return;
  fxSettings[key] = !!on;
  try { localStorage.setItem(FX_KEY, JSON.stringify(fxSettings)); } catch {}
}

let state, layout, timeProfile, env, events;
export function init(deps) {
  ({ state, layout, timeProfile, env, events } = deps);
}
import { billboardLight } from './city-fx.js';

const rand = (a, b) => a + Math.random() * (b - a);
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };

// ── Real moon phase ─────────────────────────────────────────────────────
// 0 = new, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter.
const SYNODIC = 29.530588853;
const NEW_MOON_REF = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
export function moonPhase(now = Date.now()) {
  const p = ((now / 86400000 - NEW_MOON_REF) / SYNODIC) % 1;
  return p < 0 ? p + 1 : p;
}

let _moonSprite = null, _moonKey = '';
// Returns a sprite of the moon image masked to tonight's phase (cached), or null when off.
export function getPhasedMoon(img, size) {
  if (!fxSettings.moonPhase || !img || !img.naturalWidth) return null;
  const phase = moonPhase();
  const px = Math.max(8, Math.round(size));
  const key = `${px}|${phase.toFixed(3)}`;
  if (key === _moonKey && _moonSprite) return _moonSprite;
  const c = _moonSprite && _moonSprite.width === px ? _moonSprite : mk(px, px);
  const g = c.getContext('2d');
  g.clearRect(0, 0, px, px);
  // The full disc keeps its painted features as the phase mask moves.
  g.drawImage(img, 0, 0, px, px);
  // Keep only the lit part. A little earthshine stays on the dark side.
  const r = px / 2, k = r * Math.cos(phase * Math.PI * 2);
  const lit = new Path2D();
  lit.arc(r, r, r + 1, -Math.PI / 2, Math.PI / 2, false);
  lit.ellipse(r, r, Math.abs(k), r + 1, 0, Math.PI / 2, -Math.PI / 2, k > 0);
  const mask = mk(px, px), mg = mask.getContext('2d');
  mg.fillStyle = 'rgba(0,0,0,0.07)'; mg.fillRect(0, 0, px, px);
  if (phase > 0.5) { mg.translate(px, 0); mg.scale(-1, 1); } // waning: lit on the left
  mg.fillStyle = '#000'; mg.filter = `blur(${Math.max(1, px / 40)}px)`; mg.fill(lit);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(mask, 0, 0);
  g.globalCompositeOperation = 'source-over';
  _moonSprite = c; _moonKey = key;
  return c;
}

// ── Searchlights (sky, behind the city) ─────────────────────────────────
const beams = [
  { bx: 0.22, base: -0.25, swing: 0.38, rate: 0.050, ph: 0.0, len: 1.25 },
  { bx: 0.71, base: 0.18, swing: 0.32, rate: 0.037, ph: 2.1, len: 1.10 },
];
import { broadcast } from '../scene/media.js';
import { skyTraffic, harbourMist } from './skyline.js';
import { eventEnvelope as heroLevel } from '../scene/events.js';
export function drawNearMist(cx,x,y,w,h){
  harbourMist(cx,x,y,w,h,true,env,fxSettings);
}
export function drawSearchlights(cx, x, y, w, h) {
  harbourMist(cx,x,y,w,h,false,env,fxSettings);
  skyTraffic(cx,x,y,w,h,events,fxSettings,env);
  const sweep=events.get('beams');
  if (!fxSettings.rareEvents || !fxSettings.searchlights || !sweep || env.reduced) return;
  const tp = timeProfile();
  const a = heroLevel(sweep,8,10)*0.21 * (tp.night + tp.sunset * 0.4) * (state.weather.snow || state.weather.rain ? 1.35 : 1);
  if (a < 0.004) return;
  cx.save();
  cx.globalCompositeOperation = 'lighter';
  for (const b of beams) {
    const ang = b.base + Math.sin(state.t * b.rate * Math.PI * 2 + b.ph) * b.swing;
    const ox = x + b.bx * w, oy = y + h * 0.78;
    const L = h * b.len, spread = 0.06;
    const tx = ox + Math.sin(ang) * L, ty = oy - Math.cos(ang) * L;
    const g = cx.createLinearGradient(ox, oy, tx, ty);
    g.addColorStop(0, `rgba(200,215,255,${a})`);
    g.addColorStop(0.55, `rgba(180,200,255,${a * 0.45})`);
    g.addColorStop(1, 'rgba(180,200,255,0)');
    cx.fillStyle = g;
    cx.beginPath();
    cx.moveTo(ox - 3, oy);
    cx.lineTo(ox + Math.sin(ang - spread) * L, oy - Math.cos(ang - spread) * L);
    cx.lineTo(ox + Math.sin(ang + spread) * L, oy - Math.cos(ang + spread) * L);
    cx.lineTo(ox + 3, oy);
    cx.closePath();
    cx.fill();
  }
  cx.restore();
}

// ── Flying cars (in front of the distant city) ──────────────────────────
export function drawFlyingCars(cx, x, y, w, h, dt) {
  if (!fxSettings.flyingCars || !env) return;
  const cars = env.airCars;
  const tp = timeProfile();
  const glow = 0.45 + 0.55 * (tp.night + tp.sunset * 0.5);
  cx.save();
  for (let i = cars.length - 1; i >= 0; i--) {
    const c = cars[i];
    const px = x + c.x * w, py = y + c.y * h + Math.sin(state.t * 0.9 + c.bob) * 2;
    const s = c.size;
    // trail
    const tl = 26 * s;
    const tg = cx.createLinearGradient(px, py, px - c.dir * tl, py);
    tg.addColorStop(0, `rgba(${c.col},${0.22 * glow})`);
    tg.addColorStop(1, `rgba(${c.col},0)`);
    cx.fillStyle = tg;
    cx.fillRect(Math.min(px, px - c.dir * tl), py - 0.6 * s, tl, 1.2 * s);
    // body
    cx.fillStyle = 'rgba(10,8,18,0.85)';
    cx.fillRect(px - 4 * s, py - 1.2 * s, 8 * s, 2.4 * s);
    // lights: white front, red rear, and the underglow
    cx.globalCompositeOperation = 'lighter';
    cx.fillStyle = `rgba(255,250,235,${0.9 * glow})`;
    cx.fillRect(px + c.dir * 3.6 * s - 0.8 * s, py - 0.7 * s, 1.6 * s, 1.2 * s);
    cx.fillStyle = `rgba(255,60,60,${0.75 * glow})`;
    cx.fillRect(px - c.dir * 3.8 * s - 0.6 * s, py - 0.6 * s, 1.2 * s, 1 * s);
    cx.fillStyle = `rgba(${c.col},${0.35 * glow})`;
    cx.fillRect(px - 3 * s, py + 1.2 * s, 6 * s, 0.8 * s);
    // anti-collision strobe: a quick double blink
    const ph = (state.t * 0.9 + c.bob) % 1;
    if (ph < 0.05 || (ph > 0.12 && ph < 0.16)) {
      cx.fillStyle = 'rgba(255,255,255,0.95)';
      cx.fillRect(px - 0.7 * s, py - 2.2 * s, 1.4 * s, 1.4 * s);
    }
    cx.globalCompositeOperation = 'source-over';
  }
  cx.restore();
}

// ── Red aviation beacons on the tower tops ─────────────────────────────
// Logical positions picked from the painted skyline (static city art).
const BEACONS = [
  { x: 605, y: 190, ph: 0.35 },
  { x: 897, y: 247, ph: 0.7 },
  { x: 1132, y: 350, ph: 0.15 },
  { x: 1410, y: 416, ph: 0.5 },
];
let _beacon = null;
function beaconSprite() {
  if (_beacon) return _beacon;
  _beacon = mk(32, 32);
  const g = _beacon.getContext('2d');
  const rg = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  rg.addColorStop(0, 'rgba(255,235,225,1)');
  rg.addColorStop(0.12, 'rgba(255,70,60,0.95)');
  rg.addColorStop(0.4, 'rgba(255,40,40,0.25)');
  rg.addColorStop(1, 'rgba(255,30,30,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 32, 32);
  return _beacon;
}
export function drawTowerBeacons(cx) {
  if (!fxSettings.towerBeacons) return;
  const tp = timeProfile();
  const vis = 0.35 + 0.65 * (tp.night + tp.sunset * 0.6);
  const img = beaconSprite();
  cx.save();
  cx.globalCompositeOperation = 'lighter';
  for (const b of BEACONS) {
    // slow pulse: ~1.2s glow every 2.6s, eased in and out
    const p = ((state.t / 2.6) + b.ph) % 1;
    const on = p < 0.45 ? Math.sin((p / 0.45) * Math.PI) : 0;
    if (on < 0.02) continue;
    cx.globalAlpha = on * vis;
    const r = 7 + 3 * on;
    cx.drawImage(img, b.x - r, b.y - r, r * 2, r * 2);
  }
  cx.restore();
}

// ── Street vent steam (down at street level) ────────────────────────────
let _puff = null;
function puffSprite() {
  if (_puff) return _puff;
  _puff = mk(64, 64);
  const g = _puff.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(225,225,240,0.55)');
  rg.addColorStop(0.5, 'rgba(210,210,230,0.22)');
  rg.addColorStop(1, 'rgba(200,200,220,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  return _puff;
}
const vents = [0.14, 0.43, 0.66, 0.9].map((vx, i) => ({ vx, puffs: Array.from({ length: 7 }, (_, j) => ({ life: (j / 7) + i * 0.13, drift: rand(-1, 1) })) }));
export function drawVentSteam(cx, x, y, w, h, dt) {
  if (!fxSettings.ventSteam) return;
  const img = puffSprite();
  const streetY = y + h - 18;
  const tp = timeProfile();
  const a = 0.5 + 0.5 * tp.night;
  cx.save();
  for (const v of vents) {
    for (const p of v.puffs) {
      p.life += dt / 7;
      if (p.life >= 1) { p.life -= 1; p.drift = rand(-1, 1); }
      const L = p.life;
      const size = 14 + L * 60;
      const px = x + v.vx * w + p.drift * L * 18 + Math.sin(state.t * 0.5 + L * 6) * 3;
      const py = streetY - L * 120;
      cx.globalAlpha = a * Math.sin(Math.PI * L) * 0.85;
      cx.drawImage(img, px - size / 2, py - size / 2, size, size * 0.8);
    }
  }
  cx.restore();
}

// ── Raindrops running down the glass, with refraction ───────────────────
const drops = [];
export function drawRunningDrops(cx, x, y, w, h, dt) {
  const raining = state.weather.rain || state.weather.thunderstorm;
  const glass = 1 - (state.winAnim || 0);
  if (!fxSettings.glassDrops || !raining || glass < 0.05) { if (!raining) drops.length = 0; return; }
  const want = state.weather.thunderstorm ? 26 : 18;
  if (drops.length < want && Math.random() < dt * 4) {
    drops.push({ x: x + rand(8, w - 8), y: y + rand(0, h * 0.6), r: rand(2.2, 4.6), v: 0, hold: rand(0.2, 2.5), trail: [] });
  }
  const src = cx.canvas;
  const m = cx.getTransform();
  cx.save();
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    if (d.hold > 0) d.hold -= dt;
    else {
      d.v = Math.min(d.v + dt * 60 * d.r / 3, 90 * d.r / 3);
      d.y += d.v * dt;
      d.x += Math.sin(d.y * 0.05) * 0.15;
      if (Math.random() < dt * 0.6) { d.hold = rand(0.1, 0.8); d.v = 0; }
      if (d.trail.length === 0 || d.y - d.trail[d.trail.length - 1].y > 5) {
        d.trail.push({ x: d.x, y: d.y, a: 1 });
        if (d.trail.length > 14) d.trail.shift();
      }
    }
    if (d.y - d.r > y + h) { drops.splice(i, 1); continue; }
    // trail of tiny beads
    for (const t of d.trail) {
      t.a -= dt * 0.35;
      if (t.a <= 0) continue;
      cx.fillStyle = `rgba(210,225,255,${0.16 * t.a * glass})`;
      cx.beginPath(); cx.arc(t.x, t.y - 2, d.r * 0.32, 0, Math.PI * 2); cx.fill();
    }
    // refraction: a flipped, wider patch of the view behind, inside the bead
    const sr = d.r * 3.2;
    const sx = (d.x - sr) * m.a + m.e, sy = (d.y - sr) * m.d + m.f, sw = sr * 2 * m.a, sh = sr * 2 * m.d;
    cx.save();
    cx.globalAlpha = 0.85 * glass;
    cx.beginPath(); cx.ellipse(d.x, d.y, d.r, d.r * 1.15, 0, 0, Math.PI * 2); cx.clip();
    if (sx >= 0 && sy >= 0 && sx + sw <= src.width && sy + sh <= src.height) {
      cx.translate(d.x, d.y); cx.scale(1, -1);
      cx.drawImage(src, sx, sy, sw, sh, -d.r, -d.r * 1.15, d.r * 2, d.r * 2.3);
    }
    cx.restore();
    // rim and highlight
    cx.globalAlpha = glass;
    cx.strokeStyle = 'rgba(8,10,20,0.35)';
    cx.lineWidth = 0.8;
    cx.beginPath(); cx.ellipse(d.x, d.y, d.r, d.r * 1.15, 0, 0, Math.PI * 2); cx.stroke();
    cx.fillStyle = 'rgba(255,255,255,0.55)';
    cx.beginPath(); cx.arc(d.x - d.r * 0.35, d.y - d.r * 0.45, d.r * 0.25, 0, Math.PI * 2); cx.fill();
    cx.globalAlpha = 1;
  }
  cx.restore();
}

// ── Rain splashing on the sill when the window is open ─────────────────
const splashes = [];
export function drawSillSplashes(cx, x, y, w, h, dt) {
  const raining = state.weather.rain || state.weather.thunderstorm;
  const open = state.winAnim || 0;
  if (!fxSettings.weatherIndoors || !raining || open < 0.2) { splashes.length = 0; return; }
  const gap = paneTravel(open, w);
  const rate = (state.weather.thunderstorm ? 40 : 22) * gap / (0.41 * w);
  let n = rate * dt;
  while (n > 0) {
    if (Math.random() < n) {
      const sx = x + w / 2 + rand(-gap, gap), sy = y + h - 3;
      for (let k = 0; k < 3; k++) splashes.push({ x: sx, y: sy, vx: rand(-28, 28), vy: rand(-55, -25), life: 0, max: rand(0.18, 0.32) });
    }
    n -= 1;
  }
  cx.save();
  cx.fillStyle = 'rgba(200,220,255,0.55)';
  for (let i = splashes.length - 1; i >= 0; i--) {
    const s = splashes[i];
    s.life += dt;
    if (s.life > s.max) { splashes.splice(i, 1); continue; }
    s.vy += 260 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
    cx.globalAlpha = 1 - s.life / s.max;
    cx.fillRect(s.x, s.y, 1.2, 1.2);
  }
  cx.restore();
}

// ── End of window: focus depth blur, and sample the city for reflections ─
let _dofSmall = null, _refl = null, _reflMask = null, _reflTimer = 0, _dof = 0;
export function drawWindowEndFx(cx, x, y, w, h, dt) {
  const src = cx.canvas;
  const m = cx.getTransform();
  const sx = x * m.a + m.e, sy = y * m.d + m.f, sw = w * m.a, sh = h * m.d;
  if (sx < 0 || sy < 0 || sx + sw > src.width + 1 || sy + sh > src.height + 1) return;

  // Sample the lower city (billboards, street) every few frames for the floor reflection
  if (fxSettings.cityReflections) {
    _reflTimer -= dt;
    if (_reflTimer <= 0 || !_refl) {
      _reflTimer = 0.2;
      if (!_refl) { _refl = mk(192, 48); _reflMask = mk(192, 48); }
      const g = _refl.getContext('2d');
      g.globalCompositeOperation = 'copy';
      g.save(); g.translate(0, 48); g.scale(1, -1);
      g.drawImage(src, sx, sy + sh * 0.35, sw, sh * 0.6, 0, 0, 192, 48);
      g.restore();
      g.globalCompositeOperation = 'source-over';
    }
  }

  // Far city softens while you're looking at an object in the room
  const target = fxSettings.focusDepth && state.focus && state.focus !== 'window' ? 1 : 0;
  _dof += (target - _dof) * Math.min(1, dt * 3);
  if (_dof > 0.01) {
    if (!_dofSmall) _dofSmall = mk(160, 72);
    const g = _dofSmall.getContext('2d');
    g.globalCompositeOperation = 'copy';
    g.drawImage(src, sx, sy, sw, sh, 0, 0, 160, 72);
    g.globalCompositeOperation = 'source-over';
    cx.save();
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.globalAlpha = 0.8 * _dof;
    cx.drawImage(_dofSmall, x, y, w, h);
    cx.restore();
  }
}

// Fades the reflection out downwards, and feathers the other three edges so it
// never shows as a box on the table or floor.
let _reflFeather = null;
function reflFeather() {
  if (_reflFeather) return _reflFeather;
  _reflFeather = mk(192, 48);
  const g = _reflFeather.getContext('2d');
  const down = g.createLinearGradient(0, 0, 0, 48);
  down.addColorStop(0, 'rgba(0,0,0,0)'); down.addColorStop(0.25, 'rgba(0,0,0,0.8)'); down.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = down; g.fillRect(0, 0, 192, 48);
  g.globalCompositeOperation = 'destination-in';
  const across = g.createLinearGradient(0, 0, 192, 0);
  across.addColorStop(0, 'rgba(0,0,0,0)'); across.addColorStop(0.12, 'rgba(0,0,0,1)');
  across.addColorStop(0.88, 'rgba(0,0,0,1)'); across.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = across; g.fillRect(0, 0, 192, 48);
  return _reflFeather;
}

// ── Snow coming in through the open window ─────────────────────────────
const inFlakes = [];
let _flake = null;
function flakeSprite() {
  if (_flake) return _flake;
  _flake = mk(16, 16);
  const g = _flake.getContext('2d');
  const rg = g.createRadialGradient(8, 8, 0, 8, 8, 8);
  rg.addColorStop(0, 'rgba(255,255,255,0.95)');
  rg.addColorStop(0.45, 'rgba(235,242,255,0.5)');
  rg.addColorStop(1, 'rgba(230,240,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 16, 16);
  return _flake;
}
function drawIndoorSnow(cx, RW, RH, dt) {
  const open = state.winAnim || 0;
  const on = fxSettings.weatherIndoors && state.weather.snow && open > 0.3;
  if (!on && !inFlakes.length) return;
  const win = layout.win;
  if (on && inFlakes.length < 26 && Math.random() < dt * 3.5 * open) {
    inFlakes.push({
      x0: win.x + 30 + Math.random() * (win.w - 60), y0: win.y + win.h * rand(0.15, 0.85),
      z: 0, vz: rand(0.06, 0.11), sway: rand(0, 6.28), size: rand(2, 3.4),
    });
  }
  // Perspective: flakes come off the window plane towards the viewer
  const vx = RW * 0.5, vy = RH * 0.45;
  const img = flakeSprite();
  const dr = state.draughtX || 0;
  cx.save();
  for (let i = inFlakes.length - 1; i >= 0; i--) {
    const f = inFlakes[i];
    f.z += f.vz * dt * (1 + dr * 0.6);
    if (f.z >= 1) { inFlakes.splice(i, 1); continue; }
    const k = 1 + f.z * 1.6;
    const px = vx + (f.x0 - vx) * k + Math.sin(state.t * 0.8 + f.sway) * 14 * f.z + dr * 60 * f.z;
    const py = vy + (f.y0 - vy) * k + f.z * f.z * 260;
    const r = f.size * (1 + f.z * 3);
    // fade in off the glass, melt away before reaching the viewer
    cx.globalAlpha = Math.min(1, f.z * 6) * Math.max(0, 1 - Math.pow(f.z / 0.95, 3)) * 0.85;
    cx.drawImage(img, px - r, py - r, r * 2, r * 2);
  }
  cx.restore();
}

// ── Room effects (drawn over the composed room, before post passes) ─────
let _shaft = null, _shaftKey = '';
const motes = Array.from({ length: 22 }, () => ({ u: Math.random(), v: Math.random(), s: rand(0.6, 1.6), ph: rand(0, 6.28), sp: rand(0.008, 0.02) }));

function lampShaftSprite(len, wTop, wBot) {
  const key = `${len}|${wTop}|${wBot}`;
  if (_shaft && key === _shaftKey) return _shaft;
  const W = Math.ceil(wBot * 2 + 20), H = Math.ceil(len);
  const c = mk(W, H), g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(255,205,140,0.5)');
  grad.addColorStop(0.6, 'rgba(255,190,120,0.18)');
  grad.addColorStop(1, 'rgba(255,180,110,0)');
  g.fillStyle = grad;
  g.filter = 'blur(6px)';
  g.beginPath();
  g.moveTo(W / 2 - wTop, 0); g.lineTo(W / 2 + wTop, 0);
  g.lineTo(W / 2 + wBot, H); g.lineTo(W / 2 - wBot, H);
  g.closePath(); g.fill();
  _shaft = c; _shaftKey = key;
  return c;
}

function seasonColour(now = new Date()) {
  const mth = now.getMonth(); // London is UTC±1, close enough for a season
  if (mth === 11 || mth <= 1) return 'rgba(150,185,255,0.07)'; // winter: frostier
  if (mth <= 4) return 'rgba(190,255,200,0.04)';               // spring: fresh
  if (mth <= 7) return 'rgba(255,205,140,0.06)';               // summer: warmer
  return 'rgba(255,170,110,0.06)';                              // autumn: amber
}
let _season = seasonColour(), _seasonCheck = 0;

export function drawRoomFx(cx, RW, RH, dt) {
  const win = layout.win;

  const premiere=broadcast.premiere;
  const ship=premiere || events.get('airship');
  if(ship && fxSettings.rareEvents && fxSettings.airship && fxSettings.neonSpill && !env.reduced){
    const u=premiere ? (ship.t-45)/110 : ship.t/ship.dur;
    const x=win.x+win.w*(1.11-1.22*u);
    const a=Math.max(0,Math.sin(Math.PI*u))*env.night;
    cx.save();
    cx.globalCompositeOperation='screen';
    pool(cx,x,666,244,22,premiere?'#d94765':'#ffc786',a*.16);
    pool(cx,x,810,280,52,'#ffa969',a*.046);
    cx.restore();
  }
  const response=events.get('response');
  if(response && fxSettings.response && fxSettings.rareEvents && !env.reduced){
    const x=win.x+win.w*(.33+.34*response.t/response.dur);
    const level=heroLevel(response,4,5)*(.5+.5*Math.sin(response.t*4));
    cx.save();
    cx.globalCompositeOperation='screen';
    pool(cx,x,win.y+win.h-34,96,32,'#649fff',level*.24);
    pool(cx,x,win.y+win.h+12,131,9,'#74bcff',level*.11);
    cx.restore();
  }
  // Lamp light shafts with drifting dust
  const lampLv = state.lampGlow ?? (state.lampOn ? 1 : 0);
  if (fxSettings.lampShafts && lampLv > 0.01) {
    const mouth = layout.lampMouth, tgt = layout.lampTarget;
    const len = Math.max(60, (tgt.y - mouth.y) * 1.9);
    const img = lampShaftSprite(len, 14, 70);
    const ang = Math.atan2(tgt.x - mouth.x, tgt.y - mouth.y);
    const breathe = 0.85 + 0.15 * Math.sin(state.t * 0.4);
    cx.save();
    cx.translate(mouth.x, mouth.y + 6);
    cx.rotate(-ang);
    cx.globalCompositeOperation = 'screen';
    cx.globalAlpha = 0.32 * breathe * lampLv;
    cx.drawImage(img, -img.width / 2, 0);
    // dust motes inside the cone
    cx.globalCompositeOperation = 'lighter';
    for (const p of motes) {
      p.v = (p.v + p.sp * dt) % 1;
      const v = p.v;
      const half = 14 + (70 - 14) * v;
      const dr = state.draughtX || 0;
      const u = (p.u - 0.5) * 2 * half * 0.8 + Math.sin(state.t * (0.6 + dr) + p.ph) * 6 * (1 + dr * 2);
      const tw = 0.5 + 0.5 * Math.sin(state.t * 1.7 + p.ph);
      cx.globalAlpha = 0.5 * tw * Math.sin(Math.PI * v) * lampLv;
      cx.fillStyle = 'rgba(255,225,180,1)';
      cx.fillRect(u, v * len, p.s, p.s);
    }
    cx.restore();
  }

  // City colours on the glossy table and floor
  if (fxSettings.cityReflections && _refl) {
    const tp = timeProfile();
    const a = (0.05 + 0.05 * tp.night) * masterScale(fxSettings.mastering, 'floorReflection');
    const g = _reflMask.getContext('2d');
    g.globalCompositeOperation = 'copy';
    g.drawImage(_refl, 0, 0);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(reflFeather(), 0, 0);
    g.globalCompositeOperation = 'source-over';
    cx.save();
    cx.globalCompositeOperation = 'screen';
    cx.imageSmoothingEnabled = true;
    const ripple = state.weather.rain || state.weather.thunderstorm ? Math.sin(state.t * 1.3) * 4 : 0;
    cx.globalAlpha = a;            // floor, below the window
    cx.drawImage(_reflMask, win.x - 40 + ripple, 800, win.w + 80, 280);
    cx.globalAlpha = a * 0.8;      // table top
    cx.drawImage(_reflMask, 830, 880 + ripple * 0.3, 860, 120);
    cx.restore();
  }

  // Snowflakes drift in through the open window and melt
  drawIndoorSnow(cx, RW, RH, dt);

  // v3.2: light from outside reaching into the room
  drawPassingLight(cx);
  drawNeonSpill(cx, RW, RH);

  // The TV's picture flickers on the room (v3.2: fades out with the set)
  if (fxSettings.tvLight && state.tvLight) {
    const L = state.tvLight;
    const tp = timeProfile();
    const a = L.a * (0.45 + 0.55 * tp.night);
    if (a > 0.004) {
      const o = layout.tvGlowSpill || { x: 1111, y: 733 };
      const s = layout.screen;
      cx.save();
      cx.globalCompositeOperation = 'screen';
      if (fxSettings.cinematicDetail) {
        const col=quantizedColour(L.r,L.g,L.b);
        // Correctly anchored to the set and stand, not a blanket of light.
        softPool(cx,s.x+s.w*.5,s.y+s.h+9,119,44,col,a*.85);
        softPool(cx,s.x+s.w*.5-60,s.y+s.h+36,166,43,col,a*.38);
        softPool(cx,s.x-37,s.y+s.h*.5,48,77,col,a*.27);
      } else {
      const g = cx.createRadialGradient(s.x + s.w / 2, s.y + s.h / 2, 20, o.x, o.y + 40, 480);
      g.addColorStop(0, `rgba(${L.r},${L.g},${L.b},${a})`);
      g.addColorStop(0.45, `rgba(${L.r},${L.g},${L.b},${a * 0.4})`);
      g.addColorStop(1, `rgba(${L.r},${L.g},${L.b},0)`);
      cx.fillStyle = g;
      // From the top of the gradient's outer circle (it was cut at s.y - 120,
      // a visible horizontal edge across the window).
      const top = o.y + 40 - 480;
      cx.fillRect(o.x - 520, top, 1040, RH - top);
      }
      cx.restore();
    }
  }

  // Lightning comes in through the window: v3.2 shapes it like the window
  // (a pool of light thrown onto the floor and the ceiling lip, a glow at the
  // opening), scaled by how near the strike is, instead of lighting everything
  if (fxSettings.lightningRoom && state.lightningFlash > 0.01) drawLightningRoom(cx, RW, RH, win);

  // Seasonal tint (checked once a minute)
  if (fxSettings.seasonTint) {
    _seasonCheck -= dt;
    if (_seasonCheck <= 0) { _season = seasonColour(); _seasonCheck = 60; }
    cx.save();
    cx.globalCompositeOperation = 'soft-light';
    cx.fillStyle = _season;
    cx.fillRect(0, 0, RW, RH);
    cx.restore();
  }
}


// ── v3.2: passing light from traffic below, sweeping the ceiling ─────────
// Headlights in the street throw light up through the window; it slides
// across the ceiling near the window wall. Soft, slow, mostly warm.
// Elliptical pools taper to zero at the bounds, including on the brass edges.
function pool(cx, x, y, rx, ry, colour, amount, angle = 0) {
  if (amount < 0.001) return;
  if (fxSettings.cinematicDetail) return softPool(cx,x,y,rx,ry,colour,amount,angle);
  cx.save();
  cx.translate(x, y);
  if (angle) cx.rotate(angle);
  cx.scale(rx, ry);
  cx.globalAlpha = Math.min(1, amount);
  const g = cx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'transparent');
  cx.fillStyle = g;
  cx.fillRect(-1, -1, 2, 2);
  cx.restore();
}

function drawPassingLight(cx) {
  if (!fxSettings.passingLight || !env || env.reduced) return;
  const tp = timeProfile();
  const dark = Math.max(0, tp.night + tp.sunset * 0.4 - tp.day * 0.5);
  if (dark < 0.05) return;
  cx.save();
  cx.globalCompositeOperation = 'screen';
  if (fxSettings.cinematicDetail && fxSettings.flyingCars) {
    const w = layout.win;
    for (const car of env.airCars) {
      const {x, level} = flightGlint(car,dark);
      if (level < .002) continue;
      const pos = w.x+w.w*x;
      const col = 'rgb('+car.col+')';
      // Sill and lintel, not the entire room; all motion comes from the car.
      softPool(cx,pos,w.y+w.h+5,96,10,col,level);
      softPool(cx,pos,w.y-5,124,12,col,level*.65);
    }
  }
  for (const p of env.passing) {
    const k = p.dir > 0 ? p.p : 1 - p.p;
    const light = p.a * Math.sin(Math.PI * p.p) * dark;
    const colour = p.dir > 0 ? '#ffdaaa' : '#c2d8ef';
    pool(cx, 380 + k * 1160, 112, 260, 46, colour, light * 0.22);
    const amp = layout.rackDisplay;
    pool(cx, amp.x - 98 + 189 * k, amp.y + 20, 38, 6, colour, light * 0.15);
    const t = layout.table;
    pool(cx, t.x + t.w * (0.25 + k * 0.45), t.y + t.h * 0.615, 118, 4, colour, light * 0.11);
  }
  cx.restore();
}

// Smooth the reflected colour separately from the bright billboard animation.
const reflected = billboardLight.map(() => ({ r: 0, g: 0, b: 0, level: 0 }));
function drawNeonSpill(cx, RW, RH) {
  if (!fxSettings.neonSpill) return;
  const tp = timeProfile();
  const dark = Math.max(0, tp.night + tp.sunset * 0.5);
  if (dark < 0.05) return;
  const blend = 1 - Math.exp(-state.dt * (env.reduced ? 0.45 : 1.6));
  cx.save();
  cx.globalCompositeOperation = 'screen';
  for (let i = 0; i < billboardLight.length; i++) {
    const b = billboardLight[i], c = reflected[i];
    if (!b.x) continue;
    for (const key of ['r', 'g', 'b', 'level']) c[key] += (b[key] - c[key]) * blend;
    const a = c.level * dark;
    if (a < 0.01) continue;
    const colour = fxSettings.cinematicDetail ? quantizedColour(c.r,c.g,c.b) : 'rgb(' + Math.round(c.r) + ',' + Math.round(c.g) + ',' + Math.round(c.b) + ')';
    const offset = b.x - RW / 2;
    pool(cx, b.x, 666, 305, 33, colour, a * 0.13);
    pool(cx, RW / 2 + offset * 1.32, 804, 310, 74, colour, a * 0.043);
    if (offset < 0) {
      const chair = layout.chair;
      pool(cx, chair.x + chair.w * 0.46, chair.y + 42, 58, 9, colour, a * 0.075, 0.38);
    } else {
      const screen = layout.screen;
      pool(cx, screen.x + 46, screen.y - 13, 74, 6, colour, a * 0.10, -0.08);
    }
  }
  cx.restore();
}

// ── v3.2: lightning thrown into the room through the window ──────────────
let _bolt = null;
function lightningSprite() {
  if (_bolt) return _bolt;
  // the window's light on the floor: a trapezoid widening towards the viewer
  _bolt = mk(480, 160);
  const g = _bolt.getContext('2d');
  g.filter = 'blur(10px)';
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath(); g.moveTo(140, 10); g.lineTo(340, 10); g.lineTo(460, 150); g.lineTo(20, 150); g.closePath(); g.fill();
  return _bolt;
}
function drawLightningRoom(cx, RW, RH, win) {
  const f = state.lightningFlash;
  const near = state.lightningNear ?? 0.5;
  const k = f * (0.3 + 0.7 * near);
  const sx = env ? env.storm.x : 0.5;
  cx.save();
  cx.globalCompositeOperation = 'screen';
  // glow at the opening
  const ox = win.x + win.w * sx, oy = win.y + win.h * 0.5;
  const g = cx.createRadialGradient(ox, oy, 40, ox, oy, win.w * 0.9);
  g.addColorStop(0, `rgba(200,215,255,${(0.32 * k).toFixed(3)})`);
  g.addColorStop(0.6, `rgba(170,190,250,${(0.08 * k).toFixed(3)})`);
  g.addColorStop(1, 'rgba(150,170,240,0)');
  cx.fillStyle = g;
  cx.fillRect(0, 0, RW, RH);
  // the window's shape thrown onto the floor beyond the cabinet, shifted
  // away from the strike, and a strip along the ceiling lip
  const img = lightningSprite();
  cx.globalAlpha = 0.22 * k;
  const shift = (0.5 - sx) * 260;
  cx.drawImage(img, win.x - 120 + shift, 760, win.w + 240, 300);
  cx.globalAlpha = 0.16 * k;
  cx.drawImage(img, win.x + 60 - shift * 0.5, 0, win.w - 120, 150);
  if (fxSettings.cinematicDetail) {
    softPool(cx,ox,win.y+win.h+3,win.w*.27,17,'#cddcff',k*.25);
    const jamb = sx < .5 ? win.x : win.x+win.w;
    softPool(cx,jamb,win.y+win.h*.5,23,win.h*.48,'#cddcff',k*.18);
  }
  cx.restore();
}
