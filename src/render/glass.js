import { paneTravel } from '../scene/weather-motion.js';
import { billboardLight } from './city-fx.js';
// v3.2 immersion pass: the window glass.
//
// Replaces three older layers (straight 'streak' lines, 42 drops sliding at a
// constant speed, and 26 running drops that each copied the whole canvas onto
// itself every frame for their refraction) with one system:
//
// - Beads land and stay, slowly building up; a bead landing on another merges
//   into a bigger one; big beads let go and run, stopping and starting, picking
//   up beads in their path and leaving a trail of small ones behind.
// - After the rain stops the beads stay and evaporate over minutes (they follow
//   env.wetness), so the glass dries gradually.
// - Refraction: three times a second one small copy of the view behind the
//   glass is taken; each bead shows a flipped, magnified piece of it. The
//   still beads are drawn into a cached layer at the same rate, so a frame
//   costs one drawImage plus the few running drops.
// - Condensation gathers at the edges and corners (a cached sprite), more in
//   snow and cold months, keeping the centre clear.
// - The room in the glass: the lamp, the TV's light and the warm room, faint,
//   stronger when it's dark outside and the room is lit.
// - Everything on the glass belongs to one of the two sliding panels, so it
//   slides away with the panel when the window opens.

export const GLASS_TUNING = {
  maxBeads: 240,
  spawnRain: 11, spawnStorm: 22,  // beads per second on a dry pane
  runAt: 5,                     // bead radius (logical px) at which drops start to run
  maxRunners: 9,
  layerHz: 3,                     // cached bead layer and refraction refresh
  refractScale: 0.34,             // size of the refraction snapshot vs the window
  condensation: 0.55,             // overall strength
  reflection: 1.0,
};

let state, env, fx, timeProfile, layout;
export function initGlass(deps) { ({ state, env, fx, timeProfile, layout } = deps); }

const beads = [];   // { x, y (logical, window-relative), r, dry (0..1 evaporate threshold) }
const runners = []; // { x, y, r, v, hold, wob }
const rnd = (a, b) => a + Math.random() * (b - a);

let _snap = null, _layer = null, _layerScale = 0, _tick = 0, _dirty = true;
export const glassStats = { beads: 0, runners: 0, layerMs: 0 };

function addBead(x, y, r, w = 1071) {
  // merge with an overlapping bead
  for (let i = 0; i < beads.length; i++) {
    const b = beads[i];
    const dx = b.x - x, dy = b.y - y;
    if ((b.x < w / 2) !== (x < w / 2)) continue;
    if (dx * dx + dy * dy < (b.r + r) * (b.r + r) * 0.8) {
      b.r = Math.sqrt(b.r * b.r + r * r);
      b.x = (b.x + x) / 2; b.y = (b.y + y) / 2;
      _dirty = true;
      return;
    }
  }
  if (beads.length >= GLASS_TUNING.maxBeads) beads.splice(Math.floor(Math.random() * beads.length), 1);
  beads.push({ x, y, r, dry: Math.random() });
  _dirty = true;
}

