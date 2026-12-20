// Room props: furniture, hi-fi, TV and its channels, lamp, cube, clock.
// Split out of app.js in v3.1. Shared values arrive through init() once,
// and per-frame values (the current canvas context, debug flags) through bindFrame().

import { images } from '../assets/loader.js';
import { tracks } from '../scene/config.js';
import { clamp, rr } from '../core/math.js';
import { getRadioStationName } from '../audio/engine.js';
import { RH, RW } from '../core/constants.js';
import { fxSettings } from './scene-fx.js';

let THEMES, animeVideo, getRenderScale, layout, state, timeProfile;
export function init(deps) {
  ({ THEMES, animeVideo, getRenderScale, layout, state, timeProfile } = deps);
}
let DEBUG_LAYOUT, cx;
export function bindFrame(f) {
  ({ DEBUG_LAYOUT, cx } = f);
}

export const SHOW_RACK_KNOBS = false; // drawCinematicGradePass — multiply vignette
let _gradMusicGlow    = null; // drawWindowGlass — top neon edge
let _gradHifiDisplay  = null;

// v3.1: props never move, but shadowBlur is one of the slowest Canvas 2D
// operations. Each prop is baked once (image + its drop shadow) into a sprite
// at the current render scale; per frame it is a single plain drawImage.
// Shadows are in device pixels, exactly as before, so the result matches.
const _propSprites = new Map();
function getPropSprite(key, img, w, h, sh) {
  const s = getRenderScale();
  const id = `${key}|${w}|${h}|${s}|${sh.color}|${sh.blur}|${sh.x}|${sh.y}`;
  let sp = _propSprites.get(id);
  if (sp) return sp;
  const blur = sh.blur || 12, ox = sh.x || 0, oy = sh.y || 6; // same defaults as before
  const pad = Math.ceil(blur * 1.5 + Math.max(Math.abs(ox), Math.abs(oy)) + 2);
  const c = document.createElement('canvas');
  c.width  = Math.ceil(w * s) + pad * 2;
  c.height = Math.ceil(h * s) + pad * 2;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.shadowColor = sh.color || 'rgba(0,0,0,.35)';
  g.shadowBlur = blur;
  g.shadowOffsetX = ox;
  g.shadowOffsetY = oy;
  g.drawImage(img, pad, pad, w * s, h * s);
  // Quality changes or layout dragging create new sizes; keep memory bounded
  if (_propSprites.size > 48) _propSprites.clear();
  sp = { canvas: c, pad: pad / s, s };
  _propSprites.set(id, sp);
  return sp;
}

function drawImageFit(key, x, y, w, h, opts = {}) {
  const img = images[key];
  if (!img || !img.complete || !img.naturalWidth) return;
  if (opts.shadow && !opts.rotate) {
    const sp = getPropSprite(key, img, w, h, opts.shadow);
    const prevAlpha = cx.globalAlpha;
    cx.globalAlpha = opts.alpha ?? 1;
    cx.drawImage(sp.canvas, x - sp.pad, y - sp.pad, sp.canvas.width / sp.s, sp.canvas.height / sp.s);
    cx.globalAlpha = prevAlpha;
    return;
  }
  cx.save();
  cx.globalAlpha = opts.alpha ?? 1;
  if (opts.shadow) {
    cx.shadowColor = opts.shadow.color || 'rgba(0,0,0,.35)';
    cx.shadowBlur = opts.shadow.blur || 12;
    cx.shadowOffsetX = opts.shadow.x || 0;
    cx.shadowOffsetY = opts.shadow.y || 6;
  }
  if (opts.rotate) {
    cx.translate(x + w / 2, y + h / 2);
    cx.rotate(opts.rotate);
    cx.drawImage(img, -w / 2, -h / 2, w, h);
  } else {
    cx.drawImage(img, x, y, w, h);
  }
  cx.restore();
}

export function drawPlant() {
  const { plant } = layout;
  // v3.1: with the window open, the leaves lean gently in the breeze (a shear
  // pinned at the pot, so the pot itself stays put)
  const breeze = state.draught || 0; // set in app.js: window, gusts and weather
  if (breeze > 0.01) {
    const t = state.t;
    // a steady lean away from the window, plus a flutter that quickens in gusts
    const flutter = Math.sin(t * (1.4 + breeze * 0.9) + Math.sin(t * 0.7)) + 0.35 * Math.sin(t * 3.1 + 1.3);
    const shear = breeze * (0.012 + 0.03 * flutter * (0.6 + 0.4 * (state.draughtGust || 0)));
    const baseY = plant.y + plant.h * 0.62; // top of the pot
    cx.save();
    cx.beginPath(); cx.rect(plant.x - 40, plant.y - 40, plant.w + 80, baseY - plant.y + 40); cx.clip();
    cx.transform(1, 0, shear, 1, -shear * baseY, 0);
    drawImageFit('plant', plant.x, plant.y, plant.w, plant.h, { shadow: { color: 'rgba(0,0,0,0.45)', blur: 18, x: 3, y: 8 } });
    cx.restore();
    cx.save();
    cx.beginPath(); cx.rect(plant.x - 40, baseY, plant.w + 80, plant.h + 40); cx.clip();
    drawImageFit('plant', plant.x, plant.y, plant.w, plant.h, { shadow: { color: 'rgba(0,0,0,0.45)', blur: 18, x: 3, y: 8 } });
    cx.restore();
    return;
  }
  drawImageFit('plant', plant.x, plant.y, plant.w, plant.h, {
    shadow: { color: 'rgba(0,0,0,0.45)', blur: 18, x: 3, y: 8 }
  });
}

