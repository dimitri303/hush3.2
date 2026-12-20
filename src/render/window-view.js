// Window view: sky, city, weather on the glass, and the window frame.
// Split out of app.js in v3.1. Shared values arrive through init() once,
// and per-frame values (the current canvas context, debug flags) through bindFrame().

import { images } from '../assets/loader.js';
import { clamp, mixColor, rr } from '../core/math.js';
import { cityDiag, drawAnimatedCityBillboards, drawCityFxDebugOverlay, drawCityWindowLights, getCityFxNightFactor } from './city-fx.js';
import { drawAtmosphereInfluence, drawSkylineClarityPass, getAtmMult, getDepthMult, getGlassMult, getRefMult } from './city-clarity.js';
import { drawMoonPathDebug, getMoonPos, moonFxSettings } from './moon-fx.js';
import { RH, RW } from '../core/constants.js';
import { drawSillSplashes, drawTowerBeacons, drawFlyingCars, drawRunningDrops, drawSearchlights, drawVentSteam, drawWindowEndFx, getPhasedMoon } from './scene-fx.js';

let canvas, layout, mixRGB3, rgbaFromRGB, state, timeProfile, visibleCtx;
export function init(deps) {
  ({ canvas, layout, mixRGB3, rgbaFromRGB, state, timeProfile, visibleCtx } = deps);
}
let cx;
export function bindFrame(f) {
  ({ cx } = f);
}
 // v3.1: theme, lamp, TV, time mode, window, music source

// ── CITY DATA ─────────────────────────────────────────
const CITY_W = RW; // static city — fills window exactly

function mkBuilding(x, layerIdx) {
  const shades = ['#0c0818','#110c1e','#160e26','#1c1230'];
  const heights = [[18,50],[28,80],[38,110],[50,140]];
  const [hmin,hmax] = heights[layerIdx];
  const h = hmin + Math.floor(Math.random()*(hmax-hmin));
  const w = Math.floor((h*.3)+Math.random()*(h*.5)+8);
  return {
    x, w, h,
    shade: shades[layerIdx],
    wins: Array.from({length:Math.floor(w*h/300)+2},()=>({
      ox: 4+Math.random()*(w-12), oy: 6+Math.random()*(h-12),
      on: Math.random()>.42,
      rate: 4000+Math.random()*56000, last:Math.random()*60000,
      warm: Math.random()>.45,
    })),
    sign: layerIdx>=2 && Math.random()>.78,
    signCol: ['#e040fb','#00e5ff','#ff4081','#ffab40'][Math.floor(Math.random()*4)],
    signText: ['HUSH','NITE','雨','NOCT','空き'][Math.floor(Math.random()*5)],
    screen: layerIdx>=2 && Math.random()>.65,
    screenPh: Math.random()*Math.PI*2,
  };
}

// apartmentMoments populated after cityLayers is built below
export let apartmentMoments = [];

const cityLayers = Array.from({length:4},(_,li)=>{
  const spacing = [55, 80, 110, 160][li];
  const buildings = [];
  for(let x=0; x<CITY_W; x+=spacing+Math.floor(Math.random()*spacing*.5)){
    buildings.push(mkBuilding(x,li));
  }
  return {buildings, depth:[0.015,0.045,0.09,0.18][li]};
});

// Build apartment moments anchored to buildings
cityLayers.forEach((layer,li)=>{
  if(li<1) return;
  layer.buildings.forEach(b=>{
    if(Math.random()>.4) return;
    const bFrac=b.x/CITY_W;
    apartmentMoments.push({
      bx:bFrac, bw:b.w/CITY_W, bh:b.h,
      w:7+Math.random()*Math.min(14,b.w*.6), h:5+Math.random()*8,
      phase:Math.random()*Math.PI*2,
      next:Math.random()*12, active:0,
      kind:['tv','curtain','silhouette','lamp'][Math.floor(Math.random()*4)],
      li
    });
  });
});

const distantLife = Array.from({length:34},()=>({
  layer: 2+Math.floor(Math.random()*2),
  x: Math.random(), y: .18+Math.random()*.45,
  w: 10+Math.random()*18, h: 8+Math.random()*18,
  phase: Math.random()*Math.PI*2,
  type: ['curtain','tv','silhouette','floor','beacon'][Math.floor(Math.random()*5)],
  next: 2+Math.random()*18, active: 0, dur: 2+Math.random()*7, seed: Math.random()*999
}));

// ── RAIN SYSTEM ───────────────────────────────────────
// 3 depth layers: far (behind city), mid (falling past window), near (foreground)
// Each drop: x,y normalized | vy vertical speed (norm/s) | vx horizontal drift
//            len streak length px | alpha | layer | phase
function makeRainLayer(count, vyMin, vyMax, lenMin, lenMax, aMin, aMax) {
  return Array.from({length: count}, () => ({
    x: Math.random(),
    y: Math.random(),
    vy: vyMin + Math.random() * (vyMax - vyMin),
    len: lenMin + Math.random() * (lenMax - lenMin),
    alpha: aMin + Math.random() * (aMax - aMin),
    phase: Math.random() * Math.PI * 2,
  }));
}
export const rainLayers = [
  makeRainLayer(90,  0.18, 0.38,  5, 14,  0.06, 0.14), // far  — fine, slow, ghostly
  makeRainLayer(110, 0.42, 0.72, 18, 38,  0.14, 0.28), // mid  — main body of rain
  makeRainLayer(55,  0.78, 1.10, 38, 72,  0.28, 0.55), // near — fast bright streaks
];
// Persistent wind state — gusts shift angle over time
export let windX = -0.04; // slight leftward lean by default
export function setWindX(v) { windX = v; }

const stars = Array.from({length:180},()=>({
  x:Math.random(), y:Math.random()*.68,
  r:.35+Math.random()*.85, a:.25+Math.random()*.55,
  twinkle:Math.random()*Math.PI*2, twinkleRate:.4+Math.random()*1.1,
}));
const MOON = {px:.78, py:.14, r:32};

const clouds = Array.from({length:6},(_,i)=>({
  x:.08+i*.16+Math.random()*.1, y:.08+Math.random()*.28,
  speed:.0004+Math.random()*.0004, scale:.55+Math.random()*.7, alpha:.12+Math.random()*.18,
  puffs: Array.from({length:4+Math.floor(Math.random()*3)},(_,j)=>({
    ox:j*14-20+Math.random()*10, oy:Math.random()*6-3,
    rx:18+Math.random()*14, ry:9+Math.random()*7,
  })),
}));

const traffic = Array.from({length:14},()=>({
  x:Math.random(), spd:.18+Math.random()*.55,
  col:Math.random()>.5?'rgba(255,200,80,.85)':'rgba(255,80,100,.75)',
  tail:6+Math.floor(Math.random()*20),
  lane:Math.floor(Math.random()*2), dir:Math.random()>.5?1:-1,
}));

// ── EXTRA CITY LIFE ───────────────────────────────────
export const droneLights = Array.from({length:5},()=>({
  x:Math.random(), y:0.08+Math.random()*.34,
  speed:0.006+Math.random()*.012,
  phase:Math.random()*Math.PI*2,
  size:1+Math.random()*1.8,
  colour:Math.random()>.5?'rgba(120,230,255,.75)':'rgba(255,115,210,.7)'
}));

