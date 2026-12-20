import { BLACKOUT_ZONES, powerCutAt, districtLight, shiftStrength, railGaps, carPitch } from '../scene/districts.js';
// v3.2 immersion pass: the city keeps its own hours.
//
// - Occupancy: the windows already lit in the painted skyline are found once
//   at load (warm bright cells in city-night.webp) and follow the shared city
//   routine: offices empty through the late evening, homes go dark one by one
//   after midnight, a few lights stay on all night, early risers appear at
//   five. Dark windows are painted into one cached overlay that is rebuilt
//   only when something changes (checked once a second), so each frame costs
//   a single drawImage.
// - Trains on a fixed elevated line low in the view, seen between the objects
//   on the cabinet, with their own lit carriages, braking and holding at signals.
// - Street traffic on the existing avenue, density following the routine.
// - Rare event visuals (blackout, neighbour's light, rooftop maintenance
//   light, vent burst, shooting star, distant storm) read from the scheduler.
//
// All drawing happens inside the window clip in window-view.js.

import { windowLit, hash01 } from '../scene/environment.js';
import { eventEnvelope } from '../scene/events.js';
import { billboardLight, CITY_BILLBOARDS } from './city-fx.js';

export const CITY_LIFE_TUNING = {
  offAlpha: 0.88,             // how fully a switched-off painted window goes dark
  offColour: [12, 13, 22],    // the facade behind a dark window
  trainY: [603, 609],         // the two tracks (logical px)
  carH: 3.6,
  viaductAlpha: 0.55,
  roadY: 635,                 // existing avenue (window-view draws the road)
  ventPos: { x: 1336, y: 508 }, // a rooftop plant room on the right
  beaconSpots: [{ x: 1036, y: 461 }, { x: 772, y: 414 }, { x: 1388, y: 498 }],
};

let env = null, events = null, getCrop = null, fx = null, state = null;
export function initCityLife(deps) {
  ({ env, events, getCrop, fx, state } = deps);
}

// ── Painted window detection (once per city image) ─────────────────────────
// cells: { x, y, w, h (image px), sx, sy, sw, sh (logical px), kind, seed, lit }
export const painted = { cells: [], ready: false, img: null, debug: { count: 0, ms: 0 } };

function detectPaintedWindows(img) {
  const t0 = performance.now();
  const W = 768, H = Math.round(W * img.naturalHeight / img.naturalWidth);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, W, H);
  let d;
  try { d = g.getImageData(0, 0, W, H).data; } catch { return; }
  const warm = new Uint8Array(W * H);
  for (let i = 0, p = 0; p < W * H; p++, i += 4) {
    const r = d[i], gg = d[i + 1], b = d[i + 2], a = d[i + 3];
    const lum = 0.3 * r + 0.59 * gg + 0.11 * b;
    // warm lit windows, and the cooler white office lights (low saturation,
    // so billboards and neon stay out)
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    if (a > 200 && ((lum > 95 && r > b + 25) || (lum > 125 && mx - mn < 60))) warm[p] = 1;
  }
  // 2×2 cells; skip the inside of big lit blobs (billboards, lit lobbies)
  const cells = [];
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : warm[y * W + x]);
  for (let y = 0; y < H - 1; y += 2) {
    for (let x = 0; x < W - 1; x += 2) {
      const n = at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1);
      if (n < 2) continue;
      let around = 0;
      for (let k = -2; k <= 3; k++) around += at(x + k, y - 2) + at(x + k, y + 3) + at(x - 2, y + k) + at(x + 3, y + k);
      if (around > 17) continue; // solid area, not a window
      cells.push({ x, y });
    }
  }
  // Join horizontal runs into rooms (up to 3 cells switch together)
  const rooms = [];
  cells.sort((a, b) => a.y - b.y || a.x - b.x);
  for (const cl of cells) {
    const last = rooms[rooms.length - 1];
    if (last && last.y === cl.y && cl.x - (last.x + last.w) <= 0 && last.w < 6) last.w += 2;
    else rooms.push({ x: cl.x, y: cl.y, w: 2, h: 2 });
  }
  const sx = img.naturalWidth / W;
  painted.cells = rooms.map((r, i) => ({
    ix: r.x * sx, iy: r.y * sx, iw: r.w * sx, ih: r.h * sx,
    // Towers above the low city are mostly offices; the low blocks are homes
    kind: r.y < H * 0.62 ? (hash01(i, 9) < 0.8 ? 'office' : 'home') : (hash01(i, 9) < 0.15 ? 'office' : 'home'),
    seed: (r.y * 7919 + r.x * 104729) | 0,
    lit: true, forced: 0,
  }));
  painted.img = img;
  painted.ready = true;
  painted.debug = { count: painted.cells.length, ms: +(performance.now() - t0).toFixed(1) };
}

