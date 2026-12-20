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
    printAd(ctx,id,200,72,86,84);
    ctx.font='bold 29px Georgia, serif';
    ctx.textAlign='center';
    ctx.fillStyle='#ffe3ae';
    ctx.fillText(artwork[id].name,391,125,196);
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
      w*.22,premiere ? 6 : fx.campaigns && fx.broadcasts ? [6,1,9][ship.seed%3] : -1);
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
