import { broadcast } from './media.js';
import { captionAt } from './interview.js';
import { ensureAudioContext, getAudioBuses } from '../audio/engine.js';

// A single 60-second interview, then the existing retrospective. The element
// has no source until someone actually watches Vesper.
export function createVesperPlayer(state, reduced) {
  const video=document.createElement('video');
  video.preload='none';
  video.playsInline=true;
  video.muted=true;
  video.hidden=true;
  video.id='vesperTape';
  document.body.appendChild(video);
  const subtitle=document.getElementById('tvCaption');
  const cc=document.getElementById('tvCC');
  let captions=true, watching=false, archive=false, failed=false, epoch=0;
  let near, focusGain, filter;
  try { captions=localStorage.getItem('hush.tvCC')!=='0'; } catch {}
  const showCaptions=()=>{
    const text=captions && state.focus==='tv' && broadcast.tape ? captionAt(video.currentTime) : '';
    if(subtitle.textContent!==text) subtitle.textContent=text;
  };
  function syncCC(){
    cc.setAttribute('aria-pressed',String(captions));
    cc.classList.toggle('on',captions);
    showCaptions();
  }
  syncCC();
  cc.addEventListener('click',()=>{
    captions=!captions;
    try { localStorage.setItem('hush.tvCC',captions?'1':'0'); } catch {}
    syncCC();
  });

  function listen(){
    ensureAudioContext();
    const {tvBus}=getAudioBuses();
    if(!focusGain){
      const ctx=tvBus.context;
      focusGain=ctx.createGain();
      filter=ctx.createBiquadFilter();
      filter.type='lowpass';
      focusGain.gain.value=0;
      ctx.createMediaElementSource(video).connect(filter).connect(focusGain).connect(tvBus);
      near=undefined;
    }
    video.muted=false;
  }
  function retrospective(){
    archive=true;
    broadcast.tape=null;
    broadcast.reelTime=0;
    showCaptions();
  }
  video.addEventListener('ended',retrospective);
  video.addEventListener('error',()=>{ failed=true; retrospective(); });

  function play(){
    const token=++epoch;
    video.play().catch(err=>{
      if(token!==epoch || err.name==='AbortError') return;
      if(!video.muted && err.name==='NotAllowedError'){
        video.muted=true;
        play();
      } else retrospective();
    });
  }
  function start(){
    archive=false;
    if(!video.src || video.error) video.src='assets/vesper.mp4?cut=333b';
    else video.currentTime=0;
    play();
  }
  function sync(restart=false){
    const selected=state.tvOn && state.tvCh===3;
    // Keep the stills after a network error. Retry only on a deliberate
    // restart or a fresh tune-in, never on every settings change.
    if(restart || !selected) failed=false;
    const active=selected && !reduced() && !failed;
    if(!active || document.hidden){
      ++epoch;
      if(!video.paused) video.pause();
      if(!active) watching=false;
      broadcast.tape=null;
      showCaptions();
      return;
    }
    if(!watching || restart) start();
    else if(!archive && video.paused) play();
    watching=true;
  }
  function tick(){
    if(!watching || failed) return;
    if(archive && broadcast.reelTime>=132 && !document.hidden) start();
    broadcast.tape=watching && !archive && !document.hidden && video.readyState>=2 ? video : null;
    const focused=state.focus==='tv';
    if(focusGain && near!==focused){
      near=focused;
      const now=focusGain.context.currentTime;
      focusGain.gain.setTargetAtTime(near ? 1 : .35,now,.22);
      filter.frequency.setTargetAtTime(near ? 7500 : 2100,now,.22);
    }
    showCaptions();
  }
  document.addEventListener('visibilitychange',()=>sync());
  return { listen, sync, tick };
}
