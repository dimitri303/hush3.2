// One silent spot at a time. A booking must still be visible at full opacity
// before it can start. The underlying print always survives a failed decode.
export const clips = new Map([
  [4,'assets/signs/sorai.mp4'],
  [10,'assets/signs/cola.mp4'],
  [11,'assets/signs/naru.mp4'],
  [12,'assets/signs/orbit.mp4'],
  ['coat','assets/seasons/vale.mp4']
]);

export function createSignPlayer(makeVideo=()=>document.createElement('video')){
  let active=null, now=0, enabled=false, seen=false, next=0, candidate=null;
  const last=new Map();
  function stop(){
    if(!active)return;
    const v=active.video;
    active=null;
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
  function start({screen,id}){
    const video=makeVideo();
    video.muted=true;
    video.playsInline=true;
    video.disablePictureInPicture=true;
    active={screen,id,video,started:now};
    last.set(id,now);
    next=now+24;
    video.src=clips.get(id);
    video.play().catch(()=>{if(active?.video===video)stop();});
  }
  return {
    stop,
    begin(time,on){
      enabled=on;
      now=time;
      seen=false;
      candidate=null;
      if(active && (!on || active.video.ended || active.video.error || now-active.started>12))stop();
    },
    frame(screen,id){
      if(!enabled || !clips.has(id))return null;
      if(active){
        if(active.screen!==screen || active.id!==id)return null;
        seen=true;
        const v=active.video;
        return v.readyState>=2 && v.videoWidth ? v : null;
      }
      const previous=last.get(id)??-Infinity;
      if(now<next || now-previous<85)return null;
      if(!candidate || id==='coat' || (candidate.id!=='coat' && previous<candidate.previous))
        candidate={screen,id,previous};
      return null;
    },
    end(){
      if(active && !seen)stop();
      if(candidate)start(candidate);
    }
  };
}

export const signs=createSignPlayer();

export function movingImage(ctx,video,x,y,w,h){
  if(!video || !Number.isFinite(video.duration))return;
  const fade=Math.min(1,video.currentTime/.32,(video.duration-video.currentTime)/.65);
  if(fade<=0)return;
  ctx.save();
  ctx.globalAlpha*=fade;
  ctx.drawImage(video,x,y,w,h);
  ctx.restore();
  return fade;
}
