import { images } from '../assets/loader.js';
import { artwork, broadcast } from '../scene/media.js';

export function filmFrame(ctx,tile,x,y,w,h) {
  const img=images.cinema;
  if(!img?.naturalWidth) return;
  const sw=img.naturalWidth/3, sh=img.naturalHeight/3;
  const cw=Math.min(sw,sh*w/h), ch=Math.min(sh,sw*h/w);
  ctx.drawImage(img,tile%3*sw+(sw-cw)/2+2,Math.floor(tile/3)*sh+(sh-ch)/2+2,
    cw-4,ch-4,x,y,w,h);
}

export function printAd(ctx,id,x,y,w,h,lettering=true) {
  const film=artwork[id]?.film;
  if(film){
    const wide=w>h*1.45;
    ctx.fillStyle=film.year===1986?'#0d2336':'#370e1a';
    ctx.fillRect(x,y,w,h);
    filmFrame(ctx,film.tile,x,y,wide?h:w,h);
    if(!lettering) return;
    if(!wide){
      ctx.fillStyle='#100716bc';
      ctx.fillRect(x,y+h*.64,w,h*.36);
    }
    const centre=x+(wide?h:0)/2+w/2;
    const width=(wide?w-h:w)*.93;
    ctx.fillStyle='#ffe9c1';
    ctx.textAlign='center';
    ctx.font='bold '+h*(wide ? .15 : .08)+'px sans-serif';
    ctx.fillText('HARPER VALE',centre,y+h*(wide ? .4 : .76),width);
    ctx.font='italic '+h*(wide ? .31 : .17)+'px Georgia, serif';
    ctx.fillText(film.title,centre,y+h*(wide ? .73 : .94),width);
    return;
  }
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
  if(tv<6 && images.campaigns?.naturalWidth){
    // The original panoramas have their product on the right and type on the left.
    const img=images.campaigns, sw=img.naturalWidth/2, sh=img.naturalHeight/3;
    const u=broadcast.still ? 1 : broadcast.progress;
    const size=Math.min(sw,sh)*(.76+.23*u);
    ctx.drawImage(img,tv%2*sw+(sw-size)*(tv===5 ? .54 : 1)-1,Math.floor(tv/2)*sh+(sh-size)/2,size,size,x,y,w,h);
    ctx.fillStyle='#090613da';
    ctx.fillRect(x,y+h*.63,w,h*.37);
    ctx.fillStyle='#f5dfbb';
    ctx.textAlign='center';
    ctx.font='bold '+h*.14+'px serif';
    ctx.fillText(artwork[tv].name,x+w/2,y+h*.79,w*.92);
    ctx.font=h*.09+'px sans-serif';
    ctx.fillText(artwork[tv].line,x+w/2,y+h*.93,w*.95);
  } else printAd(ctx,tv,x,y,w,h);
  ctx.restore();
}
