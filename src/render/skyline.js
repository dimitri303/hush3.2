import { images } from '../assets/loader.js';
import { eventEnvelope } from '../scene/events.js';
import { printAd } from './broadcast.js';
import { artwork, broadcast } from '../scene/media.js';

function dirigible(ctx,x,y,w,id) {
  if (!images.airship?.naturalWidth) return;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(w/720,w/720);
  ctx.drawImage(images.airship,0,0,720,240);
  if(id>=0){
    const ad=artwork[id];
    printAd(ctx,id,200,72,86,84,false);
    ctx.font='bold 29px Georgia, serif';
    ctx.textAlign='center';
    ctx.fillStyle='#ffe3ae';
    ctx.fillText(ad.film?.title ?? ad.name,391,119,196);
    ctx.font='bold 14px sans-serif';
    ctx.fillText(ad.film ? 'HARPER VALE   /   '+ad.film.year : ad.line,391,141,193);
  }
  ctx.restore();
}

// Composited under the existing transparent roofline and weather layers.
export function skyTraffic(ctx,x,y,w,h,events,fx,env) {
  if(!fx.rareEvents || env.reduced) return;
  const premiere=broadcast.premiere;
  const ship=premiere || events.get('airship');
  if(ship && fx.airship){
    const u=premiere ? (ship.t-45)/110 : ship.t/ship.dur;
    ctx.save();
    ctx.globalAlpha=eventEnvelope(ship,5,6)*(env.raining ? .61 : .82);
    dirigible(ctx,x+w*(1-1.22*u),y+h*(.08+.06*u)+2*Math.sin(ship.t*.18),
      w*.22,premiere ? 8 : fx.campaigns && fx.broadcasts ? [4,12,9,10,11][ship.seed%5] : -1);
    ctx.restore();
  }
  const a=events.get('fireworks');
  if(!a || !fx.fireworks) return;
  ctx.save();
  ctx.globalCompositeOperation='screen';
  for(let j=0;j<5;j++){
    const t=a.t-j*4;
    if(t<0 || t>2.8) continue;
    const ox=x+w*(.4+((a.seed+j*37)%23)/100), oy=y+h*(.17+.045*(j%3));
    ctx.fillStyle=j%2?'#ffc497':'#ffdebb';
    ctx.globalAlpha=.78*(1-t/2.8)**2;
    for(let i=0;i<46;i++){
      const r=(15+(i*17)%24)*(1-Math.exp(-2*t));
      ctx.fillRect(ox+r*Math.cos(i*2.4),oy+r*Math.sin(i*2.4)+t*t*5,1.7,1.7);
    }
  }
  ctx.restore();
}

// A single soft mask, built once. One layer behind the towers and a
// lighter one in front soften the distant buildings on damp evenings.
let veil;
export function harbourMist(ctx,x,y,w,h,near,env,fx) {
  if(!fx.harbourMist || env.reduced || env.wetness<.04) return;
  if(!veil){
    veil=document.createElement('canvas');
    veil.width=192; veil.height=48;
    const g=veil.getContext('2d');
    g.scale(96,24);
    const colour=g.createRadialGradient(1,1,0,1,1,1);
    colour.addColorStop(0,'#a1afcd');
    colour.addColorStop(1,'transparent');
    g.fillStyle=colour;
    g.fillRect(0,0,2,2);
  }
  ctx.save();
  ctx.globalAlpha=env.wetness*(near?.065:.13);
  const drift=Math.sin(env.time*(near?.013:.006)+(near?2:0));
  ctx.drawImage(veil,x+w*(drift*.36-.12),y+h*(near?.35:.07),w*1.25,h*.42);
  ctx.restore();
}