// Map painted cells to logical window coordinates with the city's current crop
let _cropKey = '';
function mapCells(crop) {
  const key = `${crop.sx.toFixed(1)}|${crop.sy.toFixed(1)}|${crop.sw.toFixed(1)}|${crop.dx}|${crop.dw}`;
  if (key === _cropKey) return false;
  _cropKey = key;
  const kx = crop.dw / crop.sw, ky = crop.dh / crop.sh;
  // Painted billboards are animated by city-fx; leave them alone
  const bb = CITY_BILLBOARDS.map((b) => ({ x0: b.x - 6, y0: b.y - 6, x1: b.x + b.w + 6, y1: b.y + b.h + 6 }));
  for (const c of painted.cells) {
    c.sx = crop.dx + (c.ix - crop.sx) * kx;
    c.sy = crop.dy + (c.iy - crop.sy) * ky;
    c.sw = c.iw * kx; c.sh = c.ih * ky;
    c.billboard = bb.some((b) => c.sx > b.x0 && c.sx < b.x1 && c.sy > b.y0 && c.sy < b.y1);
  }
  return true;
}

// Painted windows keep the art's ~22:00 look at 22:00, then follow the hours
export function paintedLit(kind, seed, hour) {
  const h = ((hour % 24) + 24) % 24;
  const r1 = hash01(seed, 11), r2 = hash01(seed, 12), r3 = hash01(seed, 13);
  if (r3 < (kind === 'office' ? 0.1 : 0.06)) return true; // always-on
  const offAt = kind === 'office' ? 22.2 + Math.pow(r1, 1.5) * 4.6 : 22.8 + Math.pow(r1, 1.25) * 4.2;
  const onAt = kind === 'office' ? 6.6 + r2 * 2.4 : (r2 < 0.5 ? 5.3 + r2 * 3.4 : 16.4 + r2 * 3);
  const off = offAt >= 24 ? offAt - 24 : offAt;
  // lit between onAt and off (wrapping through midnight)
  let lit;
  if (offAt >= 24) lit = h >= onAt || h < off; else lit = h >= onAt && h < off;
  if (kind === 'home' && !lit && (h > 0 && h < 5) && hash01(seed, 100 + Math.floor(h * 4)) < 0.025) lit = true; // a brief visit
  return lit;
}

// ── Occupancy overlay ──────────────────────────────────────────────────────
let _ov = null, _ovScale = 0, _ovDirty = true, _checkT = 0;
const _ovRect = { x: 0, y: 0, w: 0, h: 0 };
export const occupancyStats = { dark: 0, total: 0, rebuilds: 0, lastMs: 0 };

function eventCellOverride(c) {
  if (!events) return null;
  if (powerCutAt(events.get('blackout'), c.sx, c.sy, hash01(c.seed, 5))) return false;
  const nb = events.get('neighbour');
  if (!nb) return null;
  if (nb !== arrival) {
    arrival = nb;
    const homes = painted.cells.filter(r => !r.billboard && !r.lit && r.sy > 465 && r.sy < 590
      && r.sx > 780 && r.sx < 1035);
    entry = homes[nb.seed % homes.length];
    // A hall light, then a second window on the same floor. The hall goes
    // back to its normal schedule after the occupant has settled in.
    room = entry && homes.find(r => Math.abs(r.sy - entry.sy) < 2.5
      && Math.abs(r.sx - entry.sx) > 4 && Math.abs(r.sx - entry.sx) < 16);
    if (!entry) entry = painted.cells.find(r => !r.billboard && !r.lit && r.sy > 480 && r.sy < 590 && r.sx > 490 && r.sx < 1420);
  }
  if (c === entry && (!room || nb.t < 13)) return true;
  if (c === room && nb.t >= 7) return true;
  return null;
}

let arrival, entry, room;

