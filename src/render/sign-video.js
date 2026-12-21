// One silent spot at a time, looping for RUN seconds so it can be noticed, with
// a short pause before the next. A booking must still be visible at full opacity
// before it can start. The underlying print always survives a failed decode.
export const RUN=20, GAP=5, REST=45;
const OPENING=4; // lets the tower's seasonal spot, slower to appear, go first
const LOAD=12; // give up on a clip that has not produced a frame by then
export const clips = new Map([
  [4,'assets/signs/sorai.mp4'],
  [10,'assets/signs/cola.mp4'],
  [11,'assets/signs/naru.mp4'],
  [12,'assets/signs/orbit.mp4'],
  ['coat','assets/seasons/vale.mp4']
]);

export function createSignPlayer(makeVideo=()=>document.createElement('video')){
  let active=null, now=0, enabled=false, seen=false, next=OPENING, candidate=null;
  const last=new Map();
  function stop(){
    if(!active)return;
    const v=active.video;
    active=null;
    next=now+GAP;
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
  function start({screen,id}){
    const video=makeVideo();
    video.muted=true;
    video.loop=true;
    video.playsInline=true;
    video.disablePictureInPicture=true;
    active={screen,id,video,started:now,shown:null,strength:0,held:null};
    video.src=clips.get(id);
    video.play().catch(()=>{if(active?.video===video)stop();});
  }
  function finished(){
    if(active.video.error)return true;
    return active.shown===null ? now-active.started>LOAD : now-active.shown>=RUN;
  }
  return {
    stop,
    begin(time,on){
      enabled=on;
      now=time;
      seen=false;
      candidate=null;
      if(active){
        last.set(active.id,now);
        if(!on || finished())stop();
      }
    },
    // The running spot ({video, strength, ...}) if it belongs on this screen.
    // `left` is how long the booking has to run, where that is known.
    frame(screen,id,left=Infinity){
      if(!enabled || !clips.has(id))return null;
      if(active){
        if(active.screen!==screen || active.id!==id)return null;
        seen=true;
        const v=active.video;
        if(v.readyState<2 || !v.videoWidth)return null;
        active.shown??=now;
        active.strength=Math.min(1,(now-active.shown)/.5,(active.shown+RUN-now)/.8,left/.8);
        return active;
      }
      const previous=last.get(id)??-Infinity;
      if(now<next || now-previous<REST || left<8)return null;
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

const HOLD=.3, DISSOLVE=.6;
// Draws the spot and returns its opacity. The clips do not loop cleanly, so the
// last frame is kept and dissolved over the start of the next pass.
export function movingImage(ctx,spot,x,y,w,h){
  const video=spot?.video;
  if(!video || spot.strength<=0 || !Number.isFinite(video.duration))return;
  const t=video.currentTime;
  ctx.save();
  ctx.globalAlpha*=spot.strength;
  ctx.drawImage(video,x,y,w,h);
  if(spot.held && t<DISSOLVE){
    ctx.globalAlpha*=1-t/DISSOLVE;
    ctx.drawImage(spot.held,x,y,w,h);
  }
  ctx.restore();
  if(video.duration-t<HOLD){
    if(!spot.held){
      spot.held=document.createElement('canvas');
      spot.held.width=video.videoWidth;
      spot.held.height=video.videoHeight;
    }
    spot.held.getContext('2d').drawImage(video,0,0);
  }
  return spot.strength;
}