function update(dt, w, h) {
  const T = GLASS_TUNING;
  const raining = env.raining;
  const storm = env.storm.on;
  const slide = paneTravel(state.winAnim || 0, w);
  const exposed = w / 2 - slide;
  const wind = env.windX || 0;
  if (raining && fx.glassDrops) {
    let n = (storm ? T.spawnStorm : T.spawnRain) * (2 * exposed / w) * dt * (1 - beads.length / (T.maxBeads * 1.1));
    while (n > 0) {
      if (Math.random() < n) {
        const big = Math.random() < 0.08;
        const distance = rnd(4, exposed - 4);
        addBead(w / 2 + (Math.random() < 0.5 ? -distance : distance), rnd(2, h - 4), big ? rnd(3, 4.4) : rnd(1.2, 2.6), w);
      }
      n -= 1;
    }
  }
  // Drying: beads vanish as the glass dries (wetness falls after rain)
  if (!raining) {
    const wet = env.wetness;
    for (let i = beads.length - 1; i >= 0; i--) if (beads[i].dry > wet * 1.05) { beads.splice(i, 1); _dirty = true; }
  }
  if (!fx.glassDrops && (beads.length || runners.length)) { beads.length = 0; runners.length = 0; _dirty = true; }
  // Big beads let go
  if (runners.length < T.maxRunners) {
    for (let i = beads.length - 1; i >= 0; i--) {
      const b = beads[i];
      if (b.r > T.runAt && Math.random() < dt * 0.5) {
        beads.splice(i, 1); _dirty = true;
        runners.push({ x: b.x, y: b.y, r: b.r, v: 0, hold: 0, wob: Math.random() * 6, left: b.x < w / 2, lastTrail: b.y });
        if (runners.length >= T.maxRunners) break;
      }
    }
  }
  for (let i = runners.length - 1; i >= 0; i--) {
    const d = runners[i];
    if (d.hold > 0) { d.hold -= dt; continue; }
    const vmax = 12 + d.r * 12;
    d.v = Math.min(vmax, d.v + dt * 90);
    d.y += d.v * dt;
    d.x += (Math.sin(d.y * 0.11 + d.wob) * 0.35 + wind * 6) * d.v * dt * 0.08;
    d.x = d.left ? Math.min(w / 2 - 1, d.x) : Math.max(w / 2 + 1, d.x);
    if (Math.random() < dt * 0.5) { d.hold = rnd(0.15, 1.1); d.v = 0; }
    // leave a trail and lose a little water
    if (d.y - d.lastTrail > rnd(4, 9)) {
      d.lastTrail = d.y;
      beads.push({ x: d.x + rnd(-0.6, 0.6), y: d.y - d.r * 1.2, r: rnd(0.9, 1.6), dry: Math.random() * 0.6 });
      d.r = Math.max(2.8, d.r - 0.08);
      _dirty = true;
    }
    // pick up beads in the way
    for (let k = beads.length - 1; k >= 0; k--) {
      const b = beads[k];
      if ((b.x < w / 2) === d.left && b.y > d.y && b.y - d.y < d.r * 2 && Math.abs(b.x - d.x) < d.r + b.r) {
        d.r = Math.min(6.5, Math.sqrt(d.r * d.r + b.r * b.r));
        beads.splice(k, 1); _dirty = true;
      }
    }
    if (d.y - d.r > h) runners.splice(i, 1);
  }
  if (beads.length > T.maxBeads) beads.splice(0, beads.length - T.maxBeads);
  glassStats.beads = beads.length; glassStats.runners = runners.length;
}

