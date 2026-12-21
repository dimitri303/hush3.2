// Silent spots on the city's signs. Each sign has its own clip, looping for as
// long as its advert is booked, so several can run together. A booking must be
// visible at full opacity before it can start. The underlying print always
// survives a failed decode.
const LOAD=12, RETRY=30; // give up on a clip with no frame by then, and wait to retry
export const clips = new Map([
  [4,'assets/signs/sorai.mp4'],
  [10,'assets/signs/cola.mp4'],
  [11,'assets/signs/naru.mp4'],
  [12,'assets/signs/orbit.mp4'],
  ['coat','assets/seasons/vale.mp4']
]);

export function createSignPlayer(makeVideo=()=>document.createElement('video')){
  const active=new Map(), retry=new Map();
  let now=0, enabled=false;
  function drop(screen){
    const v=active.get(screen).video;
    active.delete(screen);
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
  function stop(){for(const screen of [...active.keys()])drop(screen);}
  function fail(screen){
    retry.set(screen,now+RETRY);
    drop(screen);
  }
  function start(screen,id){
    const video=makeVideo();
    const spot={id,video,started:now,shown:null,seen:true,strength:0,held:null};
    video.muted=true;
    video.loop=true;
    video.playsInline=true;
    video.disablePictureInPicture=true;
    active.set(screen,spot);
    video.src=clips.get(id);
    video.play().catch(()=>{if(active.get(screen)===spot)fail(screen);});
  }
  return {
    stop,
    stats: () => ({ active: active.size, ready: [...active.values()].filter(s => s.video.readyState >= 2).length }),
    begin(time,on){
      enabled=on;
      now=time;
      if(!on)return stop();
      for(const [screen,spot] of [...active]){
        spot.seen=false;
        if(spot.video.error || (spot.shown===null && now-spot.started>LOAD))fail(screen);
      }
    },
    // The spot on this sign ({video, strength, ...}) once it has a frame to show.
    // `left` is how long the booking has to run, where that is known; `leaving`
    // keeps a running spot going while its advert fades out, but starts nothing.
    frame(screen,id,{left=Infinity,leaving=false}={}){
      if(!enabled || !clips.has(id))return null;
      const spot=active.get(screen);
      if(spot?.id!==id){
        if(leaving || left<8 || now<(retry.get(screen)??0))return null;
        if(spot)drop(screen);
        start(screen,id);
        return null;
      }
      spot.seen=true;
      const v=spot.video;
      // Rewinding leaves a playing clip without a frame for a moment; carry on.
      if(spot.shown===null && (v.readyState<2 || !v.videoWidth))return null;
      spot.shown??=now;
      spot.strength=Math.min(1,(now-spot.shown)/.5,left/.8);
      return spot;
    },
    end(){
      for(const [screen,spot] of [...active])if(!spot.seen)drop(screen);
    }
  };
}

export const signs=createSignPlayer();

const HOLD=.3, DISSOLVE=.6;
// Draws the spot and returns its opacity. The clips do not loop cleanly, so the
// last frame is kept, shown while the video rewinds, and dissolved over the start
// of the next pass.
export function movingImage(ctx,spot,x,y,w,h){
  const video=spot?.video;
  if(!video || spot.strength<=0 || !Number.isFinite(video.duration))return;
  const ready=video.readyState>=2, t=video.currentTime;
  if(!ready && !spot.held)return;
  ctx.save();
  ctx.globalAlpha*=spot.strength;
  if(ready)ctx.drawImage(video,x,y,w,h);
  if(spot.held && (!ready || t<DISSOLVE)){
    if(ready)ctx.globalAlpha*=1-t/DISSOLVE;
    ctx.drawImage(spot.held,x,y,w,h);
  }
  ctx.restore();
  if(ready && video.duration-t<HOLD){
    if(!spot.held){
      spot.held=document.createElement('canvas');
      spot.held.width=video.videoWidth;
      spot.held.height=video.videoHeight;
    }
    spot.held.getContext('2d').drawImage(video,0,0);
  }
  return spot.strength;
}
