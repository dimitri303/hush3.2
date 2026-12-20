import { images } from '../assets/loader.js';
import { artwork, broadcast } from '../scene/media.js';

export function printAd(ctx,id,x,y,w,h) {
  const photo = id>=6;
  const img = photo ? images.vale : images.campaigns;
  if (!img?.naturalWidth) return;
  const tile = photo ? id-6 : id;
  const sw=img.naturalWidth/2, sh=img.naturalHeight/(photo?2:3);
  const width=Math.min(sw,sh*w/h), height=Math.min(sh,sw*h/w);
  ctx.drawImage(img,tile%2*sw+(sw-width)/2+1,Math.floor(tile/2)*sh+(sh-height)/2+1,
    width-2,height-2,x,y,w,h);
}

export function commercial(ctx,x,y,w,h) {
  const {tv,fade}=broadcast;
  if(tv<0) return;
  ctx.save();
  ctx.globalAlpha=fade;
  printAd(ctx,tv,x,y,w,h);
  if(tv<6){
    ctx.fillStyle='#090613ae';
    ctx.fillRect(x,y+h*.63,w,h*.37);
    ctx.fillStyle='#f5dfbb';
    ctx.textAlign='center';
    ctx.font='bold '+h*.14+'px serif';
    ctx.fillText(artwork[tv].name,x+w/2,y+h*.79,w*.92);
    ctx.font=h*.09+'px sans-serif';
    ctx.fillText(artwork[tv].line,x+w/2,y+h*.93,w*.95);
  }
  ctx.restore();
}
