import { images } from '../assets/loader.js';
import { shotAt } from '../scene/vesper.js';
import { broadcast } from '../scene/media.js';
import { commercial } from './broadcast.js';

const colours = [[150,133,232],[235,162,89],[175,182,202],[199,92,129]];
export const vesperColour = () => colours[shotAt(broadcast.reelTime || 0)];

function still(ctx, img, index, age, w, h, reduced) {
  const sw=img.naturalWidth/2, sh=img.naturalHeight/2;
  const push=reduced ? 0 : .034*Math.min(1,Math.max(0,age)/12);
  const d=1+push*2;
  ctx.drawImage(img,(index%2)*sw+2,Math.floor(index/2)*sh+2,sw-4,sh-4,
    -w*push,-h*push,w*d,h*d);
}

export function vesper(ctx,x,y,w,h) {
  const ready=images.sessions?.naturalWidth;
  const img=ready ? images.sessions : images.vale;
  if(!img?.naturalWidth) return;
  const t=broadcast.reelTime || 0;
  const i=shotAt(t), age=t%12;
  const reduced=broadcast.still;
  ctx.save();
  ctx.translate(x,y);
  ctx.fillStyle='#100e19';
  ctx.fillRect(0,0,w,h);
  still(ctx,img,i,age,w,h,reduced);
  if(!reduced && age>10){
    const u=(age-10)/2;
    ctx.globalAlpha=u*u*(3-2*u);
    still(ctx,img,(i+1)%4,age-12,w,h,true);
    ctx.globalAlpha=1;
  }
  if(i===0 && age<7){
    ctx.globalAlpha=Math.min(1,7-age);
    const g=ctx.createLinearGradient(0,h*.55,0,h);
    g.addColorStop(0,'transparent');
    g.addColorStop(1,'#0b0514ee');
    ctx.fillStyle=g;
    ctx.fillRect(0,h*.55,w,h*.45);
    ctx.textAlign='left';
    ctx.fillStyle='#fff1ce';
    ctx.font='italic 14px Georgia, serif';
    ctx.fillText('Harper Vale',6,h-16,w-12);
    ctx.font='bold 6px sans-serif';
    ctx.fillText('VESPER   /   AFTER HOURS',7,h-7,w-14);
    ctx.globalAlpha=1;
  }
  if(broadcast.premiere && broadcast.tv>=0) commercial(ctx,0,0,w,h);
  ctx.fillStyle='#10071e28';
  for(let row=0;row<h;row+=3) ctx.fillRect(0,row,w,1);
  ctx.restore();
}