function rebuildOverlay(cx, scale) {
  const t0 = performance.now();
  const r = _ovRect;
  const W = Math.max(1, Math.ceil(r.w * scale)), H = Math.max(1, Math.ceil(r.h * scale));
  if (!_ov) _ov = document.createElement('canvas');
  if (_ov.width !== W || _ov.height !== H) { _ov.width = W; _ov.height = H; }
  const g = _ov.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.setTransform(scale, 0, 0, scale, -r.x * scale, -r.y * scale);
  const [cr, cg, cb] = CITY_LIFE_TUNING.offColour;
  g.fillStyle = `rgb(${cr},${cg},${cb})`;
  let dark = 0;
  for (const c of painted.cells) {
    if (c.lit || c.billboard) continue;
    dark++;
    g.fillRect(c.sx - 0.3, c.sy - 0.3, c.sw + 0.6, c.sh + 0.6);
  }
  // Event-forced lights (a neighbour switching on) are drawn lit
  for (const c of painted.cells) {
    if (c.forced !== 1 || c.billboard) continue;
    g.fillStyle = 'rgba(255,196,120,0.95)';
    g.fillRect(c.sx, c.sy, c.sw, c.sh);
  }
  occupancyStats.dark = dark;
  occupancyStats.total = painted.cells.length;
  occupancyStats.rebuilds++;
  occupancyStats.lastMs = +(performance.now() - t0).toFixed(2);
  _ovScale = scale;
  _ovDirty = false;
}

// Called right after the city image is drawn
export function drawCityOccupancy(cx, img, dt, night) {
  if (!fx.cityRoutine || !img || !img.naturalWidth) return;
  if (painted.img !== img) { painted.ready = false; detectPaintedWindows(img); _cropKey = ''; _ovDirty = true; }
  if (!painted.ready) return;
  const crop = getCrop();
  if (!crop) return;
  if (mapCells(crop)) {
    _ovDirty = true;
    Object.assign(_ovRect, { x: crop.dx, y: crop.dy, w: crop.dw, h: crop.dh });
  }
  _checkT -= dt;
  if (_checkT <= 0) {
    _checkT = 1;
    const hour = env.hour;
    for (const c of painted.cells) {
      const o = eventCellOverride(c);
      const normal = paintedLit(c.kind, c.seed, hour);
      const lit = o ?? districtLight(c.sx, c.sy, hour, hash01(c.seed, 77)) ?? normal;
      const forced = lit && !normal && !c.billboard ? 1 : 0;
      if (lit !== c.lit || forced !== c.forced) { c.lit = lit; c.forced = forced; _ovDirty = true; }
    }
  }
  const m = cx.getTransform();
  const scale = m.a;
  if (_ovDirty || Math.abs(scale - _ovScale) > 0.01) rebuildOverlay(cx, scale);
  // Dark windows only matter at night; the day sky washes the city anyway
  const a = CITY_LIFE_TUNING.offAlpha * Math.min(1, 0.25 + night);
  if (a < 0.02) return;
  cx.save();
  cx.globalAlpha = a;
  cx.drawImage(_ov, _ovRect.x, _ovRect.y, _ovRect.w, _ovRect.h);
  cx.restore();
}

// Schedule for city-fx's added window lights (one decision per light per check)
export function addedLightOn(light, hour) {
  if (powerCutAt(events?.get('blackout'), light.x, light.y, hash01(light.seed, 5))) return false;
  const kind = /Tower|Cluster|centre/i.test(light.zone || '') ? 'office' : 'home';
  return districtLight(light.x, light.y, hour, hash01(light.seed, 77)) ?? windowLit(kind, light.seed, hour);
}