export const glassDroplets = Array.from({length:42},()=>({
  x:Math.random(), y:Math.random(),
  speed:0.015+Math.random()*.045,
  len:14+Math.random()*42,
  wobble:Math.random()*Math.PI*2,
  alpha:0.08+Math.random()*.18
}));

const billboardGlitches = Array.from({length:4},()=>({
  x:Math.random(), y:0.18+Math.random()*.52,
  w:28+Math.random()*54, h:10+Math.random()*22,
  phase:Math.random()*Math.PI*2,
  colourA:Math.random()>.5?'rgba(0,230,255,.65)':'rgba(255,65,190,.62)',
  colourB:Math.random()>.5?'rgba(255,210,90,.5)':'rgba(180,110,255,.55)'
})); // drawReactiveLighting — hifi warm bloom
let _gradWinEdge      = null; // drawWindowGlass — edge darkening radial
let _gradWinSheen     = null; // drawWindowGlass — diagonal highlight
let _gradWinTop       = null;

function skyPalette() {
  const d = state.timeBlend.day, s = state.timeBlend.sunset, n = state.timeBlend.night;
  const top = mixColor([
    [142, 211, 255, d],
    [208, 122, 171, s],
    [54, 39, 94, n]
  ]);
  const bottom = mixColor([
    [199, 235, 255, d],
    [255, 177, 120, s],
    [18, 12, 35, n]
  ]);
  return { top, bottom };
}

function drawBackgroundFallback() {
  const g = cx.createLinearGradient(0, 0, 0, RH);
  g.addColorStop(0, '#130d22');
  g.addColorStop(0.55, '#10081b');
  g.addColorStop(1, '#050309');
  cx.fillStyle = g;
  cx.fillRect(0, 0, RW, RH);
}

export function drawRoom() {
  if (images.roomBackplate?.complete && images.roomBackplate.naturalWidth) {
    cx.drawImage(images.roomBackplate, 0, 0, RW, RH);
  } else {
    drawBackgroundFallback();
  }
}

function drawHelicopter(x,y,w,h){
  if(!state.helicopterActive) return;
  const hx=x+state.helicopterX*w;
  const hy=y+state.helicopterY*h;
  const tp=timeProfile();
  cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();

  // Searchlight cone
  cx.save();
  cx.translate(hx,hy);
  cx.rotate(state.helicopterAngle);
  const coneLen=h*.55;
  const cone=cx.createLinearGradient(0,0,0,coneLen);
  cone.addColorStop(0,`rgba(255,255,220,${0.18*(tp.night*.8+tp.sunset*.4)})`);
  cone.addColorStop(0.5,`rgba(255,255,200,${0.06*(tp.night*.8+tp.sunset*.4)})`);
  cone.addColorStop(1,'rgba(255,255,200,0)');
  cx.fillStyle=cone;
  cx.beginPath();
  cx.moveTo(-2,0); cx.lineTo(2,0);
  cx.lineTo(coneLen*.35,coneLen); cx.lineTo(-coneLen*.35,coneLen);
  cx.closePath(); cx.fill();
  cx.restore();

  // Body
  cx.fillStyle='rgba(20,15,30,.9)';
  cx.beginPath(); cx.ellipse(hx,hy,8,4,0,0,Math.PI*2); cx.fill();
  // Blinking light
  const blink=Math.sin(state.t*8)>.3?1:0;
  cx.fillStyle=`rgba(255,80,80,${blink*.9})`;
  cx.beginPath(); cx.arc(hx,hy-3,1.5,0,Math.PI*2); cx.fill();
  // Nav light
  cx.fillStyle='rgba(120,220,255,.7)';
  cx.beginPath(); cx.arc(hx+9,hy,1,0,Math.PI*2); cx.fill();

  cx.restore();
}

function drawWindowAnimation(x,y,w,h){
  if(state.winAnim < 0.01) return;
  const a = state.winAnim;
  const ease = a*a*(3-2*a); // smoothstep

  cx.save();
  // Left panel slides left
  const panelW = w * 0.5;
  const slideL = ease * panelW * 0.82;
  const slideR = ease * panelW * 0.82;

  // Draw sliding window panels
  // Left panel
  cx.save();
  cx.beginPath();
  cx.rect(x - slideL, y, panelW, h);
  cx.clip();
  // Window frame
  cx.strokeStyle=`rgba(80,60,120,${0.6*(1-ease*.3)})`;
  cx.lineWidth=3;
  cx.strokeRect(x-slideL+2, y+2, panelW-4, h-4);
  // Glass reflection
  const glassG=cx.createLinearGradient(x-slideL,y,x-slideL+panelW,y+h);
  glassG.addColorStop(0,`rgba(180,200,255,${0.04*(1-ease*.5)})`);
  glassG.addColorStop(0.5,`rgba(255,255,255,${0.02*(1-ease*.5)})`);
  glassG.addColorStop(1,'rgba(180,200,255,0)');
  cx.fillStyle=glassG; cx.fillRect(x-slideL,y,panelW,h);
  cx.restore();

  // Right panel
  cx.save();
  cx.beginPath();
  cx.rect(x+panelW+slideR, y, panelW, h);
  cx.clip();
  cx.strokeStyle=`rgba(80,60,120,${0.6*(1-ease*.3)})`;
  cx.lineWidth=3;
  cx.strokeRect(x+panelW+slideR+2,y+2,panelW-4,h-4);
  const glassG2=cx.createLinearGradient(x+panelW+slideR,y,x+w+slideR,y+h);
  glassG2.addColorStop(0,`rgba(180,200,255,${0.04*(1-ease*.5)})`);
  glassG2.addColorStop(1,'rgba(180,200,255,0)');
  cx.fillStyle=glassG2; cx.fillRect(x+panelW+slideR,y,panelW,h);
  cx.restore();

  cx.restore();
}

function drawRoomReflection(x,y,w,h, alphaMult=1){
  const tp=timeProfile();
  if(tp.night<0.3) return; // only visible at night
  const alpha=tp.night*0.06*alphaMult;
  cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();
  cx.globalCompositeOperation='screen';
  cx.globalAlpha=alpha;
  // Faint warm lamp glow reflected
  const lampG=cx.createRadialGradient(x+w*.14,y+h*.7,0,x+w*.14,y+h*.7,w*.25);
  lampG.addColorStop(0,'rgba(255,200,120,.35)');
  lampG.addColorStop(1,'transparent');
  cx.fillStyle=lampG; cx.fillRect(x,y,w,h);
  // Faint TV glow reflected (when on)
  if(state.tvOn){
    const tvG=cx.createRadialGradient(x+w*.88,y+h*.55,0,x+w*.88,y+h*.55,w*.2);
    tvG.addColorStop(0,'rgba(100,180,255,.3)');
    tvG.addColorStop(1,'transparent');
    cx.fillStyle=tvG; cx.fillRect(x,y,w,h);
  }
  cx.globalCompositeOperation='source-over';
  cx.restore();
}

