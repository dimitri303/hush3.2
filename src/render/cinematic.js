// Cinematic polish passes drawn into the main frame (CRT, glass, floor, micro life, grade).
// Split out of app.js in v3.1. Shared values arrive through init() once,
// and per-frame values (the current canvas context, debug flags) through bindFrame().

import { masterScale } from './mastering.js';
import { clamp, rr } from '../core/math.js';
import { RH, RW } from '../core/constants.js';
import { fxSettings } from './scene-fx.js';
import { SHOW_RACK_KNOBS } from './props.js';

let gfx, layout, state, timeProfile;
export function init(deps) {
  ({ gfx, layout, state, timeProfile } = deps);
}
let DEBUG_LAYOUT, cx;
export function bindFrame(f) {
  ({ DEBUG_LAYOUT, cx } = f);
}

// Steam puff pool — fixed, allocated once, never recreated per frame.
const _steamPuffs = Array.from({ length: 10 }, (_, i) => ({
  px:    ((i * 37) % 11 - 5) * 5,
  phase: (i * Math.PI * 2) / 10,
  r:     10 + (i % 3) * 7,
  drift: (i % 2 === 0 ? 1 : -1) * (3 + (i % 3) * 2),
}));

// Floor reflection gradient, drawn once at quarter size (it is very soft),
// with its top 12% faded in so it has no hard upper edge.
let _floorSheen = null;
function floorSheenSprite() {
  if (_floorSheen) return _floorSheen;
  const S = 0.25, w = Math.round(RW * S), h = Math.round(RH * 0.60 * S);
  _floorSheen = document.createElement('canvas');
  _floorSheen.width = w; _floorSheen.height = h;
  const g = _floorSheen.getContext('2d');
  g.scale(S, S);
  g.translate(0, -RH * 0.40);
  const floor = g.createRadialGradient(RW * 0.52, RH * 0.65, 0, RW * 0.52, RH * 0.72, RW * 0.62);
  floor.addColorStop(0, 'rgba(190,70,255,0.075)');
  floor.addColorStop(0.45, 'rgba(90,170,255,0.032)');
  floor.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = floor;
  g.fillRect(0, RH * 0.40, RW, RH * 0.60);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createLinearGradient(0, 0, 0, h * 0.12);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = fade;
  g.fillRect(0, 0, w, h);
  return _floorSheen;
}

// Table sheen: the diagonal pink-to-cyan gradient over the table top, with
// edges faded so no straight line shows. Rebuilt only if the table rect changes.
let _tableSheen = null;
function tableSheenSprite(r) {
  const x = r.x + r.w * 0.08, y = r.y + r.h * 0.47, w = r.w * 0.84, h = r.h * 0.16;
  if (_tableSheen && _tableSheen.x === x && _tableSheen.y === y && _tableSheen.w === w && _tableSheen.h === h) return _tableSheen;
  const S = 0.5, cw = Math.max(1, Math.round(w * S)), ch = Math.max(1, Math.round(h * S));
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const g = canvas.getContext('2d');
  g.scale(S, S);
  g.translate(-x, -y);
  const grad = g.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h * 0.32);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.40, 'rgba(255,170,255,0.055)');
  grad.addColorStop(0.68, 'rgba(130,225,255,0.052)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-in';
  const fx = g.createLinearGradient(0, 0, cw, 0);
  fx.addColorStop(0, 'rgba(0,0,0,0)'); fx.addColorStop(0.1, 'rgba(0,0,0,1)');
  fx.addColorStop(0.9, 'rgba(0,0,0,1)'); fx.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fx; g.fillRect(0, 0, cw, ch);
  const fy = g.createLinearGradient(0, 0, 0, ch);
  fy.addColorStop(0, 'rgba(0,0,0,0)'); fy.addColorStop(0.3, 'rgba(0,0,0,1)');
  fy.addColorStop(0.7, 'rgba(0,0,0,1)'); fy.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fy; g.fillRect(0, 0, cw, ch);
  _tableSheen = { canvas, x, y, w, h };
  return _tableSheen;
}