export function drawClockAsset() {
  const { clock, clockScreen: s } = layout;

  drawImageFit('clockAsset', clock.x, clock.y, clock.w, clock.h, {
    shadow: { color: 'rgba(0,0,0,0.50)', blur: 22, x: 4, y: 10 }
  });

  // Neon digital time overlay on clock screen
  const h = Math.floor(state.currentMinutes / 60) % 24;
  const m = Math.floor(state.currentMinutes % 60);
  const timeStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const fontSize = Math.round(s.h * 0.55);
  const tx = s.x + s.w / 2;
  const ty = s.y + s.h / 2;

  if (!fxSettings.clockBlink) {
    const sp = getClockTextSprite(timeStr, fontSize, s.w);
    cx.drawImage(sp.canvas, tx - sp.cw / 2, ty - sp.ch / 2, sp.cw, sp.ch);
    return;
  }
  // v3.1: the colon breathes once a second (digits and colon are two cached sprites)
  const digits = getClockTextSprite(timeStr.replace(':', ' '), fontSize, s.w, 'digits');
  cx.drawImage(digits.canvas, tx - digits.cw / 2, ty - digits.ch / 2, digits.cw, digits.ch);
  const colon = getClockTextSprite('  :  ', fontSize, s.w, 'colon');
  const phase = (Date.now() % 1000) / 1000;
  const prevA = cx.globalAlpha;
  cx.globalAlpha = prevA * (0.25 + 0.75 * (0.5 + 0.5 * Math.cos(phase * Math.PI * 2)));
  cx.drawImage(colon.canvas, tx - colon.cw / 2, ty - colon.ch / 2, colon.cw, colon.ch);
  cx.globalAlpha = prevA;
}