function drawCondensation(x,y,w,h){
  const glassClosed = 1 - state.winAnim;
  if(glassClosed < 0.05) return;
  if(!(state.weather.rain || state.weather.thunderstorm)) return;

  cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();

  // Fade mask — condensation pools in the bottom 30% only
  const fadeH = h * 0.32;
  const fadeY = y + h - fadeH;
  const fade = cx.createLinearGradient(0, fadeY - h * 0.08, 0, y + h);
  fade.addColorStop(0, 'transparent');
  fade.addColorStop(0.3, `rgba(170,195,230,${glassClosed * 0.06})`);
  fade.addColorStop(1, `rgba(160,190,225,${glassClosed * 0.13})`);
  cx.fillStyle = fade;
  cx.fillRect(x, fadeY - h * 0.08, w, fadeH + h * 0.08);

  // Individual condensation patches — y biased toward bottom
  cx.globalAlpha = glassClosed * 0.7;
  state.condensation.forEach(c => {
    const px = x + c.x * w;
    const py = fadeY + c.y * fadeH * 0.9; // only in bottom band
    const r = c.r * 14;
    const fog = cx.createRadialGradient(px, py, 0, px, py, r);
    fog.addColorStop(0, `rgba(200,218,245,${c.alpha * 0.28})`);
    fog.addColorStop(0.5, `rgba(180,208,238,${c.alpha * 0.10})`);
    fog.addColorStop(1, 'transparent');
    cx.fillStyle = fog;
    cx.fillRect(px - r, py - r, r * 2, r * 2);
  });

  cx.globalAlpha = 1;
  cx.restore();
}

function drawFogBanks(x,y,w,h,horizon){
  const tp=timeProfile();
  if(tp.day>.8) return;
  cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();
  // 3 slow fog layers at different depths
  for(let i=0;i<3;i++){
    const fogY=horizon-h*.05+i*h*.08;
    const drift=(state.t*.006*(i+1))%1;
    const fogA=(0.04+i*.03)*(tp.night*.7+tp.sunset*.5+tp.day*.15);
    const fg=cx.createLinearGradient(0,fogY-20,0,fogY+40);
    fg.addColorStop(0,'transparent');
    fg.addColorStop(0.4,`rgba(${i%2?'120,80,160':'80,100,140'},${fogA})`);
    fg.addColorStop(1,'transparent');
    cx.fillStyle=fg;
    // Offset left/right with drift
    cx.fillRect(x+(drift-.5)*w*.3-20,fogY-20,w*1.3,60);
  }
  cx.restore();
}

function drawMoonArc(x, y, w, h, starA) {
  const s = moonFxSettings;

  // Debug path renders even when moon is invisible
  if (s.showPath) drawMoonPathDebug(cx, x, y, w, h, state.currentMinutes);

  if (!s.enabled) return;
  const moonA = Math.min(starA * 1.4, 1) * s.opacity;
  if (moonA < 0.005) return;

  const { x: mx, y: my } = getMoonPos(state.currentMinutes);
  const r     = layout.moon.w * 0.5 * s.sizeMult;
  const openF = state.winAnim;

  cx.save(); cx.beginPath(); cx.rect(x, y, w, h); cx.clip();

  // Soft atmospheric glow — reduced when window closed (glass diffuses it)
  const glowA = s.glow * moonA * (0.70 + 0.30 * openF);
  if (glowA > 0.003) {
    const haloR = r * 2.8;
    const halo  = cx.createRadialGradient(mx, my, r * 0.4, mx, my, haloR);
    halo.addColorStop(0, `rgba(200,215,240,${glowA.toFixed(3)})`);
    halo.addColorStop(1, 'transparent');
    cx.fillStyle = halo;
    cx.fillRect(mx - haloR, my - haloR, haloR * 2, haloR * 2);
  }

  // Moon asset — screen blend; slightly clearer when window open
  const imgAlpha = moonA * (0.88 + 0.12 * openF);
  const img = images.moon;
  if (img && img.complete && img.naturalWidth) {
    cx.globalCompositeOperation = 'screen';
    cx.globalAlpha = imgAlpha;
    // v3.1: tonight's real phase when enabled (cached sprite)
    const m = cx.getTransform();
    const phased = getPhasedMoon(img, r * 2 * m.a);
    cx.drawImage(phased || img, mx - r, my - r, r * 2, r * 2);
    cx.globalAlpha = 1;
  } else {
    cx.fillStyle = `rgba(220,225,210,${(imgAlpha * 0.95).toFixed(3)})`;
    cx.beginPath(); cx.arc(mx, my, r, 0, Math.PI * 2); cx.fill();
  }

  cx.globalCompositeOperation = 'source-over';
  cx.restore();
}