// One bead with its refraction: the view behind, flipped and squeezed in
function drawBead(g, snap, sk, bx, by, r, alpha, off, originX, originY) {
  // Water travels with the pane. The city sampled through it stays put.
  const sampleX = bx + off;
  if (r > 1.5 && snap) {
    const sr = r * 3.4;
    g.save();
    g.globalAlpha = 0.9 * alpha;
    g.beginPath(); g.ellipse(bx, by, r, r * 1.12, 0, 0, Math.PI * 2); g.clip();
    g.translate(bx, by); g.scale(1, -1);
    g.drawImage(snap, (sampleX - sr) * sk, (by - sr) * sk, sr * 2 * sk, sr * 2 * sk, -r, -r * 1.12, r * 2, r * 2.24);
    g.restore();
  }
  // a darker lower rim (the bead's edge bends light away) and a bright
  // glint where the room catches its upper side
  g.globalAlpha = alpha;
  g.strokeStyle = 'rgba(4,6,14,0.45)';
  g.lineWidth = Math.min(1, r * 0.4);
  g.beginPath(); g.ellipse(bx, by, r, r * 1.12, 0, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  g.strokeStyle = 'rgba(200,215,255,0.22)';
  g.lineWidth = Math.min(0.7, r * 0.3);
  g.beginPath(); g.ellipse(bx, by, r, r * 1.12, 0, 1.1 * Math.PI, 1.9 * Math.PI); g.stroke();
  g.fillStyle = 'rgba(240,244,255,0.75)';
  // A local glint, sampled from the screen lights without reading canvas pixels.
  if (r > 1.8) {
    for (const light of billboardLight) {
      const dx = sampleX + originX - light.x, dy = by + originY - light.y;
      const a = light.level * (1 - dx * dx / 6400 - dy * dy / 3600);
      if (a > 0.04) {
        g.fillStyle = 'rgb(' + light.r + ',' + light.g + ',' + light.b + ')';
        g.globalAlpha = alpha * Math.min(1, 0.55 + a);
        break;
      }
    }
  }
  const gs = Math.max(0.6, r * 0.42);
  g.fillRect(bx - r * 0.45, by - r * 0.62, gs, gs);
  g.globalAlpha = 1;
}

function rebuildLayer(scale, w, h, slide, x, y) {
  const t0 = performance.now();
  const W = Math.max(1, Math.ceil(w * scale)), H = Math.max(1, Math.ceil(h * scale));
  if (!_layer) _layer = document.createElement('canvas');
  if (_layer.width !== W || _layer.height !== H) { _layer.width = W; _layer.height = H; }
  const g = _layer.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  const sk = _snap ? _snap.width / w : 0;
  for (const b of beads) {
    const off = b.x < w / 2 ? -slide : slide;
    drawBead(g, _snap, sk, b.x, b.y, b.r, 1, off, x, y);
  }
  _layerScale = scale;
  _dirty = false;
  glassStats.layerMs = +(performance.now() - t0).toFixed(2);
}

// Condensation sprite: fog at the edges and corners, the centre left clear
let _cond = null;
function condSprite() {
  if (_cond) return _cond;
  const W = 256, H = 114;
  _cond = document.createElement('canvas'); _cond.width = W; _cond.height = H;
  const g = _cond.getContext('2d');
  const edge = (x0, y0, x1, y1, a) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, `rgba(205,215,235,${a})`); gr.addColorStop(1, 'rgba(205,215,235,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  };
  edge(0, H, 0, H * 0.55, 0.85);   // pools at the bottom
  edge(0, 0, W * 0.14, 0, 0.45);   // sides
  edge(W, 0, W * 0.86, 0, 0.45);
  edge(0, 0, 0, H * 0.12, 0.25);   // a little along the top
  // mottling so it isn't a clean gradient
  for (let i = 0; i < 140; i++) {
    const bx = Math.random() * W;
    const by = H * (0.5 + 0.5 * Math.pow(Math.random(), 0.6));
    const edgeK = Math.max(by / H - 0.5, Math.abs(bx / W - 0.5) - 0.32) * 2;
    if (edgeK < 0) continue;
    const r = 2 + Math.random() * 7;
    const rg = g.createRadialGradient(bx, by, 0, bx, by, r);
    rg.addColorStop(0, `rgba(220,228,245,${0.25 * edgeK})`); rg.addColorStop(1, 'rgba(220,228,245,0)');
    g.fillStyle = rg; g.fillRect(bx - r, by - r, r * 2, r * 2);
  }
  return _cond;
}
let _condLevel = 0;
function condTarget() {
  const m = new Date().getMonth();
  const cold = m === 11 || m <= 1 ? 1 : m <= 3 || m >= 9 ? 0.75 : 0.45;
  const tp = timeProfile();
  const weather = env.snowing ? 1 : env.raining ? 0.7 : env.wetness * 0.5 + 0.15;
  return weather * cold * (0.6 + 0.4 * tp.night);
}

// Called from drawWindowView once the outside (city, weather) is drawn
export function drawGlass(cx, x, y, w, h, dt) {
  update(dt, w, h);
  const open = state.winAnim || 0;
  const ease = open * open * (3 - 2 * open);
  const slide = paneTravel(open, w);
  const m = cx.getTransform();
  const scale = m.a;

  // Refraction snapshot + still-bead layer, a few times a second
  _tick -= dt;
  const needLayer = beads.length || runners.length || _dirty;
  if (needLayer && (_tick <= 0 || Math.abs(scale - _layerScale) > 0.01)) {
    _tick = 1 / GLASS_TUNING.layerHz;
    const src = cx.canvas;
    const sx = x * m.a + m.e, sy = y * m.d + m.f, sw = w * m.a, sh = h * m.d;
    if (sx >= 0 && sy >= 0 && sx + sw <= src.width + 1 && sy + sh <= src.height + 1) {
      const k = GLASS_TUNING.refractScale;
      if (!_snap) _snap = document.createElement('canvas');
      const W = Math.ceil(w * k), H = Math.ceil(h * k);
      if (_snap.width !== W || _snap.height !== H) { _snap.width = W; _snap.height = H; }
      const g = _snap.getContext('2d');
      g.globalCompositeOperation = 'copy';
      g.drawImage(src, sx, sy, Math.min(sw, src.width - sx), Math.min(sh, src.height - sy), 0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
    rebuildLayer(scale, w, h, slide, x, y);
  }

  // Ventilation clears the glass faster than moisture builds back up.
  const target = fx.condensation ? condTarget() * (1 - 0.85 * ease) : 0;
  const seconds = fx.condensation ? 40 - 32 * ease : 0.35;
  _condLevel += (target - _condLevel) * (1 - Math.exp(-dt / seconds));
  const tp = timeProfile();
  const dark = Math.max(0, 1 - tp.day - tp.sunset * 0.5);

  // Each half belongs to its sliding panel
  for (let side = 0; side < 2; side++) {
    const off = side === 0 ? -slide : slide;
    const px0 = side === 0 ? x : x + w / 2;
    const vis0 = Math.max(x, px0 + off), vis1 = Math.min(x + w, px0 + w / 2 + off);
    if (vis1 - vis0 < 1) continue;
    cx.save();
    cx.beginPath(); cx.rect(vis0, y, vis1 - vis0, h); cx.clip();
    cx.translate(off, 0);
    const fade = 1 - ease * 0.25; // the moving pane catches less light

    // Condensation at the edges (whole-window sprite, so each half shows its part)
    if (_condLevel > 0.01) {
      cx.globalAlpha = _condLevel * GLASS_TUNING.condensation * fade;
      cx.drawImage(condSprite(), x, y, w, h);
      cx.globalAlpha = 1;
    }
    // The room reflected in the glass
    if (fx.glassReflect) drawReflections(cx, x, y, w, h, dark * fade, side);
    // Beads and running drops
    if (_layer && beads.length) {
      cx.globalAlpha = fade;
      cx.drawImage(_layer, x, y, w, h);
      cx.globalAlpha = 1;
    }
    const sk = _snap ? _snap.width / w : 0;
    cx.translate(x, y);
    for (const d of runners) {
      const onSide = d.x < w / 2 ? 0 : 1;
      if (onSide !== side) continue;
      drawBead(cx, _snap, sk, d.x, d.y, d.r, fade, off, x, y);
    }
    cx.restore();
  }
}

// Faint reflections: lamp (left), TV light (right), the warm room low down.
// Never a mirrored copy of the room, just its light.
function drawReflections(cx, x, y, w, h, dark, side) {
  const R = GLASS_TUNING.reflection;
  const lamp = (state.lampGlow ?? (state.lampOn ? 1 : 0));
  cx.save();
  cx.globalCompositeOperation = 'screen';
  if (side === 0 && lamp > 0.01) {
    const a = 0.16 * lamp * dark * R;
    const lx = x + w * 0.075, ly = y + h * 0.78;
    const g = cx.createRadialGradient(lx, ly, 0, lx, ly, 120);
    g.addColorStop(0, `rgba(255,196,120,${a.toFixed(3)})`);
    g.addColorStop(0.35, `rgba(255,170,95,${(a * 0.35).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,160,90,0)');
    cx.fillStyle = g; cx.fillRect(lx - 120, ly - 120, 240, 240);
    // the shade's bright rim, softened by the glass
    cx.fillStyle = `rgba(255,220,170,${(a * 0.8).toFixed(3)})`;
    cx.beginPath(); cx.ellipse(lx + 8, ly - 26, 9, 2.4, -0.25, 0, Math.PI * 2); cx.fill();
    // warm room low on the glass
    const rg = cx.createLinearGradient(0, y + h, 0, y + h * 0.55);
    rg.addColorStop(0, `rgba(255,170,110,${(0.05 * lamp * dark * R).toFixed(3)})`);
    rg.addColorStop(1, 'rgba(255,170,110,0)');
    cx.fillStyle = rg; cx.fillRect(x, y + h * 0.55, w / 2, h * 0.45);
  }
  const L = state.tvLight;
  if (side === 1 && L) {
    const a = Math.min(0.2, L.a * 0.9) * dark * R;
    const tx = x + w * 0.9, ty = y + h * 0.74;
    const g = cx.createRadialGradient(tx, ty, 0, tx, ty, 110);
    g.addColorStop(0, `rgba(${L.r},${L.g},${L.b},${a.toFixed(3)})`);
    g.addColorStop(1, `rgba(${L.r},${L.g},${L.b},0)`);
    cx.fillStyle = g; cx.fillRect(tx - 110, ty - 110, 220, 220);
  }
  cx.restore();
}

// Debug: drop all water / soak the glass at once
export function glassDebug(action) {
  if (action === 'clear') { beads.length = 0; runners.length = 0; _dirty = true; }
  if (action === 'soak') { for (let i = 0; i < 160; i++) addBead(rnd(4, 1067), rnd(2, 469), rnd(1.2, 3.6)); }
}