// v3.1: the clock text only changes once a minute, so its two glow passes are
// rendered into a sprite and reused until the time or render scale changes.
const _clockSprites = {};
function getClockTextSprite(timeStr, fontSize, screenW, slot = 'main') {
  const sc = getRenderScale();
  let _clockSprite = _clockSprites[slot];
  if (_clockSprite && _clockSprite.key === `${timeStr}|${fontSize}|${sc}`) return _clockSprite;
  const pad = 24; // logical px around the text for the 16px glow
  const cw = screenW * 2 + pad * 2, ch = fontSize + pad * 2;
  const c = _clockSprite?.canvas || document.createElement('canvas');
  c.width = Math.ceil(cw * sc); c.height = Math.ceil(ch * sc);
  const g = c.getContext('2d');
  g.setTransform(sc, 0, 0, sc, 0, 0);
  g.clearRect(0, 0, cw, ch);
  g.font = `bold ${fontSize}px 'Courier New', Courier, monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const tx = cw / 2, ty = ch / 2;
  g.shadowColor = 'rgba(60,200,255,0.55)';
  g.shadowBlur = 16;
  g.fillStyle = 'rgba(80,200,255,0.35)';
  g.fillText(timeStr, tx, ty);
  g.shadowColor = 'rgba(100,220,255,0.85)';
  g.shadowBlur = 8;
  g.fillStyle = '#9ce8ff';
  g.fillText(timeStr, tx, ty);
  g.shadowBlur = 0;
  g.fillStyle = '#d8f8ff';
  g.fillText(timeStr, tx, ty);
  _clockSprite = { key: `${timeStr}|${fontSize}|${sc}`, canvas: c, cw, ch };
  _clockSprites[slot] = _clockSprite;
  return _clockSprite;
}

export function drawLamp() {
  drawImageFit('lamp', layout.lamp.x, layout.lamp.y, layout.lamp.w, layout.lamp.h, { shadow: { blur: 18, y: 8, color: 'rgba(0,0,0,.35)' } });
  const level = state.lampGlow ?? (state.lampOn ? 1 : 0); // v3.1: warm-up / cool-down
  if (level < 0.01) return;

  const p  = 0.92 + Math.sin(state.t * 11.5) * 0.035;
  const tp = timeProfile();
  const intensity = clamp(tp.night * 0.9 + tp.sunset * 0.55 + tp.day * 0.18, 0.15, 1.0) * level;

  // Mouth = shade opening. Target = where the centreline of the beam points.
  const mx = layout.lampMouth.x;
  const my = layout.lampMouth.y;
  const tx = layout.lampTarget.x;
  const ty = layout.lampTarget.y;

  // Derived beam geometry
  const dx = tx - mx;
  const dy = ty - my;
  const beamLen   = Math.sqrt(dx * dx + dy * dy);
  const beamAngle = Math.atan2(dy, dx);
  const spread    = 0.40; // half-angle in radians (~23°)

  cx.save();

  // Cone — triangle from mouth to two spread edges
  const ax = mx + Math.cos(beamAngle - spread) * beamLen * 2.2;
  const ay = my + Math.sin(beamAngle - spread) * beamLen * 2.2;
  const bx = mx + Math.cos(beamAngle + spread) * beamLen * 2.2;
  const by = my + Math.sin(beamAngle + spread) * beamLen * 2.2;

  const cone = cx.createRadialGradient(mx, my, 2, mx, my, beamLen * 2.2);
  cone.addColorStop(0,   `rgba(255,218,145,${0.38 * p * intensity})`);
  cone.addColorStop(0.4, `rgba(255,200,120,${0.18 * p * intensity})`);
  cone.addColorStop(1,    'rgba(255,180,90,0)');
  cx.fillStyle = cone;
  cx.beginPath();
  cx.moveTo(mx, my);
  cx.lineTo(ax, ay);
  cx.lineTo(bx, by);
  cx.closePath();
  cx.fill();

  // Floor pool at target point
  const pool = cx.createRadialGradient(tx, ty, 4, tx, ty, 80);
  pool.addColorStop(0, `rgba(255,210,130,${0.22 * p * intensity})`);
  pool.addColorStop(1,  'transparent');
  cx.fillStyle = pool;
  cx.fillRect(tx - 85, ty - 40, 170, 100);

  // Halo at shade mouth
  const halo = cx.createRadialGradient(mx, my, 0, mx, my, 44);
  halo.addColorStop(0, `rgba(255,220,150,${0.18 * p * intensity})`);
  halo.addColorStop(1,  'transparent');
  cx.fillStyle = halo;
  cx.beginPath(); cx.arc(mx, my, 44, 0, Math.PI * 2); cx.fill();

  // Debug: draw mouth and target points when debug is active
  if (DEBUG_LAYOUT) {
    cx.strokeStyle = 'rgba(255,220,80,.9)'; cx.lineWidth = 1.5;
    cx.beginPath(); cx.arc(mx, my, 5, 0, Math.PI * 2); cx.stroke();
    cx.beginPath(); cx.arc(tx, ty, 5, 0, Math.PI * 2); cx.stroke();
    cx.beginPath(); cx.moveTo(mx, my); cx.lineTo(tx, ty); cx.stroke();
  }

  cx.restore();
}

export function drawHifiRack() {
  drawImageFit('hifiRack', layout.hifi.x, layout.hifi.y, layout.hifi.w, layout.hifi.h, { shadow: { blur: 18, y: 10, color: 'rgba(0,0,0,.35)' } });

  const tr = tracks[state.musicTrack % tracks.length];
  const disp = layout.rackDisplay;
  cx.save();
  rr(cx, disp.x, disp.y, disp.w, disp.h, 2);
  cx.clip();
  if (!_gradHifiDisplay) {
    _gradHifiDisplay = cx.createLinearGradient(disp.x, disp.y, disp.x + disp.w, disp.y);
    _gradHifiDisplay.addColorStop(0, 'rgba(90,210,255,.18)');
    _gradHifiDisplay.addColorStop(0.55, 'rgba(20,25,40,.22)');
    _gradHifiDisplay.addColorStop(1, 'rgba(199,108,255,.18)');
  }
  cx.fillStyle = '#100d0c';
  cx.fillRect(disp.x, disp.y, disp.w, disp.h);
  cx.fillStyle = _gradHifiDisplay;
  cx.fillRect(disp.x, disp.y, disp.w, disp.h);
  cx.font = '8px sans-serif';
  cx.fillStyle = '#a7e4ff';
  cx.fillText(state.musicSource === 'radio' ? getRadioStationName(state) : tr.title, disp.x + 3, disp.y + 9, disp.w - 38);
  cx.fillStyle = '#d593ff';
  cx.fillText(state.musicSource.toUpperCase(), disp.x + disp.w - 31, disp.y + 9, 29);
  cx.restore();

  cx.fillStyle = 'rgba(98,198,255,.12)';
  cx.fillRect(disp.x, disp.y, 24, disp.h);

  if (SHOW_RACK_KNOBS) for (let i = 0; i < 3; i++) {
    const kx = layout.rackKnobs.x + i * 18;
    const ky = layout.rackKnobs.y;
    const kg = cx.createRadialGradient(kx - 1, ky - 1, 1, kx, ky, 6);
    kg.addColorStop(0, '#a77b5f');
    kg.addColorStop(0.55, '#4d2d1b');
    kg.addColorStop(1, '#190d09');
    cx.fillStyle = kg;
    cx.beginPath();
    cx.arc(kx, ky, 5.5, 0, Math.PI * 2);
    cx.fill();
    cx.strokeStyle = 'rgba(255,220,178,.35)';
    cx.stroke();
  }
}

export function drawRecordPlayer() {
  drawImageFit('recordPlayer', layout.recordPlayer.x, layout.recordPlayer.y, layout.recordPlayer.w, layout.recordPlayer.h, { shadow: { blur: 12, y: 6, color: 'rgba(0,0,0,.28)' } });

  const sleeve = layout.recordSleeve;
  cx.save();
  cx.translate(sleeve.x + sleeve.w / 2, sleeve.y + sleeve.h / 2);
  cx.rotate(-0.06);
  cx.fillStyle = '#09080e';
  cx.fillRect(-sleeve.w / 2, -sleeve.h / 2, sleeve.w, sleeve.h);
  // Three vinyl jackets and one radio cover, with an inset to avoid atlas bleed.
  const art = images.sleeves;
  const index = state.musicSource === 'radio' ? 3 : state.musicTrack % 3;
  const x = -sleeve.w / 2 + 3, y = -sleeve.h / 2 + 3;
  if (art?.complete && art.naturalWidth) {
    const side = art.naturalWidth / 2;
    cx.globalAlpha = .84;
    cx.drawImage(art, (index % 2) * side + 2, Math.floor(index / 2) * side + 2,
      side - 4, side - 4, x, y, sleeve.w - 6, sleeve.h - 6);
    cx.globalAlpha = 1;
  } else {
    cx.fillStyle = tracks[state.musicTrack % tracks.length].coverHue;
    cx.fillRect(x, y, sleeve.w - 6, sleeve.h - 6);
  }
  cx.strokeStyle = 'rgba(243,211,186,.4)';
  cx.lineWidth = 1;
  cx.strokeRect(x, y, sleeve.w - 6, sleeve.h - 6);
  cx.fillStyle = 'rgba(12,9,19,.81)';
  cx.fillRect(x, y + sleeve.h - 19, sleeve.w - 6, 13);
  cx.fillStyle = '#e3d6c9';
  cx.font = 'bold 7px sans-serif';
  cx.fillText(index === 3 ? 'FM' : tracks[index].title.toUpperCase(), x + 4, y + sleeve.h - 10, sleeve.w - 14);
  cx.restore();
}

import { vesper, vesperColour } from './vesper.js';
import { commercial } from './broadcast.js';
export function drawTV() {
  const s = layout.screen;

  // 1. TV cabinet PNG first — screen content will paint over it
  drawImageFit('tv', layout.tv.x, layout.tv.y, layout.tv.w, layout.tv.h, { shadow: { blur: 15, y: 9, color: 'rgba(0,0,0,.35)' } });

  // 2. Screen content on top, clipped to screen rect
  cx.save();
  rr(cx, s.x, s.y, s.w, s.h, 4);
  cx.clip();
  drawTvScreenContent(s.x, s.y, s.w, s.h);
  if (state.tvOn && state.tvCh===0) commercial(cx,s.x,s.y,s.w,s.h);
  drawCrtSwitch(s.x, s.y, s.w, s.h);
  cx.restore();

  updateTvLight();

  // 3. Screen glow spill onto room
  if (state.tvOn) {
    const col = state.tvCh === 3 ? vesperColour().join(',') : state.tvCh === 0 ? '100,140,255' : state.tvCh === 2 ? '255,170,100' : '160,100,255';
    const g = cx.createRadialGradient(s.x + s.w * 0.5, s.y + s.h * 0.5, 4, s.x + s.w * 0.5, s.y + s.h * 2, 100);
    g.addColorStop(0, `rgba(${col},.10)`);
    g.addColorStop(1, 'transparent');
    cx.fillStyle = g;
    cx.fillRect(s.x - 60, s.y - 20, s.w + 120, s.h + 120);
  }
}

// v3.1: what colour and brightness the picture throws onto the room
// (read by scene-fx 'TV light on room'). The anime channel samples the video
// into a tiny canvas four times a second; the procedural channels are modelled.
let _tvSample = null, _tvSampleT = 0;
const _tvLight = { r: 120, g: 140, b: 255, a: 0 };
function updateTvLight() {
  if (!fxSettings.tvLight) { state.tvLight = null; _tvLight.a = 0; return; }
  if (!state.tvOn) {
    // v3.2: the light dies away with the tube instead of cutting out
    _tvLight.a = Math.max(0, _tvLight.a - (state.dt || 0.033) * 0.5);
    state.tvLight = _tvLight.a > 0.003 ? { r: _tvLight.r | 0, g: _tvLight.g | 0, b: _tvLight.b | 0, a: _tvLight.a } : null;
    return;
  }
  const t = state.t;
  let r, g, b, lum;
  if (state.tvCh === 1 && animeVideo && animeVideo.readyState >= 2) {
    if (t - _tvSampleT > 0.25 || t < _tvSampleT) {
      _tvSampleT = t;
      if (!_tvSample) { _tvSample = document.createElement('canvas'); _tvSample.width = 4; _tvSample.height = 3; }
      const g2 = _tvSample.getContext('2d', { willReadFrequently: true });
      try {
        g2.drawImage(animeVideo, 0, 0, 4, 3);
        const d = g2.getImageData(0, 0, 4, 3).data;
        let R = 0, G = 0, B = 0;
        for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; }
        const n = d.length / 4;
        _tvLight.tr = R / n; _tvLight.tg = G / n; _tvLight.tb = B / n;
      } catch { /* tainted or not ready */ }
    }
    r = _tvLight.tr ?? 160; g = _tvLight.tg ?? 120; b = _tvLight.tb ?? 220;
    lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
  } else if (state.tvCh === 3) {
    [r,g,b] = vesperColour();
    lum = .43;
  } else if (state.tvCh === 2) {
    // night drive: sodium amber with passing lights
    const pass = Math.max(0, Math.sin(t * 2.3)) ** 6 + 0.6 * Math.max(0, Math.sin(t * 1.37 + 1)) ** 8;
    r = 255; g = 165 + 40 * pass; b = 90 + 80 * pass; lum = 0.35 + 0.5 * pass;
  } else {
    const br = 0.5 + 0.5 * Math.sin(t * 0.4);
    r = 90 + 20 * br; g = 120 + 30 * br; b = 255; lum = 0.3 + 0.15 * br;
  }
  // ease toward the target so cuts read as a flicker, not a strobe
  const k = Math.min(1, (state.dt || 0.033) * 10);
  _tvLight.r += (r - _tvLight.r) * k; _tvLight.g += (g - _tvLight.g) * k; _tvLight.b += (b - _tvLight.b) * k;
  const target = 0.06 + 0.14 * lum + 0.012 * Math.sin(t * 13.7) * Math.sin(t * 7.1);
  _tvLight.a += (target - _tvLight.a) * k;
  state.tvLight = { r: _tvLight.r | 0, g: _tvLight.g | 0, b: _tvLight.b | 0, a: _tvLight.a };
}

// v3.1: a CRT doesn't cut instantly. Power on opens from a bright line,
// a channel change crackles with static, power off collapses to a dot.
const CRT_SLOW = 1; // raise to slow the switch animations down for testing
let _tvPrevOn = null, _tvPrevCh = null, _tvEvent = null, _tvEventT = 0, _noise = null;
function crtNoiseFrames() {
  if (_noise) return _noise;
  _noise = [0, 1, 2, 3].map(() => {
    const c = document.createElement('canvas'); c.width = 96; c.height = 72;
    const g = c.getContext('2d'), d = g.createImageData(96, 72);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.random() * 255 | 0;
      d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = Math.min(255, v + 12); d.data[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    return c;
  });
  return _noise;
}
function drawCrtSwitch(x, y, w, h) {
  if (_tvPrevOn === null) { _tvPrevOn = state.tvOn; _tvPrevCh = state.tvCh; }
  if (state.tvOn !== _tvPrevOn) { _tvEvent = state.tvOn ? 'on' : 'off'; _tvEventT = state.t; }
  else if (state.tvOn && state.tvCh !== _tvPrevCh) { _tvEvent = 'ch'; _tvEventT = state.t; }
  _tvPrevOn = state.tvOn; _tvPrevCh = state.tvCh;
  if (!_tvEvent || !fxSettings.crtSwitch) return;
  const k = (state.t - _tvEventT) / CRT_SLOW;
  const mx = x + w / 2, my = y + h / 2;
  if (_tvEvent === 'on') {
    if (k > 0.45) { _tvEvent = null; return; }
    const open = Math.min(1, k / 0.28);
    const e = 1 - Math.pow(1 - open, 3);
    const half = Math.max(1, h / 2 * e);
    cx.fillStyle = '#020306';
    cx.fillRect(x, y, w, my - half - y);
    cx.fillRect(x, my + half, w, y + h - my - half);
    cx.globalCompositeOperation = 'lighter';
    cx.fillStyle = `rgba(220,235,255,${0.85 * (1 - e)})`;
    cx.fillRect(x, my - half, w, half * 2);
    cx.globalCompositeOperation = 'source-over';
    if (k > 0.2) drawStatic(x, y, w, h, 0.35 * (1 - (k - 0.2) / 0.25));
  } else if (_tvEvent === 'ch') {
    if (k > 0.32) { _tvEvent = null; return; }
    drawStatic(x, y, w, h, 0.75 * (1 - k / 0.32));
    // a rolling band, like the vertical hold catching
    const by = y + ((k * 3.2) % 1) * h;
    cx.fillStyle = 'rgba(255,255,255,0.08)';
    cx.fillRect(x, by, w, 6);
  } else if (_tvEvent === 'off') {
    if (k > 0.6) { _tvEvent = null; return; }
    cx.globalCompositeOperation = 'lighter';
    if (k < 0.18) {
      const e = k / 0.18;
      const lh = Math.max(1.2, h * 0.5 * (1 - e));
      cx.fillStyle = `rgba(225,238,255,${0.7})`;
      cx.fillRect(x, my - lh / 2, w, lh);
    } else if (k < 0.3) {
      const e = (k - 0.18) / 0.12;
      const lw = w * (1 - e);
      cx.fillStyle = 'rgba(235,245,255,0.85)';
      cx.fillRect(mx - lw / 2, my - 0.8, lw, 1.6);
    } else {
      const a = 1 - (k - 0.3) / 0.3;
      const g = cx.createRadialGradient(mx, my, 0, mx, my, 5);
      g.addColorStop(0, `rgba(240,248,255,${0.9 * a})`);
      g.addColorStop(1, 'rgba(240,248,255,0)');
      cx.fillStyle = g;
      cx.fillRect(mx - 6, my - 6, 12, 12);
    }
    cx.globalCompositeOperation = 'source-over';
  }
}
function drawStatic(x, y, w, h, a) {
  if (a <= 0) return;
  const f = crtNoiseFrames()[(state.t * 30 | 0) % 4];
  cx.save();
  cx.globalAlpha = a;
  cx.imageSmoothingEnabled = false;
  cx.drawImage(f, x, y, w, h);
  cx.restore();
}

function drawTvScreenContent(x, y, w, h) {
  cx.fillStyle = '#020306';
  cx.fillRect(x, y, w, h);
  if (!state.tvOn) return;

  const t = state.t;

  if (state.tvCh === 3) return vesper(cx,x,y,w,h);
  if (state.tvCh === 0) {
    // ── AMBIENT ─────────────────────────────────────────
    // Deep blue-purple gradient that slowly breathes
    const breathe = 0.5 + Math.sin(t * 0.4) * 0.5;
    const g = cx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, `rgba(${20 + breathe * 8|0},${30 + breathe * 12|0},${80 + breathe * 30|0},1)`);
    g.addColorStop(0.6, `rgba(${10 + breathe * 6|0},${15 + breathe * 8|0},${55 + breathe * 20|0},1)`);
    g.addColorStop(1, `rgba(8,10,28,1)`);
    cx.fillStyle = g;
    cx.fillRect(x, y, w, h);

    // Slow drifting orbs
    const orbs = [
      { px: 0.3, py: 0.4, r: 18, sp: 0.18, col: '90,140,255' },
      { px: 0.65, py: 0.55, r: 13, sp: 0.27, col: '160,80,255' },
      { px: 0.5, py: 0.3, r: 10, sp: 0.11, col: '80,200,220' },
    ];
    orbs.forEach(o => {
      const ox = x + w * (o.px + Math.sin(t * o.sp) * 0.12);
      const oy = y + h * (o.py + Math.cos(t * o.sp * 0.7) * 0.1);
      const rg = cx.createRadialGradient(ox, oy, 0, ox, oy, o.r * (1 + breathe * 0.3));
      rg.addColorStop(0, `rgba(${o.col},${0.35 + breathe * 0.15})`);
      rg.addColorStop(1, 'transparent');
      cx.fillStyle = rg;
      cx.beginPath(); cx.arc(ox, oy, o.r * 2, 0, Math.PI * 2); cx.fill();
    });

    // Subtle horizontal scan lines
    cx.save(); cx.globalAlpha = 0.06;
    for (let i = 0; i < h; i += 2) { cx.fillStyle = '#fff'; cx.fillRect(x, y + i, w, 1); }
    cx.restore();

    // Slow waveform at bottom
    cx.save(); cx.globalAlpha = 0.22;
    cx.strokeStyle = `rgba(100,160,255,0.8)`;
    cx.lineWidth = 1;
    cx.beginPath();
    for (let i = 0; i <= w; i += 2) {
      const wy = y + h * 0.82 + Math.sin(i * 0.08 + t * 0.6) * 5 + Math.sin(i * 0.03 + t * 0.3) * 8;
      i === 0 ? cx.moveTo(x + i, wy) : cx.lineTo(x + i, wy);
    }
    cx.stroke(); cx.restore();

  } else if (state.tvCh === 2) {
    drawNightDriveChannel(x, y, w, h, t);
  } else {
    // ── ANIME — real video ───────────────────────────────
    if (animeVideo.readyState >= 2) {
      cx.drawImage(animeVideo, x, y, w, h);
    } else {
      // Fallback while video buffering
      cx.fillStyle = '#0d0818';
      cx.fillRect(x, y, w, h);
      cx.font = `${Math.max(6, w * 0.07)}px monospace`;
      cx.fillStyle = 'rgba(200,160,255,0.4)';
      cx.fillText('loading…', x + w * 0.32, y + h * 0.54);
    }
  }

  // CRT scanlines over everything
  cx.save(); cx.globalAlpha = 0.13;
  cx.fillStyle = '#000';
  for (let i = 0; i < h; i += 2) cx.fillRect(x, y + i, w, 1);
  cx.restore();
}

// ── NIGHT DRIVE — generated TV channel (v3.1) ──────────
// A slow drive along an empty motorway at night: sodium lights sliding past,
// lane markings, a far skyline. Drawn procedurally, so it costs no download.
function drawNightDriveChannel(x, y, w, h, t) {
  const hz = y + h * 0.46;            // horizon
  const vx = x + w * 0.5 + Math.sin(t * 0.13) * w * 0.04; // vanishing point sways gently
  cx.save();
  cx.beginPath(); cx.rect(x, y, w, h); cx.clip();

  // Sky
  const sky = cx.createLinearGradient(0, y, 0, hz);
  sky.addColorStop(0, '#05060f');
  sky.addColorStop(1, '#1c1430');
  cx.fillStyle = sky; cx.fillRect(x, y, w, hz - y);

  // Far skyline with a few lit windows
  cx.fillStyle = '#0b0a16';
  for (let i = 0; i < 14; i++) {
    const bx = x + (i / 14) * w;
    const bh = h * (0.05 + ((i * 37) % 11) / 11 * 0.12);
    cx.fillRect(bx, hz - bh, w / 14 + 1, bh);
  }
  cx.fillStyle = 'rgba(255,200,120,0.55)';
  for (let i = 0; i < 18; i++) {
    const lx = x + ((i * 53) % 97) / 97 * w;
    const ly = hz - h * (0.02 + ((i * 29) % 13) / 13 * 0.1);
    if (Math.sin(t * 0.3 + i) > -0.6) cx.fillRect(lx, ly, 1, 1);
  }

  // Road
  const road = cx.createLinearGradient(0, hz, 0, y + h);
  road.addColorStop(0, '#120f1c');
  road.addColorStop(1, '#07060c');
  cx.fillStyle = road;
  cx.beginPath();
  cx.moveTo(vx - w * 0.02, hz); cx.lineTo(vx + w * 0.02, hz);
  cx.lineTo(x + w * 1.1, y + h); cx.lineTo(x - w * 0.1, y + h);
  cx.closePath(); cx.fill();
  // Verges
  cx.fillStyle = '#06050a';
  cx.beginPath(); cx.moveTo(vx - w * 0.02, hz); cx.lineTo(x - w * 0.1, y + h); cx.lineTo(x, y + h); cx.lineTo(x, hz); cx.fill();
  cx.beginPath(); cx.moveTo(vx + w * 0.02, hz); cx.lineTo(x + w * 1.1, y + h); cx.lineTo(x + w, y + h); cx.lineTo(x + w, hz); cx.fill();

  // Perspective helper: depth d in 0..1 (0 = horizon, 1 = bottom of screen)
  const py = (d) => hz + (y + h - hz) * d * d;
  const speed = 0.35;

  // Lane dashes
  cx.fillStyle = 'rgba(230,225,210,0.55)';
  for (let i = 0; i < 6; i++) {
    const d = ((t * speed + i / 6) % 1);
    const yy = py(d), len = Math.max(0.5, (py(Math.min(1, d + 0.05)) - yy));
    const lw = 0.4 + d * 2.2;
    cx.fillRect(vx + (x + w * 0.5 - vx) * d - lw / 2, yy, lw, len);
  }

  // Sodium street lights sliding past on both sides
  for (let i = 0; i < 5; i++) {
    const d = ((t * speed * 0.8 + i / 5) % 1);
    const yy = py(d) - h * 0.32 * d;
    for (const side of [-1, 1]) {
      const sx = vx + side * w * 0.62 * d;
      const r = 1 + d * 7;
      const g = cx.createRadialGradient(sx, yy, 0, sx, yy, r * 3);
      g.addColorStop(0, `rgba(255,190,110,${0.85 * d + 0.15})`);
      g.addColorStop(1, 'rgba(255,150,60,0)');
      cx.fillStyle = g;
      cx.fillRect(sx - r * 3, yy - r * 3, r * 6, r * 6);
    }
  }

  // Tail lights far ahead
  const tl = 0.5 + Math.sin(t * 0.21) * 0.2;
  cx.fillStyle = 'rgba(255,40,60,0.85)';
  cx.fillRect(vx - 2.2 - tl, py(0.12), 1.2, 0.8);
  cx.fillRect(vx + 1 + tl, py(0.12), 1.2, 0.8);

  // Rain on the windscreen when it rains outside
  if (state.weather.rain || state.weather.thunderstorm) {
    cx.strokeStyle = 'rgba(200,210,255,0.18)';
    cx.lineWidth = 0.6;
    cx.beginPath();
    for (let i = 0; i < 16; i++) {
      const rx = x + ((i * 61 + Math.floor(t * 9) * 17) % 100) / 100 * w;
      const ry = y + ((i * 37 + t * 140) % h);
      cx.moveTo(rx, ry); cx.lineTo(rx - 1, ry + 4);
    }
    cx.stroke();
  }
  cx.restore();
}

export function drawTableAndProps() {
  drawImageFit('table', layout.table.x, layout.table.y, layout.table.w, layout.table.h, { shadow: { blur: 22, y: 12, color: 'rgba(0,0,0,.4)' } });
  drawImageFit('mug', layout.mug.x, layout.mug.y, layout.mug.w, layout.mug.h, { shadow: { blur: 8, y: 4, color: 'rgba(0,0,0,.22)' } });
  // drawImageFit('remote', ...); // disabled — uncomment to re-enable
  drawImageFit('books', layout.books.x, layout.books.y, layout.books.w, layout.books.h, { shadow: { blur: 8, y: 4, color: 'rgba(0,0,0,.22)' } });
}

export function drawGuestbook() {
  const r = layout.guestbook;
  if (!r) return;
  drawImageFit('guestbook', r.x, r.y, r.w, r.h, {
    shadow: { blur: 8, y: 4, color: 'rgba(0,0,0,.20)' }
  });
  // Warm edge lift when lamp is on — left side catches the ambient throw
  if (state.lampOn) {
    cx.save();
    cx.globalCompositeOperation = 'screen';
    cx.globalAlpha = 0.035;
    cx.fillStyle = 'rgba(255,200,120,1)';
    cx.fillRect(r.x, r.y, r.w * 0.45, r.h);
    cx.restore();
  }
  // Subtle hover highlight
  if (state.hover?.id === 'guestbook') {
    cx.save();
    cx.fillStyle = 'rgba(255,245,220,.06)';
    cx.fillRect(r.x, r.y, r.w, r.h);
    cx.restore();
  }
}

export function drawChair() {
  drawImageFit('chair', layout.chair.x, layout.chair.y, layout.chair.w, layout.chair.h, { shadow: { blur: 16, y: 10, color: 'rgba(0,0,0,.38)' } });
}

export function drawHeadphones() {
  // disabled — uncomment to re-enable
  // drawImageFit('headphones', layout.headphones.x, layout.headphones.y, layout.headphones.w, layout.headphones.h, { shadow: { blur: 8, y: 4, color: 'rgba(0,0,0,.18)' } });
}

export function drawSpeakers() {
  drawImageFit('speaker', layout.leftSpeaker.x, layout.leftSpeaker.y, layout.leftSpeaker.w, layout.leftSpeaker.h, { shadow: { blur: 14, y: 7, color: 'rgba(0,0,0,.28)' } });
  drawImageFit('speaker', layout.rightSpeaker.x, layout.rightSpeaker.y, layout.rightSpeaker.w, layout.rightSpeaker.h, { shadow: { blur: 14, y: 7, color: 'rgba(0,0,0,.28)' } });
}

export function drawCube() {
  const r = layout.cube;

  const baseW = r.w;
  const baseH = r.h * 0.52;
  const baseX = r.x;
  const baseY = r.y + r.h * 0.48;

  drawImageFit('cubeBase', baseX, baseY, baseW, baseH, {
    shadow: { blur: 10, y: 5, color: 'rgba(0,0,0,.25)' }
  });

  // v3.1: lightning knocks the hologram out of phase for a moment
  const zap = fxSettings.lightningRoom ? (state.lightningFlash || 0) : 0;
  const jx = zap > 0.05 ? (Math.random() - 0.5) * 7 * zap : 0;
  if (zap > 0.3) state.holoPulse = Math.max(state.holoPulse, 0.6);
  const cx0 = r.x + r.w * 0.5 + jx;
  const cy0 = r.y + r.h * 0.35 + Math.sin(state.t * 1.8) * 1.7;

  state.holoPulse = Math.max(0, state.holoPulse - 0.02);
  const alpha = (0.38 + Math.sin(state.t * 2.5) * 0.06 + state.holoPulse * 0.28) * (zap > 0.05 ? 0.35 + Math.random() * 0.9 : 1);

  const th = THEMES[state.theme] || THEMES.classic;
  cx.save();
  cx.translate(cx0, cy0);
  cx.strokeStyle = th.stroke(alpha);
  cx.fillStyle   = th.fill(0.06 + state.holoPulse * 0.09);
  cx.lineWidth = Math.max(0.8, r.w * 0.016);

  const s = r.w * 0.28 + state.holoPulse * 3;
  const rot = state.t * 0.7;

  const pts = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(([px, py, pz]) => {
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const rx = px * cr - pz * sr;
    const rz = px * sr + pz * cr;
    const scale = 1 / (1 + rz * 0.22);
    return { x: rx * s * scale, y: py * s * 0.72 * scale };
  });

  [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(([a,b]) => {
    cx.beginPath();
    cx.moveTo(pts[a].x, pts[a].y);
    cx.lineTo(pts[b].x, pts[b].y);
    cx.stroke();
  });

  cx.restore();

  const glowR = r.w * 1.2;
  const glowY = cy0 + r.h * 0.25;
  const glow = cx.createRadialGradient(cx0, glowY, 2, cx0, glowY, glowR);
  glow.addColorStop(0, th.glow(0.10 + state.holoPulse * 0.14));
  glow.addColorStop(1, 'transparent');
  cx.fillStyle = glow;
  cx.fillRect(cx0 - glowR, cy0 - r.h * 0.15, glowR * 2, r.h * 1.35);

  // Broader diffuse base glow pooling on the table surface beneath the emitter
  const baseGlowR = r.w * 1.85;
  const tableY = r.y + r.h * 0.96;
  const baseGlow = cx.createRadialGradient(cx0, tableY, 2, cx0, tableY, baseGlowR);
  baseGlow.addColorStop(0,    th.glow(0.13 + state.holoPulse * 0.08));
  baseGlow.addColorStop(0.50, th.glow(0.05));
  baseGlow.addColorStop(1,    'transparent');
  cx.save();
  cx.globalCompositeOperation = 'screen';
  cx.fillStyle = baseGlow;
  cx.fillRect(cx0 - baseGlowR, tableY - baseGlowR * 0.18, baseGlowR * 2, baseGlowR * 0.38);
  cx.restore();
}

export function drawAtmosphere() {
  const day = state.timeBlend.day, sunset = state.timeBlend.sunset, night = state.timeBlend.night;
  const g = cx.createLinearGradient(0, 0, 0, RH);
  g.addColorStop(0, `rgba(180,210,255,${0.10 * day})`);
  g.addColorStop(0.5, `rgba(192,124,255,${0.065 * sunset + 0.013 * night})`);
  g.addColorStop(1, `rgba(30,12,58,${0.14 * night})`);
  cx.fillStyle = g;
  cx.fillRect(0, 0, RW, RH);

}

export function drawReactiveLighting() {
  if (state.musicOn) {
    if (!_gradMusicGlow) {
      _gradMusicGlow = cx.createRadialGradient(520, 396, 4, 520, 396, 280);
      _gradMusicGlow.addColorStop(0, 'rgba(255,185,120,.06)');
      _gradMusicGlow.addColorStop(1, 'transparent');
    }
    cx.fillStyle = _gradMusicGlow;
    cx.fillRect(240, 260, 560, 320);
  }
}