export function drawWindowView(dt) {
  const {x,y,w,h} = layout.win;
  const horizon = y + h*.72;
  const px = state.parallaxX; // -1..1

  const _winAnim   = state.winAnim;
  const _atmMult   = getAtmMult(_winAnim);
  const _refMult   = getRefMult(_winAnim);
  const _depthMult = getDepthMult(_winAnim);
  const _glassMult = getGlassMult(_winAnim);

  cx.save();
  cx.beginPath();
  cx.rect(x, y, w, h);
  cx.clip();

  // Sky
  drawBlendedWindowSky(x,y,w,h,horizon);

  // Stars + moon drawn BEFORE city PNG so they show through transparent roofline gaps
  const tp = timeProfile();
  const starA = clamp(tp.night-.1,.0,1)*clamp(1-tp.day*2,0,1);
  if(starA>.01){
    cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();
    stars.forEach(s=>{
      const sx=x+s.x*w + px*8, sy=y+s.y*(horizon-y);
      if(sx<x||sx>x+w||sy<y||sy>horizon) return;
      const twinkle=.72+.28*Math.sin(state.t*s.twinkleRate+s.twinkle);
      const alpha=s.a*starA*twinkle;
      cx.fillStyle=`rgba(235,240,255,${alpha})`;
      cx.beginPath(); cx.arc(sx,sy,s.r,0,Math.PI*2); cx.fill();
    });
    cx.restore();
  }
  drawMoonArc(x, y, w, h, starA);

  // Searchlights sweep the sky behind the towers (Settings → Effects)
  drawSearchlights(cx,x,y,w,h);

  // City PNG asset — drawn over sky, stars show through transparent roofline
  drawCityAsset(x,y,w,h);
  if (!cityDiag.noAtmosphere) { cx.save(); cx.globalAlpha=_atmMult; drawCityTimeAtmosphere(x,y,w,h,horizon); cx.restore(); }
  drawNeonLife(x,y,w,h);
  drawDroneLights(x,y,w,h);
  drawTowerBeacons(cx);
  drawFlyingCars(cx,x,y,w,h,dt);

  // City FX — window lights + billboard overlays (behind glass/rain)
  drawCityWindowLights(cx, state.t);
  drawAnimatedCityBillboards(cx, state.t, getCityFxNightFactor());

  // Elevated highway
  const roadY = y+h-16;
  cx.fillStyle='rgba(10,6,20,.94)'; cx.fillRect(x,roadY,w,10);
  cx.fillStyle='rgba(255,255,100,.06)'; cx.fillRect(x,roadY+5,w,1);

  // Traffic
  traffic.forEach(t=>{
    t.x=(t.x+t.spd*.001*t.dir+1)%1;
    const laneOff=t.lane?1:3;
    const tx=x+t.x*w;
    for(let i=0;i<t.tail;i++){
      const ttx=tx-i*t.dir*1.8;
      if(ttx<x||ttx>x+w)continue;
      cx.globalAlpha=(1-i/t.tail)*.75;
      cx.fillStyle=t.col;
      cx.fillRect(ttx,roadY+laneOff,1.5,1.5);
    }
    cx.globalAlpha=1;
  });

  // Ground
  const grd=cx.createLinearGradient(0,roadY+10,0,y+h);
  grd.addColorStop(0,'rgba(14,6,28,.95)'); grd.addColorStop(1,'rgba(8,3,16,1)');
  cx.fillStyle=grd; cx.fillRect(x,roadY+10,w,y+h-roadY-10);

  // Wet street reflections
  cx.save(); cx.globalAlpha=.18;
  const refG=cx.createLinearGradient(x+w*.2,roadY+10,x+w*.8,y+h);
  refG.addColorStop(0,'rgba(200,20,255,.4)');
  refG.addColorStop(.5,'rgba(100,80,255,.2)');
  refG.addColorStop(1,'rgba(255,30,180,.3)');
  cx.fillStyle=refG;
  cx.fillRect(x,roadY+10,w,y+h-roadY-10);
  cx.restore();

  // Steam from street vents
  drawVentSteam(cx,x,y,w,h,dt);

  // Rain — layered depth system
  if(!cityDiag.noAtmosphere && (state.weather.rain || state.weather.thunderstorm)) drawRain(x,y,w,h);

  // Snow
  if(!cityDiag.noAtmosphere && state.weather.snow) drawSnow(x,y,w,h);

  // Lightning flash
  if(!cityDiag.noAtmosphere && state.weather.thunderstorm){
    const pulse=.5+.5*Math.sin(state.t*12);
    if(pulse>.8){ cx.fillStyle=`rgba(220,235,255,${(pulse-.8)*1.8})`; cx.fillRect(x,y,w,h); }
  }

  // Glass reflections
  if (!cityDiag.noAtmosphere) {
    cx.save(); cx.globalAlpha=0.07*_glassMult;
    for(let i=0;i<7;i++){
      const gx=x+38+i*50;
      const gg=cx.createLinearGradient(gx,y,gx+12,y+h);
      gg.addColorStop(0,'rgba(255,200,255,.6)');
      gg.addColorStop(.5,'rgba(200,180,255,.3)');
      gg.addColorStop(1,'transparent');
      cx.fillStyle=gg; cx.fillRect(gx,y,2,h);
    }
    cx.restore();
  }

  // Fog banks between building layers
  if (!cityDiag.noAtmosphere) { cx.save(); cx.globalAlpha=_atmMult; drawFogBanks(x,y,w,h,horizon); cx.restore(); }

  // Helicopter with searchlight
  drawHelicopter(x,y,w,h);

  // Lightning full-scene flash
  if(!cityDiag.noAtmosphere && state.lightningFlash>0.01){
    cx.save();
    cx.fillStyle=`rgba(220,235,255,${state.lightningFlash*.85})`;
    cx.fillRect(x,y,w,h);
    cx.restore();
  }

  // Room reflection in glass at night
  if (!cityDiag.noAtmosphere) drawRoomReflection(x,y,w,h,_refMult);

  // Glass pane — visible when closed, fades as window opens
  if (!cityDiag.noAtmosphere) drawWindowGlass(x,y,w,h);

  // Glass rain droplets
  if (!cityDiag.noAtmosphere) drawGlassRainLayer(x,y,w,h);

  // Larger drops running down the glass, refracting the view
  if (!cityDiag.noAtmosphere) drawRunningDrops(cx,x,y,w,h,dt);

  // Condensation patches when window open
  if (!cityDiag.noAtmosphere) drawCondensation(x,y,w,h);

  // Depth grade
  if (!cityDiag.noAtmosphere) drawCityDepthGrade(x,y,w,h,horizon,_depthMult);

  // Skyline clarity contrast punch (open window only)
  drawSkylineClarityPass(cx,x,y,w,h,_winAnim);

  // Debug: atmosphere influence distribution tint
  drawAtmosphereInfluence(cx,x,y,w,h,_winAnim);

  // Rain bouncing off the sill (the hi-fi cabinet hides most of it, as it should)
  drawSillSplashes(cx,x,y,w,h,dt);

  // Focus depth blur + city sample for floor reflections
  drawWindowEndFx(cx,x,y,w,h,dt);

  // Window open/close animation overlay
  drawWindowAnimation(x,y,w,h);

  // City FX debug outlines — drawn last so they overlay everything in the window
  drawCityFxDebugOverlay(cx);

  cx.restore();
  cx.restore();
}

function drawBlendedWindowSky(x,y,w,h,horizon){
  const tp=timeProfile();
  cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();
  const top=mixRGB3([92,136,172],[80,44,80],[1,0,8]);
  const mid=mixRGB3([140,176,196],[182,96,88],[18,5,48]);
  const hor=mixRGB3([188,202,198],[245,138,78],[64,12,96]);
  const low=mixRGB3([88,106,118],[112,58,72],[8,3,18]);
  const g=cx.createLinearGradient(x,y,x,y+h);
  g.addColorStop(0,rgbaFromRGB(top,1));
  g.addColorStop(.45,rgbaFromRGB(mid,1));
  g.addColorStop(.70,rgbaFromRGB(hor,1));
  g.addColorStop(1,rgbaFromRGB(low,1));
  cx.fillStyle=g; cx.fillRect(x,y,w,h);
  if(tp.night>.01){
    const ng=cx.createRadialGradient(x+w*.5,horizon,0,x+w*.5,horizon,w*.65);
    ng.addColorStop(0,`rgba(210,18,255,${(.22*tp.night).toFixed(3)})`);
    ng.addColorStop(.25,`rgba(160,10,200,${(.10*tp.night).toFixed(3)})`);
    ng.addColorStop(.62,`rgba(80,10,160,${(.05*tp.night).toFixed(3)})`);
    ng.addColorStop(1,'transparent');
    cx.globalCompositeOperation='screen';
    cx.fillStyle=ng; cx.fillRect(x,y,w,h);
    // Aurora-style horizon pulse
    const auroraPhase=state.t*.08;
    const auroraA=(.04+.02*Math.sin(auroraPhase))*tp.night;
    const aurora=cx.createLinearGradient(x,horizon-h*.12,x,horizon+h*.08);
    aurora.addColorStop(0,'transparent');
    aurora.addColorStop(0.3,`rgba(${100+50*Math.sin(auroraPhase)},${20+10*Math.cos(auroraPhase)},${200+55*Math.sin(auroraPhase*.7)},${auroraA})`);
    aurora.addColorStop(0.7,`rgba(180,20,255,${auroraA*.6})`);
    aurora.addColorStop(1,'transparent');
    cx.fillStyle=aurora; cx.fillRect(x,y,w,h);
    cx.globalCompositeOperation='source-over';
  }
  cx.restore();
}

