import { images } from '../assets/loader.js';
import { shotAt } from '../scene/vesper.js';
import { programme } from '../scene/films.js';
import { broadcast } from '../scene/media.js';
import { colaBreak } from '../scene/interview.js';
import { commercial, filmFrame, printAd } from './broadcast.js';

const colours = [[180,190,128],[196,68,64],[97,147,209],[139,172,155],
  [227,100,80],[87,177,212],[232,193,164],[245,182,114],[223,155,102]];
export function vesperColour(){
  if(!broadcast.tape) return colours[programme[shotAt(broadcast.reelTime || 0)][0]];
  const t=broadcast.tape.currentTime;
  if(colaBreak(t,broadcast.adverts)) return [247,67,52];
  return t>51.5 ? colours[5] : t<3.25 ? colours[1] : colours[8];
}

export function vesper(ctx,x,y,w,h) {
  const t=broadcast.reelTime || 0, i=shotAt(t), age=t%12;
  ctx.save();
  ctx.translate(x,y);
  ctx.fillStyle='#100e19';
  ctx.fillRect(0,0,w,h);
  if(broadcast.tape){
    const tape=broadcast.tape;
    ctx.drawImage(tape,0,0,w,h);
    const fade=colaBreak(tape.currentTime,broadcast.adverts);
    if(fade){
      ctx.globalAlpha=fade;
      printAd(ctx,10,0,0,w,h,true,(tape.currentTime-46.6)/4.9);
      ctx.globalAlpha=1;
    }
  } else retrospective(ctx,w,h,i,age);
  ctx.fillStyle='#10071e28';
  for(let row=0;row<h;row+=3) ctx.fillRect(0,row,w,1);
  ctx.restore();
}

function retrospective(ctx,w,h,i,age){
  const [tile,title,caption]=programme[i];
  const zoom=broadcast.still ? 0 : .03*age/12;
  if (images.cinema?.naturalWidth) {
    filmFrame(ctx,tile,-w*zoom,-h*zoom,w*(1+2*zoom),h*(1+2*zoom));
    if(!broadcast.still && age>10){
      const u=(age-10)/2;
      ctx.globalAlpha=u*u*(3-2*u);
      filmFrame(ctx,programme[(i+1)%programme.length][0],0,0,w,h);
      ctx.globalAlpha=1;
    }
  }
  if(age<10){
    ctx.globalAlpha=Math.min(1,10-age);
    const g=ctx.createLinearGradient(0,h*.49,0,h);
    g.addColorStop(0,'transparent');
    g.addColorStop(1,'#090411fa');
    ctx.fillStyle=g;
    ctx.fillRect(0,h*.49,w,h*.51);
    ctx.textAlign='center';
    ctx.fillStyle='#fff1ce';
    ctx.font='bold 6px sans-serif';
    ctx.fillText(caption,w/2,h-24,w-10);
    ctx.font='italic 14px Georgia, serif';
    ctx.fillText(title,w/2,h-9,w-10);
    ctx.globalAlpha=1;
  }
  if(broadcast.premiere && broadcast.tv>=0) commercial(ctx,0,0,w,h);
}