// v3.1: a pre-softened dust dot (replaces a per-frame blur filter)
let _dustDot = null;
function dustDotSprite() {
  if (_dustDot) return _dustDot;
  _dustDot = document.createElement('canvas');
  _dustDot.width = _dustDot.height = 16;
  const g = _dustDot.getContext('2d');
  const rg = g.createRadialGradient(8, 8, 0, 8, 8, 8);
  rg.addColorStop(0, 'rgba(255,212,148,0.046)');
  rg.addColorStop(0.5, 'rgba(255,212,148,0.03)');
  rg.addColorStop(1, 'rgba(255,212,148,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 16, 16);
  return _dustDot;
}

// Lamp dust mote pool — fixed, allocated once. Positions are in beam-space fractions.
const _dustMotes = Array.from({ length: 22 }, (_, i) => ({
  dist:   (i * 0.618033) % 1.0,                     // golden-ratio spread along beam depth
  lat:    (((i * 7 + 2) % 13) / 13) - 0.5,          // lateral fraction -0.5..+0.5
  phase:  (i * Math.PI * 2) / 22,
  speed:  0.005 + (i % 7) * 0.0014,                 // very slow, incommensurable speeds
  wobble: 0.10 + (i % 5) * 0.06,                    // lateral sway amplitude (fraction of cone HW)
  r:      1.2 + (i % 4) * 0.35,                     // dot radius 1.2–2.3 px
}));

// Gradient cache — fully-static gradients (fixed coords + fixed colour stops).
// Created lazily on first draw call (cx === rcx at that point) and reused every frame.
let _gradVignette     = null; // drawHifiRack — display panel tint
// drawTvCrtIntegrationPass
let _gradTvSpillGlow  = null;
// drawWindowGlassRichnessPass
let _gradWinRichLamp  = null;
let _gradWinRichTv    = null;
let _gradWinRichTop   = null;
let _gradWinRichBtm   = null;
// drawFloorAndObjectPolishPass



// ── A2.3 CINEMATIC VISUAL PASS ────────────────────────
// Visual-only finish layers. These do not affect layout, hitboxes,
// focus behaviour, UI state, media, weather logic, or asset loading.
export function drawTvCrtIntegrationPass() {
  if (!layout.screen) return;

  // Soft spill from the TV onto its casing and stand.
  if (state.tvOn && !fxSettings.cinematicDetail) {
    const go = layout.tvGlowOrigin;
    const gs = layout.tvGlowSpill;
    const spillR = Math.hypot(gs.x - go.x, gs.y - go.y) * 1.6;
    cx.save();
    cx.globalCompositeOperation = 'screen';
    if (!_gradTvSpillGlow) {
      _gradTvSpillGlow = cx.createRadialGradient(go.x, go.y, 4, gs.x, gs.y, spillR);
      _gradTvSpillGlow.addColorStop(0,    'rgba(120,190,255,0.13)');
      _gradTvSpillGlow.addColorStop(0.45, 'rgba(120,90,255,0.055)');
      _gradTvSpillGlow.addColorStop(1,    'rgba(0,0,0,0)');
    }
    cx.fillStyle = _gradTvSpillGlow;
    // Cover the gradient's whole outer circle (centred on the spill point):
    // a smaller box left a hard vertical edge on the floor left of the TV.
    cx.fillRect(gs.x - spillR, gs.y - spillR, spillR * 2, spillR * 2);
    cx.restore();

    if (DEBUG_LAYOUT) {
      cx.save();
      cx.strokeStyle = 'rgba(120,200,255,.9)'; cx.lineWidth = 1.5;
      cx.beginPath(); cx.arc(go.x, go.y, 5, 0, Math.PI * 2); cx.stroke();
      cx.beginPath(); cx.arc(gs.x, gs.y, 5, 0, Math.PI * 2); cx.stroke();
      cx.beginPath(); cx.moveTo(go.x, go.y); cx.lineTo(gs.x, gs.y); cx.stroke();
      cx.restore();
    }
  }
}

export function drawWindowGlassRichnessPass() {
  const r = layout.win;
  if (!r) return;

  const t = state.t || 0;
  const tp = typeof timeProfile === 'function'
    ? timeProfile()
    : { day: 0, sunset: 0, night: 1 };

  cx.save();
  cx.beginPath();
  cx.rect(r.x, r.y, r.w, r.h);
  cx.clip();

  // Very faint vertical distortion/reflection bands.
  cx.globalCompositeOperation = 'screen';

  // Interior reflection hints: lamp on left, TV on right.
  if (state.lampOn || (fxSettings.cinematicDetail && state.lampGlow > .01)) {
    if (!_gradWinRichLamp) {
      _gradWinRichLamp = cx.createRadialGradient(
        r.x + r.w * 0.13, r.y + r.h * 0.68, 0,
        r.x + r.w * 0.13, r.y + r.h * 0.68, r.w * 0.24
      );
      _gradWinRichLamp.addColorStop(0, 'rgba(255,190,105,0.075)');
      _gradWinRichLamp.addColorStop(1, 'rgba(0,0,0,0)');
    }
    cx.fillStyle = _gradWinRichLamp;
    cx.globalAlpha = fxSettings.cinematicDetail ? (state.lampGlow ?? Number(state.lampOn)) * (1-state.winAnim) : 1;
    cx.fillRect(r.x, r.y, r.w, r.h);
    cx.globalAlpha=1;
  }

  if (state.tvOn) {
    if (!_gradWinRichTv) {
      _gradWinRichTv = cx.createRadialGradient(
        r.x + r.w * 0.83, r.y + r.h * 0.60, 0,
        r.x + r.w * 0.83, r.y + r.h * 0.60, r.w * 0.20
      );
      _gradWinRichTv.addColorStop(0, 'rgba(120,200,255,0.055)');
      _gradWinRichTv.addColorStop(1, 'rgba(0,0,0,0)');
    }
    cx.fillStyle = _gradWinRichTv;
    cx.globalAlpha = fxSettings.cinematicDetail ? (1-state.winAnim)*.55 : 1;
    cx.fillRect(r.x, r.y, r.w, r.h);
    cx.globalAlpha=1;
  }

  // Soft top/bottom glass thickness.
  cx.globalCompositeOperation = 'source-over';
  if (!_gradWinRichTop) {
    _gradWinRichTop = cx.createLinearGradient(0, r.y, 0, r.y + r.h * 0.16);
    _gradWinRichTop.addColorStop(0, 'rgba(255,255,255,0.09)');
    _gradWinRichTop.addColorStop(1, 'rgba(255,255,255,0)');
  }
  cx.fillStyle = _gradWinRichTop;
  cx.fillRect(r.x, r.y, r.w, r.h * 0.16);

  if (!_gradWinRichBtm) {
    _gradWinRichBtm = cx.createLinearGradient(0, r.y + r.h * 0.78, 0, r.y + r.h);
    _gradWinRichBtm.addColorStop(0, 'rgba(0,0,0,0)');
    _gradWinRichBtm.addColorStop(1, 'rgba(0,0,0,0.14)');
  }
  cx.fillStyle = _gradWinRichBtm;
  cx.fillRect(r.x, r.y + r.h * 0.78, r.w, r.h * 0.22);

  cx.restore();
}

export function drawFloorAndObjectPolishPass() {
  const t = state.t || 0;
  const tp = typeof timeProfile === 'function'
    ? timeProfile()
    : { day: 0, sunset: 0, night: 1 };
  const nightish = clamp(tp.night + tp.sunset * 0.65, 0, 1);

  cx.save();

  // Broad purple city/ceiling reflection across the polished floor.
  cx.globalCompositeOperation = 'screen';
  // A cached sprite whose top edge fades in (the gradient used to be cut at
  // RH * 0.40, a hard line across the whole frame). Every stop scales with
  // nightish, so it is drawn at globalAlpha = nightish.
  if (nightish > 0.001) {
    cx.globalAlpha = nightish * masterScale(gfx.mastering, 'floorSheen');
    cx.drawImage(floorSheenSprite(), 0, RH * 0.40, RW, RH * 0.60);
    cx.globalAlpha = 1;
  }

  // Table top premium sheen. v3.4: it was clipped to a hard-edged box that
  // sat mostly on the floor behind the table (a visible light band); it is
  // now a cached sprite with feathered edges, on the table top itself.
  if (layout.table) {
    const r = layout.table;
    const sh = tableSheenSprite(r);
    cx.save();
    cx.globalAlpha = masterScale(gfx.mastering, 'tableSheen');
    cx.drawImage(sh.canvas, sh.x, sh.y, sh.w, sh.h);
    cx.globalAlpha = 1;

    // A tiny animated sparkle line, almost invisible.
    if (!gfx.mastering) {
      const sx = r.x + ((t * 10) % r.w);
      const sparkle = cx.createLinearGradient(sx - 24, 0, sx + 24, 0);
      sparkle.addColorStop(0, 'rgba(255,255,255,0)');
      sparkle.addColorStop(0.5, 'rgba(210,240,255,0.075)');
      sparkle.addColorStop(1, 'rgba(255,255,255,0)');
      cx.fillStyle = sparkle;
      cx.fillRect(sx - 24, sh.y + sh.h * 0.45, 48, 2);
    }

    cx.restore();
  }

  // HiFi rack warm glow — amber from display/amp face spilling down
  if (layout.hifiGlowOrigin && layout.hifiGlowSpill) {
    const go = layout.hifiGlowOrigin;
    const gs = layout.hifiGlowSpill;
    const spillR = Math.hypot(gs.x - go.x, gs.y - go.y) * 1.8;
    cx.save();
    cx.globalCompositeOperation = 'screen';
    const hifiGlow = cx.createRadialGradient(go.x, go.y, 2, gs.x, gs.y, spillR);
    hifiGlow.addColorStop(0,    `rgba(255,190,100,${0.10 * nightish})`);
    hifiGlow.addColorStop(0.5,  `rgba(220,140, 60,${0.05 * nightish})`);
    hifiGlow.addColorStop(1,     'rgba(0,0,0,0)');
    cx.fillStyle = hifiGlow;
    cx.fillRect(gs.x - spillR, gs.y - spillR, spillR * 2, spillR * 2); // whole circle, no clipped edges
    cx.restore();

    if (DEBUG_LAYOUT) {
      cx.save();
      cx.strokeStyle = 'rgba(255,190,100,.9)'; cx.lineWidth = 1.5;
      cx.beginPath(); cx.arc(go.x, go.y, 5, 0, Math.PI * 2); cx.stroke();
      cx.beginPath(); cx.arc(gs.x, gs.y, 5, 0, Math.PI * 2); cx.stroke();
      cx.beginPath(); cx.moveTo(go.x, go.y); cx.lineTo(gs.x, gs.y); cx.stroke();
      cx.restore();
    }
  }

  cx.restore();
}

function drawMugSteam() {
  if (!layout.mug) return;
  if (gfx.qualityMode === '720p') return;

  const rm    = layout.mug;
  const mx0   = rm.x + rm.w * 0.50;
  const my0   = rm.y + rm.h * 0.14;
  const riseH = 85;
  const t     = state.t || 0;

  cx.save();
  cx.globalCompositeOperation = 'source-over';

  for (let i = 0; i < _steamPuffs.length; i++) {
    const p     = _steamPuffs[i];
    const cycle = ((t * 0.044 + p.phase / (Math.PI * 2)) % 1.0);
    const fadeIn = Math.min(1, cycle / 0.12);
    const alpha  = fadeIn * (1 - cycle) * (1 - cycle) * 0.28 * (1 - 0.35 * Math.min(1, state.draught || 0));
    if (alpha < 0.004) continue;

    // v3.1: the draught from an open window bends the steam and thins it out
    const dr  = state.draughtX || 0;
    const py  = my0 - cycle * riseH * (1 - 0.25 * Math.min(1, dr));
    const px  = mx0 + p.px + Math.sin(t * 0.32 + p.phase) * p.drift * (1 + dr) + dr * 55 * cycle * cycle;
    const r   = Math.max(3, p.r * (0.55 + cycle * 1.0));

    const warm = 1 - cycle;
    const rC   = 252;
    const gC   = Math.round(218 + warm * 16);
    const bC   = Math.round(204 + warm * 12);

    const grad = cx.createRadialGradient(px, py, 0, px, py, r);
    grad.addColorStop(0,    `rgba(${rC},${gC},${bC},${alpha.toFixed(3)})`);
    grad.addColorStop(0.40, `rgba(${rC},${gC},${bC},${(alpha * 0.50).toFixed(3)})`);
    grad.addColorStop(1,    `rgba(${rC},${gC},${bC},0)`);

    cx.fillStyle = grad;
    cx.beginPath();
    cx.ellipse(px, py, r, r * 0.72, 0, 0, Math.PI * 2);
    cx.fill();
  }

  cx.restore();
}

export function drawMicroLifePass() {
  const t = state.t || 0;

  cx.save();
  cx.globalCompositeOperation = 'screen';

  // Cone-aware lamp dust — motes drift slowly through the real beam geometry.
  if (state.lampOn && layout.lampMouth && layout.lampTarget && gfx.qualityMode !== '720p') {
    const lmx  = layout.lampMouth.x;
    const lmy  = layout.lampMouth.y;
    const ltx  = layout.lampTarget.x;
    const lty  = layout.lampTarget.y;
    const bdx  = ltx - lmx;   const bdy  = lty - lmy;
    const bLen = Math.sqrt(bdx * bdx + bdy * bdy);
    const bAng = Math.atan2(bdy, bdx);
    const bSin = Math.sin(bAng);   const bCos = Math.cos(bAng);
    const tanSp = Math.tan(0.40);  // matches drawLamp spread constant

    // v3.1: soft dot sprite instead of a per-frame blur filter
    const dot = dustDotSprite();
    const drift = (state.draughtX || 0);
    for (let i = 0; i < _dustMotes.length; i++) {
      const m      = _dustMotes[i];
      const dFrac  = ((m.dist + t * m.speed) % 1.0);
      const depth  = dFrac * bLen * 1.9;
      const coneHW = depth * tanSp;
      const latOff = m.lat * coneHW * 1.55 + Math.sin(t * (0.13 + drift * 0.5) + m.phase) * coneHW * m.wobble * (1 + drift * 1.5)
                   + drift * coneHW * 0.35 * Math.sin(t * 0.9 + m.phase * 3);

      const mpx = lmx + bCos * depth - bSin * latOff;
      const mpy = lmy + bSin * depth + bCos * latOff;

      // Fade sharply outside the cone, gently with depth
      const latFrac   = Math.abs(latOff) / Math.max(1, coneHW);
      const edgeFade  = Math.max(0, 1 - latFrac * latFrac * 2.8);
      const depthFade = Math.sin(dFrac * Math.PI) * 0.75 + 0.25;
      const twinkle   = 0.72 + 0.28 * Math.sin(t * 0.88 + m.phase * 2.3);
      const alpha     = edgeFade * depthFade * twinkle * 0.046;
      if (alpha < 0.003) continue;

      cx.globalAlpha = alpha / 0.046;
      const R = m.r + 1.5;
      cx.drawImage(dot, mpx - R, mpy - R, R * 2, R * 2);
    }
    cx.globalAlpha = 1;
  }

  // Hi-fi LED breathing dots.
  if (SHOW_RACK_KNOBS && layout.rackKnobs) {
    const x = layout.rackKnobs.x;
    const y = layout.rackKnobs.y;
    const a = 0.22 + 0.14 * Math.sin(t * 1.8);
    cx.fillStyle = `rgba(120,210,255,${a})`;
    cx.beginPath();
    cx.arc(x - 72, y - 20, 1.4, 0, Math.PI * 2);
    cx.fill();
    cx.fillStyle = `rgba(255,120,220,${a * 0.85})`;
    cx.beginPath();
    cx.arc(x - 56, y - 20, 1.2, 0, Math.PI * 2);
    cx.fill();
  }

  cx.restore();

  // Mug steam — own save/restore so it uses source-over, not screen
  drawMugSteam();
}

export function drawCinematicGradePass() {
  const tp = typeof timeProfile === 'function'
    ? timeProfile()
    : { day: 0, sunset: 0, night: 1 };
  const nightish = clamp(tp.night + tp.sunset * 0.55, 0, 1);

  cx.save();

  // 1. Grounding shadows — deep corners anchor the scene.
  cx.globalCompositeOperation = 'multiply';
  if (!_gradVignette) {
    _gradVignette = cx.createRadialGradient(
      RW * 0.50, RH * 0.46, RH * 0.28,
      RW * 0.50, RH * 0.50, RH * 0.98
    );
    _gradVignette.addColorStop(0,    'rgba(255,255,255,1)');
    _gradVignette.addColorStop(0.55, 'rgba(228,224,238,1)');
    _gradVignette.addColorStop(1,    'rgba( 88, 80,108,1)');
  }
  cx.fillStyle = _gradVignette;
  cx.fillRect(0, 0, RW, RH);

  // Extra shadow mass at very bottom — objects sit on the floor, not float.
  const floorShadow = cx.createLinearGradient(0, RH * 0.72, 0, RH);
  floorShadow.addColorStop(0, 'rgba(10,6,18,0)');
  floorShadow.addColorStop(1, `rgba(10,6,18,${0.28 + nightish * 0.12})`);
  cx.fillStyle = floorShadow;
  cx.fillRect(0, RH * 0.72, RW, RH * 0.28);

  // 2. Colour grade — cool purple shadows, warmer window zone.
  cx.globalCompositeOperation = 'soft-light';
  cx.globalAlpha = masterScale(gfx.mastering, 'shadowTint');
  const grade = cx.createLinearGradient(0, 0, 0, RH);
  grade.addColorStop(0,    `rgba(55,28,90,${0.14 + nightish * 0.07})`);
  grade.addColorStop(0.42, `rgba(90,45,80,${0.04})`);
  grade.addColorStop(1,    `rgba(28,14,44,${0.10 + nightish * 0.05})`);
  cx.fillStyle = grade;
  cx.fillRect(0, 0, RW, RH);

  cx.globalAlpha = 1;

  // 3. Lamp spill — warm bloom from lamp position into the room.
  if ((state.lampGlow ?? +state.lampOn) > 0.01 && layout.lamp) {
    cx.globalCompositeOperation = 'screen';
    cx.globalAlpha = state.lampGlow ?? 1;
    const lx = layout.lamp.x + layout.lamp.w * 0.55;
    const ly = layout.lamp.y + layout.lamp.h * 0.38;
    const lamp = cx.createRadialGradient(lx, ly, 0, lx, ly + 60, 220);
    lamp.addColorStop(0,   `rgba(255,200,130,${0.10 + nightish * 0.06})`);
    lamp.addColorStop(0.5, `rgba(255,170, 90,${0.04 + nightish * 0.03})`);
    lamp.addColorStop(1,    'rgba(0,0,0,0)');
    cx.fillStyle = lamp;
    // Fill the gradient's whole circle (centre ly + 60, radius 220). The old
    // rect started at ly - 40, where the glow is still bright, so it left a
    // hard-edged warm rectangle on the curtain beside the lamp.
    cx.fillRect(lx - 220, ly + 60 - 220, 440, 440);
    cx.globalAlpha = 1;
  }

  // 4. City light softening — very faint cool wash over window area only.
  cx.globalCompositeOperation = 'soft-light';
  const cityWash = cx.createLinearGradient(
    layout.win.x, layout.win.y,
    layout.win.x, layout.win.y + layout.win.h
  );
  cityWash.addColorStop(0, `rgba(80,100,160,${0.06 * nightish})`);
  cityWash.addColorStop(1, `rgba(60, 40,100,${0.04 * nightish})`);
  cx.fillStyle = cityWash;
  cx.fillRect(layout.win.x, layout.win.y, layout.win.w, layout.win.h);

  cx.restore();
}