function drawCityAsset(x, y, w, h) {
  const img = images.cityNight;
  if (!img || !img.complete || !img.naturalWidth) return;

  const iw = img.naturalWidth;
  const ih = img.naturalHeight;

  // Cover-fit base: source dimensions that exactly fill the dest window at 1:1
  const coverScale = Math.max(w / iw, h / ih);
  const baseSw = w / coverScale;   // always ≤ iw
  const baseSh = h / coverScale;   // always ≤ ih

  // Request ~6% more source pixels so buildings appear slightly smaller in the window.
  // Clamp uniformly so neither axis exceeds the image bounds — maintains sw/sh = w/h,
  // no distortion. If the image has no extra headroom, fit→1 and we land at cover-fit.
  const rawSw = baseSw / 0.94;
  const rawSh = baseSh / 0.94;
  const fit   = Math.min(iw / rawSw, ih / rawSh, 1);
  const sw    = rawSw * fit;
  const sh    = rawSh * fit;

  // Shift the source crop leftward (city content appears shifted right in dest) so the
  // leftmost tower is no longer at the crop edge. parallaxX converts dest pixels to source.
  const biasSrcPx   = w * 0.07 * (sw / w);   // 7 % of dest width expressed in source pixels
  const parallaxSrc = state.parallaxX * 6 * (sw / w);
  const sx = Math.max(0, Math.min(iw - sw, (iw - sw) * 0.5 - biasSrcPx + parallaxSrc));
  const sy = Math.max(0, Math.min(ih - sh, (ih - sh) * 0.5));

  // Diagnostic: pixel-snap destination rect to integer coords to eliminate sub-pixel blur
  const dx = cityDiag.pixelSnap ? Math.round(x) : x;
  const dy = cityDiag.pixelSnap ? Math.round(y) : y;
  const dw = cityDiag.pixelSnap ? Math.round(w) : w;
  const dh = cityDiag.pixelSnap ? Math.round(h) : h;

  cx.save();
  cx.imageSmoothingEnabled = true;
  cx.imageSmoothingQuality = 'high';
  cx.beginPath(); cx.rect(dx, dy, dw, dh); cx.clip();
  cx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  cx.restore();
}

// ── City sharpness diagnostics ────────────────────────────────────────────────

export function logCityRenderData() {
  const img = images.cityNight;
  if (!img || !img.complete || !img.naturalWidth) {
    console.warn('[CityDebug] cityNight image not loaded');
    return;
  }
  const { x: drawX, y: drawY, w: drawW, h: drawH } = layout.win;
  console.table({
    naturalWidth:       img.naturalWidth,
    naturalHeight:      img.naturalHeight,
    drawX,
    drawY,
    drawW,
    drawH,
    canvasWidth:        canvas.width,
    canvasHeight:       canvas.height,
    cssWidth:           canvas.clientWidth,
    cssHeight:          canvas.clientHeight,
    dpr:                window.devicePixelRatio,
    browserZoomApprox:  window.outerWidth / window.innerWidth,
  });
}

export function checkCssScaling() {
  const dpr = window.devicePixelRatio || 1;
  const expectedW = Math.round(canvas.clientWidth  * dpr);
  const expectedH = Math.round(canvas.clientHeight * dpr);
  console.log('[CityDebug] CSS scaling check');
  console.log('  canvas buffer :', canvas.width,        '×', canvas.height);
  console.log('  canvas CSS    :', canvas.clientWidth,  '×', canvas.clientHeight);
  console.log('  DPR           :', dpr);
  console.log('  expected buf  :', expectedW,            '×', expectedH);
  const wOk = canvas.width  === expectedW;
  const hOk = canvas.height === expectedH;
  if (!wOk || !hOk) {
    console.warn(`  ⚠ MISMATCH  buffer ${canvas.width}×${canvas.height} ≠ expected ${expectedW}×${expectedH}`);
  } else {
    console.log('  ✓ canvas buffer matches clientSize × DPR');
  }
}

// Draws the city PNG directly to visibleCtx, bypassing rcx and all post-process passes.
// Destination rect uses the same transform logic as drawCityAsset so the city
// appears in exactly the same place and size.
export function drawCityDirect() {
  const img = images.cityNight;
  if (!img || !img.complete || !img.naturalWidth) return;

  const { x, y, w, h } = layout.win;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const coverScale = Math.max(w / iw, h / ih);
  const baseSw = w / coverScale;
  const baseSh = h / coverScale;
  const rawSw = baseSw / 0.94;
  const rawSh = baseSh / 0.94;
  const fit   = Math.min(iw / rawSw, ih / rawSh, 1);
  const sw    = rawSw * fit;
  const sh    = rawSh * fit;
  const biasSrcPx   = w * 0.07 * (sw / w);
  const parallaxSrc = state.parallaxX * 6 * (sw / w);
  const srcX = Math.max(0, Math.min(iw - sw, (iw - sw) * 0.5 - biasSrcPx + parallaxSrc));
  const srcY = Math.max(0, Math.min(ih - sh, (ih - sh) * 0.5));

  // Map logical 1920×1080 coords to the DPR-sized canvas buffer
  visibleCtx.save();
  visibleCtx.setTransform(canvas.width / RW, 0, 0, canvas.height / RH, 0, 0);
  visibleCtx.clearRect(0, 0, RW, RH);
  visibleCtx.imageSmoothingEnabled = true;
  visibleCtx.imageSmoothingQuality = 'high';
  visibleCtx.beginPath();
  visibleCtx.rect(x, y, w, h);
  visibleCtx.clip();
  visibleCtx.drawImage(img, srcX, srcY, sw, sh, x, y, w, h);
  visibleCtx.restore();
}