// ── Trains ─────────────────────────────────────────────────────────────────
export function drawTrains(cx, x, y, w, h, night) {
  if (!fx.trains) return;
  const T = CITY_LIFE_TUNING;
  const vis = 0.35 + 0.65 * night;
  // The viaduct: a thin dark deck the trains run on, mostly hidden by the
  // things on the cabinet; it reads only where the low city shows through
  cx.save();
  // Edges of the near rooftops in the 1071-wide approved skyline crop.
  // Clip the deck, piers, headlight glow and carriages as one layer.
  cx.beginPath();
  for (const [start, end] of railGaps) {
    cx.rect(x + start * w / 1071, y, (end - start) * w / 1071, h);
  }
  cx.clip();
  cx.fillStyle = `rgba(8,8,14,${T.viaductAlpha})`;
  cx.fillRect(x, T.trainY[0] + T.carH + 0.6, w, 1.6);
  cx.fillRect(x, T.trainY[1] + T.carH + 0.6, w, 1.2);
  for (let px = x + 18; px < x + w; px += 96) cx.fillRect(px, T.trainY[1] + T.carH + 1.6, 3, 14); // piers
  for (const tr of env.trains) {
    const ty = T.trainY[tr.track];
    const len = tr.cars * carPitch;
    const headX = x + tr.x * w;
    const tailX = headX - tr.dir * len;
    const x0 = Math.min(headX, tailX);
    // body
    cx.globalAlpha = 1;
    cx.fillStyle = 'rgb(18,19,27)';
    cx.fillRect(x0, ty, len, T.carH);
    // Wet steel takes a faint wash of light from each train.
    cx.globalCompositeOperation = 'lighter';
    cx.fillStyle = `rgba(170,200,255,${(0.10 * vis).toFixed(3)})`;
    cx.fillRect(x0, ty + T.carH, len, 2.4);
    // Keep blinds, darker seats and carriage colour fixed throughout the trip.
    for (let k = 0; k < tr.cars; k++) {
      const cxp = x0 + k * carPitch;
      const seed = tr.id + k;
      cx.fillStyle = hash01(seed, 17) < 0.28 ? '#ffdfac' : '#d2e4ff';
      const level = vis * (0.64 + 0.22 * hash01(seed, 23));
      for (let j = 0; j < 7; j++) {
        const blind = hash01(seed, j);
        cx.globalAlpha = level * (blind < 0.13 ? 0.13 : 0.66 + blind * 0.34);
        cx.fillRect(cxp + 2 + j * 3.1, ty + 0.9, 2, 1.5);
      }
      cx.globalAlpha = 1;
    }
    // headlight and tail light
    const lead = headX;
    cx.fillStyle = `rgba(255,244,220,${(0.9 * vis).toFixed(3)})`;
    cx.fillRect(lead - (tr.dir > 0 ? 1.4 : 0), ty + 0.8, 1.4, 1.4);
    const glow = cx.createRadialGradient(lead, ty + 1.5, 0, lead, ty + 1.5, 16);
    glow.addColorStop(0, `rgba(255,240,210,${(0.18 * vis).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(255,240,210,0)');
    cx.fillStyle = glow;
    cx.fillRect(lead - 16, ty - 14, 32, 30);
    if (env.wetness > 0.01) {
      cx.fillStyle = '#ffe3bd';
      cx.globalAlpha = env.wetness * vis * 0.32;
      cx.fillRect(lead - (tr.dir < 0 ? 10 : 0), ty + T.carH, 10, 0.8);
      cx.globalAlpha = 1;
    }
    cx.fillStyle = `rgba(255,50,40,${(0.7 * vis).toFixed(3)})`;
    cx.fillRect(tailX - (tr.dir > 0 ? 0 : 1.2), ty + 0.9, 1.2, 1.2);
    cx.globalCompositeOperation = 'source-over';
  }
  cx.restore();
}

// ── Street traffic on the avenue (time-based, density from the routine) ─────
export function drawStreetTraffic(cx, x, y, w, h, night) {
  const T = CITY_LIFE_TUNING;
  const vis = 0.4 + 0.6 * night;
  cx.save();
  cx.globalCompositeOperation = 'lighter';
  const wet = env.wetness * vis;
  // Broken strips of reflected light on the road, fading as it dries.
  if (wet > 0.01) {
    for (const b of billboardLight) {
      if (!b.x || b.level < 0.01) continue;
      cx.fillStyle = 'rgb(' + b.r + ',' + b.g + ',' + b.b + ')';
      for (let j = 0; j < 7; j++) {
        const width = 9 + hash01(b.x, j) * 36;
        cx.globalAlpha = wet * b.level * (0.14 - j * 0.014);
        cx.fillRect(b.x - width / 2 + hash01(j, b.y) * 13 - 6, T.roadY + j * 1.3, width, 0.8);
      }
    }
    cx.globalAlpha = 1;
  }
  for (const c of env.cars) {
    const px = x + c.x * w, py = T.roadY + (c.lane ? 1.2 : 3.6);
    // headlights come towards one side, tail lights the other
    const g = cx.createLinearGradient(px, 0, px - c.dir * c.len, 0);
    const col = c.lane ? '255,70,60' : '255,236,200';
    g.addColorStop(0, `rgba(${col},${(0.75 * vis).toFixed(3)})`);
    g.addColorStop(1, `rgba(${col},0)`);
    cx.fillStyle = g;
    const left = Math.min(px, px - c.dir * c.len);
    cx.fillRect(left, py, c.len, 1.4);
    if (wet > 0.01) {
      cx.globalAlpha = 0.38 * wet;
      cx.fillRect(left, py + 2, c.len, 1);
      cx.globalAlpha = 0.19 * wet;
      cx.fillRect(left, py + 3.7, c.len, 0.7);
      cx.globalAlpha = 1;
    }
  }
  cx.restore();
}

// ── Sky events: drawn after the sky, before the city, so towers occlude ─────
export function drawSkyEvents(cx, x, y, w, h, night) {
  if (!events) return;
  // Shooting star: a short streak high in the sky
  const ss = events.get('shootingStar');
  if (ss && fx.rareEvents && !env.reduced) {
    const p = ss.t / ss.dur;
    const r = hash01(ss.seed, 1), s = hash01(ss.seed, 2);
    const sx0 = x + w * (0.35 + r * 0.5), sy0 = y + h * (0.04 + s * 0.12);
    const ang = 0.38 + s * 0.3, L = 130 + r * 80;
    const hx = sx0 - Math.cos(ang) * L * p, hy = sy0 + Math.sin(ang) * L * p;
    const tl = 60 * Math.sin(Math.PI * Math.min(1, p * 1.2));
    const a = Math.sin(Math.PI * p) * 0.8 * night;
    const g = cx.createLinearGradient(hx, hy, hx + Math.cos(ang) * tl, hy - Math.sin(ang) * tl);
    g.addColorStop(0, `rgba(240,245,255,${a.toFixed(3)})`);
    g.addColorStop(1, 'rgba(200,215,255,0)');
    cx.save();
    cx.strokeStyle = g; cx.lineWidth = 1.2; cx.lineCap = 'round';
    cx.beginPath(); cx.moveTo(hx, hy); cx.lineTo(hx + Math.cos(ang) * tl, hy - Math.sin(ang) * tl); cx.stroke();
    cx.restore();
  }
  // Distant storm: silent flicker low behind the skyline, far off to one side
  const fs = events.get('farStorm');
  if (fs && fx.rareEvents && !env.reduced) {
    const env01 = eventEnvelope(fs, 40, 60);
    const ph = (fs.t * 0.9 + hash01(fs.seed, 3) * 10);
    const flick = Math.pow(Math.max(0, Math.sin(ph) * Math.sin(ph * 2.7) * Math.sin(ph * 0.31)), 6);
    if (flick > 0.01) {
      const side = hash01(fs.seed, 4) < 0.5 ? 0.18 : 0.82;
      const g = cx.createRadialGradient(x + w * side, y + h * 0.55, 0, x + w * side, y + h * 0.55, w * 0.35);
      g.addColorStop(0, `rgba(190,180,230,${(0.35 * flick * env01).toFixed(3)})`);
      g.addColorStop(1, 'rgba(160,150,210,0)');
      cx.save(); cx.globalCompositeOperation = 'screen'; cx.fillStyle = g; cx.fillRect(x, y, w, h); cx.restore();
    }
  }
  // Lightning backlights the sky behind the towers (the city stays in silhouette)
  const st = env.storm;
  if (st.sky > 0.01) {
    const a = (env.reduced ? 0.25 : 1) * st.sky * (0.25 + 0.6 * st.near);
    const g = cx.createRadialGradient(x + w * st.x, y + h * 0.25, 0, x + w * st.x, y + h * 0.3, w * (0.45 + 0.4 * st.near));
    g.addColorStop(0, `rgba(225,230,255,${Math.min(0.9, a).toFixed(3)})`);
    g.addColorStop(0.5, `rgba(180,190,240,${(a * 0.45).toFixed(3)})`);
    g.addColorStop(1, 'rgba(150,160,220,0)');
    cx.save(); cx.globalCompositeOperation = 'screen'; cx.fillStyle = g; cx.fillRect(x, y, w, h); cx.restore();
  }
}

// ── City events drawn over the skyline ─────────────────────────────────────
let _amber = null;
function amberSprite() {
  if (_amber) return _amber;
  _amber = document.createElement('canvas'); _amber.width = _amber.height = 32;
  const g = _amber.getContext('2d');
  const rg = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  rg.addColorStop(0, 'rgba(255,240,200,1)');
  rg.addColorStop(0.15, 'rgba(255,170,40,0.9)');
  rg.addColorStop(0.45, 'rgba(255,140,30,0.22)');
  rg.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 32, 32);
  return _amber;
}
let _puff = null;
function puffSprite() {
  if (_puff) return _puff;
  _puff = document.createElement('canvas'); _puff.width = _puff.height = 64;
  const g = _puff.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(200,200,215,0.5)');
  rg.addColorStop(0.55, 'rgba(180,180,200,0.18)');
  rg.addColorStop(1, 'rgba(170,170,190,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  return _puff;
}
const plume = Array.from({ length: 9 }, (_, i) => ({ life: i / 9, drift: 0 }));

export function drawCityEvents(cx, dt, night, windX) {
  const T = CITY_LIFE_TUNING;
  // Rooftop plant-room vapour: always there, thicker when industry is busy,
  // bending with the wind
  if (fx.ventSteam) {
    const vp = T.ventPos, img = puffSprite();
    const burst = fx.rareEvents ? eventEnvelope(events.get('ventBurst'), 1.5, 6) : 0;
    const base = 0.18 + 0.25 * env.routine.industry + (fx.cityRoutine ? 0.24 * shiftStrength(env.hour) : 0);
    const wind = (windX || 0) * 900 + 7;
    cx.save();
    for (const p of plume) {
      p.life += dt / (7 - burst * 3);
      if (p.life >= 1) { p.life -= 1; p.drift = env.rng.range(-1, 1); }
      const L = p.life;
      const size = (6 + L * 30) * (1 + burst * 0.8);
      cx.globalAlpha = (base + burst * 0.5) * Math.sin(Math.PI * L) * (0.5 + 0.5 * night);
      cx.drawImage(img, vp.x + wind * L + p.drift * 4 * L - size / 2, vp.y - L * (34 + burst * 30) - size / 2, size, size * 0.8);
    }
    cx.restore();
  }
  if (!fx.rareEvents || !events) return;
  // Rooftop maintenance light: an amber rotating beacon for a few minutes
  const mt = events.get('maintenance');
  if (mt) {
    const spot = T.beaconSpots[mt.seed % T.beaconSpots.length];
    const env01 = eventEnvelope(mt, 1, 1);
    const rot = env.reduced ? 0.3 : Math.pow(Math.max(0, Math.sin(mt.t * Math.PI * 1.4)), 10);
    const a = env01 * (0.25 + 0.75 * rot) * (0.5 + 0.5 * night);
    if (a > 0.01) {
      cx.save(); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = a;
      const r = 5 + 5 * rot;
      cx.drawImage(amberSprite(), spot.x - r, spot.y - r, r * 2, r * 2);
      cx.restore();
    }
  }
}

// Debug: draw painted-window cells and the routes
export function drawCityLifeDebug(cx, show) {
  if (!show) return;
  cx.save();
  for (const c of painted.cells) {
    cx.fillStyle = c.billboard ? 'rgba(255,0,255,0.6)' : c.lit ? (c.kind === 'office' ? 'rgba(80,200,255,0.7)' : 'rgba(120,255,120,0.7)') : 'rgba(255,60,60,0.8)';
    cx.fillRect(c.sx, c.sy, Math.max(1, c.sw), Math.max(1, c.sh));
  }
  const T = CITY_LIFE_TUNING;
  cx.strokeStyle = 'rgba(255,220,80,0.8)'; cx.setLineDash([4, 4]);
  for (const ty of T.trainY) { cx.beginPath(); cx.moveTo(427, ty + 1.5); cx.lineTo(1498, ty + 1.5); cx.stroke(); }
  cx.beginPath(); cx.moveTo(427, T.roadY + 2); cx.lineTo(1498, T.roadY + 2); cx.stroke();
  cx.setLineDash([]);
  for (const z of BLACKOUT_ZONES) { cx.strokeStyle = 'rgba(255,120,0,0.6)'; cx.strokeRect(z.x, z.y, z.w, z.h); }
  cx.restore();
}
