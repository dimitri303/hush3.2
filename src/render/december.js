import { signs, movingImage } from './sign-video.js';
import {powerCutAt} from '../scene/districts.js';
import {winterSlot} from '../scene/december.js';

// Build the three cinema placements once from the two publicity stills.
function poster(image,format){
  const canvas=document.createElement('canvas');
  const wide=format==='wide', second=format==='umbrella';
  const w=canvas.width=wide?720:320, h=canvas.height=wide?240:544;
  const g=canvas.getContext('2d');
  if(wide)g.drawImage(image,0,18,960,320,0,0,w,h);
  else if(format!=='overlay')g.drawImage(image,second?34:541,second?481:1,360,478,0,0,w,425);
  const shade=wide?g.createLinearGradient(0,0,w,0):g.createLinearGradient(0,227,0,460);
  shade.addColorStop(0,wide?'#120b1bea':'#22071a00');
  shade.addColorStop(1,wide?'#17051400':'#420d21');
  g.fillStyle=shade;g.fillRect(0,0,w,h);
  g.textAlign='center';
  const x=wide?193:w/2;
  g.fillStyle='#ffd391';g.font='bold 31px sans-serif';
  g.fillText('HARPER VALE',x,wide?55:359,w*.84);
  g.fillStyle='#fff3d7';g.font='italic bold '+(wide?82:67)+'px Georgia,serif';
  g.fillText('December',x,wide?133:428,wide?350:297);
  g.fillText('in Tokyo',x,wide?206:492,wide?328:275);
  if(!wide){
    g.fillStyle='#ffc391';g.font='bold 17px sans-serif';
    g.fillText('CHRISTMAS  •  1985',x,525);
    // Faint horizontal breaks in the facade display.
    g.fillStyle='#190c2060';
    for(let y=0;y<h;y+=16)g.fillRect(0,y,w,2);
  }
  return canvas;
}

export function createDecemberCampaign(){
  let art=null,requested=false,start=null,retryAt=0;
  return {
    get art(){return art;},
    slot:null,
    update(enabled,env,premiere){
      this.slot=null;
      this.active=enabled && !premiere && !(env.hour>=1 && env.hour<6);
      if(!enabled){start=null;return;}
      if(!requested && env.time>=retryAt){
        requested=true;
        const image=new Image();
        image.onload=()=>{art={overlay:poster(image,'overlay'),coat:poster(image,'coat'),umbrella:poster(image,'umbrella'),wide:poster(image,'wide')};};
        image.onerror=()=>{requested=false;start=null;retryAt=env.time+60;};
        image.src='assets/seasons/december.webp';
      }
      if(!art)return;
      if(start===null)start=env.time;
      const t=env.time-start;
      this.slot=winterSlot(t,env.hour,premiere);
      this.phase=t%180;
    }
  };
}

export function drawTowerPoster(ctx,ad,events,night,intensity,reduced){
  if(ad.slot!=='coat' && ad.slot!=='umbrella')return;
  if(powerCutAt(events.get('blackout'),600,319))return;
  const coat=ad.slot==='coat',age=ad.phase-(coat?0:99);
  const fade=Math.min(1,age/2,((coat?34:26)-age)/2);
  const alpha=Math.min(1,intensity*1.15)*(.87+.13*night)*(reduced?1:fade);
  ctx.save();
  // The east edge of the office facade is one floor lower.
  ctx.transform(1,.042,-.012,1,563,248);
  ctx.globalCompositeOperation="source-over";ctx.globalAlpha=alpha;
  ctx.drawImage(ad.art[ad.slot],0,0,82,141);
  if(coat && age>=2 && age<32){
    const video=signs.frame('tower','coat',{left:32-age});
    if(video){
      ctx.save();
      const fade=movingImage(ctx,video,0,0,82,110);
      if(fade){
        ctx.globalAlpha*=fade;
        ctx.drawImage(ad.art.overlay,0,0,82,141);
      }
      ctx.restore();
    }
  }
  ctx.globalCompositeOperation='screen';
  ctx.globalAlpha=alpha*.35;
  ctx.fillStyle=coat?'#ff6656':'#f794ce';
  ctx.fillRect(0,0,82,141);
  ctx.restore();
}