function drawMegaCityBackdrop(x,y,w,h,horizon){
  cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();
  const towers=[
    {px:.08,bw:.07,bh:.58,c:'#070513',top:'spire',neon:'#00e5ff'},
    {px:.19,bw:.10,bh:.48,c:'#0b0718',top:'flat',neon:'#ff40b8'},
    {px:.34,bw:.06,bh:.66,c:'#080615',top:'antenna',neon:'#d081ff'},
    {px:.56,bw:.12,bh:.54,c:'#0b071b',top:'bridge',neon:'#ffab40'},
    {px:.74,bw:.08,bh:.62,c:'#090616',top:'spire',neon:'#70f0ff'},
    {px:.89,bw:.11,bh:.44,c:'#0e081c',top:'flat',neon:'#ff4081'},
  ];
  towers.forEach((t,i)=>{
    const bx=x+t.px*w, bw=t.bw*w, bh=t.bh*h, by=y+h-10-bh;
    const tg=cx.createLinearGradient(bx,by,bx+bw,by+bh);
    tg.addColorStop(0,t.c); tg.addColorStop(.55,'#120820'); tg.addColorStop(1,'#05030b');
    cx.fillStyle=tg; rr(cx,bx,by,bw,bh,3); cx.fill();
    cx.fillStyle='rgba(255,255,255,.035)'; cx.fillRect(bx+2,by,bw*.18,bh);
    for(let yy=by+10;yy<by+bh-6;yy+=12){
      for(let xx=bx+6;xx<bx+bw-4;xx+=10){
        const flick=.55+.45*Math.sin(state.t*.7+i+xx*.02+yy*.03);
        if(((xx+yy+i*13)|0)%4!==0){
          cx.fillStyle=((xx+i)%3===0)?`rgba(140,225,255,${.22*flick})`:`rgba(255,180,230,${.18*flick})`;
          cx.fillRect(xx,yy,2,2);
        }
      }
    }
    cx.strokeStyle=t.neon; cx.globalAlpha=.55+.25*Math.sin(state.t*1.4+i); cx.lineWidth=1;
    if(t.top==='spire'){
      cx.beginPath(); cx.moveTo(bx+bw*.5,by); cx.lineTo(bx+bw*.5,by-26); cx.stroke();
      cx.beginPath(); cx.arc(bx+bw*.5,by-28,2,0,Math.PI*2); cx.fillStyle=t.neon; cx.fill();
    } else if(t.top==='antenna'){
      for(let a=-1;a<=1;a++){cx.beginPath();cx.moveTo(bx+bw*(.5+a*.18),by);cx.lineTo(bx+bw*(.5+a*.18),by-18-a*5);cx.stroke();}
    } else if(t.top==='bridge'){
      cx.beginPath(); cx.moveTo(bx+bw*.15,by+18); cx.lineTo(bx+bw*.85,by+6); cx.stroke();
    } else {
      cx.fillStyle=t.neon; cx.fillRect(bx+bw*.18,by+8,bw*.64,2);
    }
    cx.globalAlpha=1;
  });
  cx.restore();
}

function drawCityTimeAtmosphere(x,y,w,h,horizon){
  const tp=timeProfile();
  cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();
  if(tp.night>.01){
    cx.globalCompositeOperation='screen';
    const nightFog=cx.createLinearGradient(x,horizon,x,y+h);
    nightFog.addColorStop(0,`rgba(80,10,140,${(.04*tp.night).toFixed(3)})`);
    nightFog.addColorStop(1,`rgba(40,5,80,${(.04*tp.night).toFixed(3)})`);
    cx.fillStyle=nightFog; cx.fillRect(x,y,w,h);
  }
  cx.globalCompositeOperation='source-over';
  cx.restore();
}

// Neon strip positions matched to the city-night.png asset.
// Each entry: x (0-1 across window), yTop, yBot (0-1 down window),
// r,g,b of the neon colour, and a unique phase offset.
export const NEON_ANCHORS = [
  { x:0.159, yt:0.075, yb:0.13, r: 53, g:182, b:236, ph:0.00 }, // sloping roof
  { x:0.282, yt:0.35, yb:0.42, r: 68, g:164, b:234, ph:1.10 }, // left screen
  { x:0.445, yt:0.30, yb:0.44, r:221, g: 44, b:137, ph:1.70 }, // vertical sign
  { x:0.652, yt:0.42, yb:0.50, r: 40, g:180, b:203, ph:0.40 }, // fish
  { x:0.831, yt:0.45, yb:0.61, r: 36, g:171, b:229, ph:1.90 }, // glass strip
  { x:0.715, yt:0.72, yb:0.79, r:147, g:109, b:204, ph:3.10 }, // wide screen
];

function drawNeonLife(x, y, w, h) {
  const tp = timeProfile();
  const intensity = 0.12 + tp.sunset * 0.18 + tp.night * 0.55;
  if (intensity < 0.05) return;

  cx.save();
  cx.beginPath(); cx.rect(x, y, w, h); cx.clip();
  cx.globalCompositeOperation = 'lighter';

  NEON_ANCHORS.forEach(n => {
    const t = state.t;
    const breathe = 0.55 + 0.35 * Math.sin(t * 0.38 + n.ph)
                       + 0.10 * Math.sin(t * 1.12 + n.ph * 1.7);
    const flicker = Math.sin(t * 7.4 + n.ph) > 0.91
      ? 0.3 + Math.random() * 0.4
      : 1.0;
    const alpha = breathe * flicker * intensity;

    const nx  = x + n.x * w;
    const ny1 = y + n.yt * h;
    const ny2 = y + n.yb * h;
    const midY = (ny1 + ny2) / 2;
    const stripH = ny2 - ny1;

    const g = cx.createRadialGradient(nx, midY, 0, nx, midY, stripH * 0.55);
    g.addColorStop(0,   `rgba(${n.r},${n.g},${n.b},${(alpha * 0.18).toFixed(3)})`);
    g.addColorStop(0.4, `rgba(${n.r},${n.g},${n.b},${(alpha * 0.07).toFixed(3)})`);
    g.addColorStop(1,   'rgba(0,0,0,0)');
    cx.fillStyle = g;
    cx.fillRect(nx - stripH * 0.55, ny1, stripH * 1.1, stripH);

    const core = cx.createLinearGradient(nx - 8, ny1, nx + 8, ny1);
    core.addColorStop(0,   'rgba(0,0,0,0)');
    core.addColorStop(0.5, `rgba(${n.r},${n.g},${n.b},${(alpha * 0.22).toFixed(3)})`);
    core.addColorStop(1,   'rgba(0,0,0,0)');
    cx.fillStyle = core;
    cx.fillRect(nx - 8, ny1, 16, stripH);
  });

  cx.globalAlpha = 1;
  cx.globalCompositeOperation = 'source-over';
  cx.restore();
}

function drawDroneLights(x, y, w, h) {
  const tp = timeProfile();
  const neon = 0.18 + tp.sunset * 0.45 + tp.night * 1.0;
  cx.save(); cx.beginPath(); cx.rect(x, y, w, h); cx.clip();
  droneLights.forEach(d => {
    const dx = x + d.x * w, dy = y + d.y * h + Math.sin(state.t * 0.7 + d.phase) * 4;
    cx.save(); cx.globalCompositeOperation = 'lighter';
    const blink = 0.45 + Math.max(0, Math.sin(state.t * 3.2 + d.phase)) * 0.55;
    cx.fillStyle = d.colour; cx.globalAlpha = blink * (0.3 + 0.7 * neon);
    cx.beginPath(); cx.arc(dx, dy, d.size, 0, Math.PI * 2); cx.fill();
    cx.globalAlpha *= 0.22; cx.fillRect(dx - 18, dy, 36, 1);
    cx.restore();
  });
  cx.restore();
}

function drawSnow(x, y, w, h) {
  const tp = timeProfile();
  cx.save();
  cx.beginPath(); cx.rect(x, y, w, h); cx.clip();

  const nr = Math.round(228 + tp.sunset * 12);
  const ng = Math.round(238 + tp.sunset * 8);
  const col = `${nr},${ng},255`;

  const glows = [0, 3, 7];
  snowFlakes.forEach((layer, li) => {
    cx.save();
    cx.shadowColor = `rgba(${col},0.85)`;
    cx.shadowBlur  = glows[li];
    cx.fillStyle   = `rgba(${col},1)`;
    layer.forEach(f => {
      const fx = x + f.x * w + Math.sin(state.t * f.phaseSpd + f.phase) * f.wobble * w;
      const fy = y + f.y * h;
      if (fy < y - 4 || fy > y + h + 4) return;
      cx.globalAlpha = f.alpha;
      cx.beginPath();
      cx.arc(fx, fy, f.r, 0, Math.PI * 2);
      cx.fill();
    });
    cx.restore();
  });

  // Soft snow drift at the sill
  const driftA = 0.10 + tp.night * 0.07;
  const drift = cx.createLinearGradient(0, y + h * 0.88, 0, y + h);
  drift.addColorStop(0, 'transparent');
  drift.addColorStop(0.6, `rgba(${col},${driftA * 0.5})`);
  drift.addColorStop(1,   `rgba(${col},${driftA})`);
  cx.globalAlpha = 1;
  cx.fillStyle = drift;
  cx.fillRect(x, y + h * 0.88, w, h * 0.12);

  cx.restore();
}

