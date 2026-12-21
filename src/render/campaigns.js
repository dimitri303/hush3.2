import { signEmission } from './mastering.js';
import { signs } from './sign-video.js';
import { DECEMBER, winterFilm } from '../scene/december.js';
import { images } from '../assets/loader.js';
import { powerCutAt, campaignAt, DARK, ORIGINAL } from '../scene/districts.js';

import { artwork as brands, cityBooking } from '../scene/media.js';
import { printAd } from './broadcast.js';
const paint = [[95,162,221],[67,190,230],[200,122,184],[114,160,224]];
const screens = paint.map(() => ({ current: ORIGINAL, previous: ORIGINAL, mix: 1, started: 0 }));

function drawTile(ctx, id, q, bounds, img, strength, december, video) {
  if (id === ORIGINAL || strength <= 0) return;
  ctx.save();
  ctx.globalAlpha = strength;
  if (id === DARK) {
    ctx.fillStyle = '#090f1a';
    ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h);
  } else {
    // Map to the billboard axes, including the downhill slant on West Exchange.
    const {tl, tr, bl} = q;
    ctx.transform(tr.x - tl.x, tr.y - tl.y, bl.x - tl.x, bl.y - tl.y, tl.x, tl.y);
    if(id===DECEMBER){
      ctx.drawImage(december.art.wide,0,0,1,1);
      ctx.restore();
      return;
    }
    if (id>=6 || brands[id]?.tile!=null) {
      // Undo the unit-square scale before cropping the portrait to its screen.
      const width=Math.hypot(tr.x-tl.x,tr.y-tl.y);
      const height=Math.hypot(bl.x-tl.x,bl.y-tl.y);
      if (width && height) {
        ctx.scale(1/width,1/height);
        printAd(ctx,id,0,0,width,height,true,0,video);
      }
      ctx.restore();
      return;
    }
    const w = img.naturalWidth / 2, h = img.naturalHeight / 3;
    ctx.drawImage(img, id % 2 * w + 1, Math.floor(id / 2) * h + 1, w - 2, h - 2,
      -0.015, -0.02, 1.03, 1.04);
  }
  ctx.restore();
}

export function drawCampaign(ctx, q, b, i, env, settings, intensity, light) {
  const img = images.campaigns;
  const screen = screens[i];
  const { hour, time, reduced } = env;
  const offline = env.events.get('billboardOff');
  let next = campaignAt(i, hour, time * settings.billboardAnimSpeed);
  if (images.vale?.naturalWidth) next=cityBooking(i,next);
  const slot=env.december?.slot;
  if(next!==DARK && ((slot==='wide' && i===2) || (slot==='west' && i===0))) next=DECEMBER;
  if (!env.campaigns || !img?.naturalWidth || !img.complete) next = ORIGINAL;
  if ((offline && offline.seed % screens.length === i)
      || powerCutAt(env.events.get('blackout'), b.x + b.w / 2, b.y + b.h / 2)) next = DARK;
  if (next !== screen.current) {
    screen.previous = screen.mix >= 0.5 ? screen.current : screen.previous;
    screen.current = next;
    screen.started = time;
  }
  const u = Math.max(0, Math.min(1, (time - screen.started) / (reduced ? 4 : 1.8)));
  const mix = screen.mix = u * u * (3 - 2 * u);
  const old = screen.previous===DECEMBER && (!env.december?.art || !env.campaigns || !env.december.active) ? ORIGINAL : screen.previous;
  const a = old===DECEMBER ? winterFilm.rgb : brands[old]?.rgb ?? paint[i];
  const z = next===DECEMBER ? winterFilm.rgb : brands[next]?.rgb ?? paint[i];
  light.r = Math.round(a[0] + (z[0] - a[0]) * mix);
  light.g = Math.round(a[1] + (z[1] - a[1]) * mix);
  light.b = Math.round(a[2] + (z[2] - a[2]) * mix);
  light.x = b.x + b.w / 2;
  light.y = b.y + b.h / 2;
  light.level = intensity * signEmission(i, env.mastering) * ((old === DARK ? 0 : 1 - mix) + (next === DARK ? 0 : mix));
  light.title = next===DECEMBER ? winterFilm.name : brands[next]?.name ?? (next === DARK ? 'off' : 'original');
  const colour = 'rgb(' + light.r + ',' + light.g + ',' + light.b + ')';
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const radius = Math.sqrt(b.w * b.h) * 1.18;
  const glow = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, radius);
  glow.addColorStop(0, colour);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.globalAlpha = 0.21 * light.level;
  ctx.fillRect(light.x-radius, light.y-radius, radius*2, radius*2);
  ctx.beginPath();
  ctx.moveTo(q.tl.x,q.tl.y); ctx.lineTo(q.tr.x,q.tr.y);
  ctx.lineTo(q.br.x,q.br.y); ctx.lineTo(q.bl.x,q.bl.y);
  ctx.closePath();
  ctx.clip();
  ctx.globalCompositeOperation = 'source-over';
  const opacity = id => id === DARK ? 0.96 : Math.min(0.98, 0.86 + intensity * 0.13);
  if (mix < 1) drawTile(ctx, old, q, b, img, opacity(old) * (next === ORIGINAL ? 1 - mix : Math.min(1, (1 - mix) * 4)),env.december,signs.frame(i,old,{leaving:true}));
  drawTile(ctx, next, q, b, img, opacity(next) * mix,env.december,mix===1 ? signs.frame(i,next) : null);
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = colour;
  ctx.globalAlpha = light.level * (0.19 + (reduced ? 0 : 0.025 * Math.sin(time * 0.23 + i)));
  ctx.fillRect(b.x, b.y, b.w, b.h);
  if (settings.billboardScanlines > 0.01) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.09 * settings.billboardScanlines;
    ctx.fillStyle = '#060915';
    for (let y=b.y; y<b.y+b.h; y+=2) ctx.fillRect(b.x, y, b.w, 1);
  }
  ctx.restore();
}