function drawWindowGlass(x,y,w,h){
  const glassClosed = 1 - state.winAnim;
  if(glassClosed < 0.01) return;

  cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();

  // Base glass tint — cool blue-grey transparency
  cx.globalAlpha = glassClosed * 0.13;
  cx.fillStyle = 'rgba(160,190,230,1)';
  cx.fillRect(x,y,w,h);

  // Subtle darkening toward edges (glass thickness effect)
  cx.globalAlpha = glassClosed * 0.10;
  if (!_gradWinEdge) {
    _gradWinEdge = cx.createRadialGradient(x+w*.5,y+h*.5,h*.2,x+w*.5,y+h*.5,h*.8);
    _gradWinEdge.addColorStop(0,'transparent');
    _gradWinEdge.addColorStop(1,'rgba(10,8,24,1)');
  }
  cx.fillStyle = _gradWinEdge; cx.fillRect(x,y,w,h);

  // Diagonal highlight — light catching the pane
  cx.globalAlpha = glassClosed * 0.06;
  if (!_gradWinSheen) {
    _gradWinSheen = cx.createLinearGradient(x,y,x+w*.6,y+h);
    _gradWinSheen.addColorStop(0,'rgba(255,255,255,1)');
    _gradWinSheen.addColorStop(0.4,'rgba(200,220,255,0.4)');
    _gradWinSheen.addColorStop(1,'transparent');
  }
  cx.fillStyle = _gradWinSheen; cx.fillRect(x,y,w,h);

  // Thin bright edge along top — reflected ceiling neon
  cx.globalAlpha = glassClosed * 0.18;
  if (!_gradWinTop) {
    _gradWinTop = cx.createLinearGradient(x,y,x,y+h*.06);
    _gradWinTop.addColorStop(0,'rgba(180,120,255,0.9)');
    _gradWinTop.addColorStop(1,'transparent');
  }
  cx.fillStyle = _gradWinTop; cx.fillRect(x,y,w,h*.06);

  cx.globalAlpha=1;
  cx.restore();
}

function drawRain(x, y, w, h) {
  cx.save();
  cx.beginPath(); cx.rect(x, y, w, h); cx.clip();

  const storm = state.weather.thunderstorm;
  const intensityMul = storm ? 1.35 : 1.0;
  const windAngle = windX + Math.sin(state.t * 0.11) * 0.022;

  const nearGrads = new Map(); // v3.1: keyed by rounded drop length, reused via translate
  rainLayers.forEach((layer, li) => {
    const lineW = li === 0 ? 0.55 : li === 1 ? 0.85 : 1.1;
    // Precompute colour string once per layer to avoid repeated array-to-string coercion
    const colStr = li === 0 ? '170,205,245' : li === 1 ? '190,220,255' : '220,235,255';

    cx.lineWidth = lineW;
    cx.globalAlpha = 1;

    layer.forEach(d => {
      const px = x + d.x * w;
      const py = y + d.y * h;
      const ex = px + windAngle * d.len * 3;
      const ey = py + d.len;
      if (py > y + h + 10 || py < y - d.len) return;

      const alpha = d.alpha * intensityMul;

      if (li < 2) {
        // Far/mid layers: solid stroke — gradient is imperceptible at ≤0.85 px width
        cx.strokeStyle = `rgba(${colStr},${alpha * 0.55})`;
        cx.beginPath();
        cx.moveTo(px, py);
        cx.lineTo(ex, ey);
        cx.stroke();
      } else {
        // Near layer: bright-core / fading-tail gradient. Built once per drop
        // length in drop-local space; per-drop alpha goes through globalAlpha.
        const lk = Math.round(d.len);
        let g = nearGrads.get(lk);
        if (!g) {
          g = cx.createLinearGradient(0, 0, windAngle * lk * 3, lk);
          g.addColorStop(0,   `rgba(${colStr},0.10)`);
          g.addColorStop(0.2, `rgba(${colStr},0.85)`);
          g.addColorStop(0.6, `rgba(${colStr},0.55)`);
          g.addColorStop(1,   `rgba(${colStr},0)`);
          nearGrads.set(lk, g);
        }
        cx.globalAlpha = Math.min(1, alpha);
        cx.strokeStyle = g;
        cx.translate(px, py);
        cx.beginPath();
        cx.moveTo(0, 0);
        cx.lineTo(ex - px, ey - py);
        cx.stroke();
        cx.translate(-px, -py);
        cx.globalAlpha = 1;
      }

      // Tiny splash at bottom of near-layer drops that hit the sill
      if (li === 2 && py + d.len > y + h * 0.92 && py + d.len < y + h + 4) {
        cx.globalAlpha = alpha * 0.4;
        cx.strokeStyle = `rgba(${colStr},1)`;
        cx.lineWidth = 0.6;
        for (let s = 0; s < 3; s++) {
          const ang = -Math.PI * 0.15 + s * Math.PI * 0.15;
          cx.beginPath();
          cx.moveTo(ex, ey);
          cx.lineTo(ex + Math.cos(ang) * 4, ey + Math.sin(ang) * 3);
          cx.stroke();
        }
        cx.globalAlpha = 1;
        cx.lineWidth = lineW;
      }
    });
  });

  cx.globalAlpha = 1;
  cx.restore();
}

function drawGlassRainLayer(x,y,w,h){
  if(!(state.weather.rain||state.weather.thunderstorm)) return;
  const glassClosed = 1 - state.winAnim;
  if(glassClosed < 0.05) return; // no glass to stick to when open
  cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();
  // Solid stroke per droplet — gradient fade is invisible at this scale/opacity
  cx.strokeStyle = 'rgba(195,220,255,0.9)';
  cx.lineWidth = 1;
  glassDroplets.forEach(d => {
    const px = x + d.x * w + Math.sin(state.t * 0.8 + d.wobble) * 2;
    const py = y + d.y * h;
    const len = d.len * (state.weather.thunderstorm ? 1.25 : 1);
    cx.globalAlpha = glassClosed * d.alpha * 0.75;
    cx.beginPath(); cx.moveTo(px, py);
    cx.quadraticCurveTo(px + Math.sin(d.wobble) * 2, py + len * 0.45, px - 2, py + len);
    cx.stroke();
  });
  cx.globalAlpha = 1;
  cx.restore();
}

function drawCityDepthGrade(x,y,w,h,horizon, bloomMult=1){
  const tp=timeProfile();
  cx.save(); cx.beginPath(); cx.rect(x,y,w,h); cx.clip();
  const base=cx.createLinearGradient(0,horizon-h*.18,0,y+h);
  base.addColorStop(0,'rgba(255,255,255,0)');
  base.addColorStop(0.55,`rgba(120,70,160,${0.06+tp.sunset*.06+tp.night*.12})`);
  base.addColorStop(1,`rgba(8,4,18,${0.22+tp.night*.18})`);
  cx.fillStyle=base; cx.fillRect(x,y,w,h);
  cx.globalCompositeOperation='screen';
  cx.globalAlpha=bloomMult;
  const bloom=cx.createRadialGradient(x+w*.5,horizon+h*.1,0,x+w*.5,horizon+h*.1,w*.7);
  bloom.addColorStop(0,`rgba(150,60,218,${0.04*tp.night+0.05*tp.sunset})`);
  bloom.addColorStop(0.45,`rgba(80,180,255,${0.04*tp.night+0.03*tp.sunset})`);
  bloom.addColorStop(1,'transparent');
  cx.fillStyle=bloom; cx.fillRect(x,y,w,h);
  cx.globalCompositeOperation='source-over';
  cx.restore();
}

export function drawForegroundFrame() {
  const t = state.t;
  const pulse = 0.94 + Math.sin(t * 1.4) * 0.06;

  const { x, y, w, h } = layout.win;
  const left = x;
  const right = x + w;
  const top = y;
  const bottom = y + h;

  const sideOffset = 10;
  const sideBloomW = 9;
  const sideCoreW = 2;
  const topGlowH = 12;
  const sillH = 3;

  function drawSideLight(xPos) {
    const y0 = top - 2;
    const lightH = h + 4;
    cx.save();

    const bloom = cx.createLinearGradient(xPos - sideBloomW, 0, xPos + sideBloomW, 0);
    bloom.addColorStop(0, 'rgba(255,255,255,0)');
    bloom.addColorStop(0.25, `rgba(170,90,255,${0.10 * pulse})`);
    bloom.addColorStop(0.5, `rgba(215,145,255,${0.18 * pulse})`);
    bloom.addColorStop(0.75, `rgba(170,90,255,${0.10 * pulse})`);
    bloom.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = bloom;
    cx.fillRect(xPos - sideBloomW, y0, sideBloomW * 2, lightH);

    cx.globalCompositeOperation = 'screen';
    cx.fillStyle = `rgba(205,140,255,${0.22 * pulse})`;
    cx.fillRect(xPos - sideCoreW / 2, y0, sideCoreW, lightH);

    const vg = cx.createLinearGradient(0, y0, 0, y0 + lightH);
    vg.addColorStop(0, 'rgba(255,255,255,0)');
    vg.addColorStop(0.08, `rgba(255,255,255,${0.65 * pulse})`);
    vg.addColorStop(0.5, `rgba(255,255,255,${1.0 * pulse})`);
    vg.addColorStop(0.92, `rgba(255,255,255,${0.65 * pulse})`);
    vg.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = vg;
    cx.globalAlpha = 0.18 * pulse;
    cx.fillRect(xPos, y0, 1, lightH);

    cx.restore();
  }

  drawSideLight(left - sideOffset);
  drawSideLight(right + sideOffset);

  cx.save();
  const tg = cx.createLinearGradient(0, top - topGlowH / 2, 0, top + topGlowH);
  tg.addColorStop(0, 'rgba(255,255,255,0)');
  tg.addColorStop(0.45, `rgba(190,95,255,${0.18 * pulse})`);
  tg.addColorStop(0.75, `rgba(235,165,255,${0.28 * pulse})`);
  tg.addColorStop(1, 'rgba(255,255,255,0)');
  cx.fillStyle = tg;
  cx.fillRect(left, top - topGlowH / 2, w, topGlowH);
  cx.restore();

  cx.save();
  const bg = cx.createLinearGradient(0, bottom - sillH, 0, bottom + sillH);
  bg.addColorStop(0, 'rgba(255,255,255,0)');
  bg.addColorStop(0.5, `rgba(190,100,255,${0.22 * pulse})`);
  bg.addColorStop(1, 'rgba(255,255,255,0)');
  cx.fillStyle = bg;
  cx.fillRect(left, bottom - sillH / 2, w, sillH);
  cx.restore();
}

// Miniature scrolling city silhouette — used by TV screen channels 1 & 3.
// Args: x,y,w,h  bounding rect | offset  horizontal scroll (px) | heightScale  0‥1
//       hMult  building height multiplier | alpha | col  fill colour
function drawCityLayer(x, y, w, h, offset, heightScale, hMult, alpha, col) {
  cx.save();
  cx.beginPath(); cx.rect(x, y, w, h); cx.clip();
  cx.globalAlpha = alpha;
  cx.fillStyle = col;
  // deterministic building widths & heights from integer index
  const tileW = 14 * heightScale + 6;
  const totalTiles = Math.ceil(w / tileW) + 2;
  const scroll = offset % (totalTiles * tileW);
  for (let i = -1; i < totalTiles; i++) {
    const idx = ((i * 2654435761) >>> 0) & 0xFF; // cheap hash
    const bh  = (idx / 255) * hMult * h + h * 0.08;
    const bw  = tileW * (0.55 + (((idx * 6364136223) >>> 0) & 0xFF) / 510);
    const bx  = x + i * tileW - scroll;
    cx.fillRect(bx, y + h - bh, bw - 1, bh);
    // tiny window dots on taller buildings
    if (bh > h * 0.35 && alpha > 0.4) {
      cx.save();
      cx.globalAlpha = alpha * 0.55;
      cx.fillStyle = idx % 3 === 0 ? 'rgba(140,220,255,.9)' : 'rgba(255,200,140,.9)';
      for (let wy = y + h - bh + 4; wy < y + h - 6; wy += 5) {
        for (let wx = bx + 2; wx < bx + bw - 3; wx += 5) {
          if (((wx + wy) | 0) % 7 !== 0) cx.fillRect(wx, wy, 1.5, 1.5);
        }
      }
      cx.restore();
    }
  }
  cx.restore();
}

// ── SNOW SYSTEM ───────────────────────────────────────
function makeSnowLayer(count, vyMin, vyMax, rMin, rMax, aMin, aMax, wobble) {
  return Array.from({length: count}, () => ({
    x:       Math.random(),
    y:       Math.random(),
    vy:      vyMin + Math.random() * (vyMax - vyMin), // normalized/sec
    r:       rMin  + Math.random() * (rMax  - rMin),
    alpha:   aMin  + Math.random() * (aMax  - aMin),
    phase:   Math.random() * Math.PI * 2,
    phaseSpd:0.25 + Math.random() * 0.55,
    wobble,
  }));
}
export const snowFlakes = [
  makeSnowLayer(65, 0.022, 0.048, 0.5, 1.1,  0.22, 0.45, 0.008), // far  — tiny, slow, faint
  makeSnowLayer(45, 0.038, 0.072, 1.1, 2.2,  0.42, 0.70, 0.014), // mid  — main body
  makeSnowLayer(18, 0.060, 0.095, 2.2, 3.8,  0.60, 0.92, 0.022), // near — large, bright
];
