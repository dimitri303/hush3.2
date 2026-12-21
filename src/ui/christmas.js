import {groups, palettes, modes, key, restore, edit, inSeason} from '../scene/christmas.js';
import {createChristmasRenderer} from '../render/christmas.js';
import './christmas.css';

export function createChristmas(showLabel,leaveFocus){
  let data;
  try{data=JSON.parse(localStorage.getItem(key));}catch{}
  const settings=restore(data);
  const renderer=createChristmasRenderer(settings,()=>{
    showLabel('[ CHRISTMAS ART UNAVAILABLE ]','#ffcb99');
    settings.season='Original';syncSeason();
  });
  const entry=document.querySelector('#lightEditor');
  const panel=document.querySelector('#christmasPanel');
  const ranges=['brightness','speed','glow','saturation'];
  const options=values=>values.map(v=>'<option>'+v+'</option>').join('');
  panel.innerHTML=`
    <header><div><small>HOLOCUBE &nbsp; / &nbsp; 1985</small><h2 id="lightsTitle">Christmas lights</h2></div>
      <button id="doneLights">Done</button></header>
    <div class="circuits">${[...groups,'All'].map((name,i)=>`<button data-group="${i}">${name}</button>`).join('')}</div>
    <div class="powerRow"><button id="lightPower"></button><span id="lightPreview"></span></div>
    <label>Colours<select id="palette">${options(Object.keys(palettes))}</select></label>
    <div id="customLights">${[1,2,3,4].map(i=>`<input type="color" aria-label="Colour ${i}">`).join('')}</div>
    <label>Mode<select id="mode">${options(modes)}</select></label>
    <label>Bulbs<select id="bulb"><option value="Incandescent">1985 Incandescent</option><option>LED</option></select></label>
    ${ranges.map(k=>`<label>${k[0].toUpperCase()+k.slice(1)}<input id="${k}" type="range" min="0" max="100"><output for="${k}"></output></label>`).join('')}
    <footer><button id="lightReset">Reset group</button><span id="lightNote"></span></footer>`;
  let group=0,enabled=false,checkAt=0;
  const q=s=>panel.querySelector(s);
  function save(){
    try{localStorage.setItem(key,JSON.stringify(settings));}
    catch{showLabel('[ SETTINGS NOT SAVED ]','#ffcb99');}
  }
  function syncSeason(){
    enabled=inSeason(settings.season);
    document.querySelectorAll('[data-season]').forEach(b=>{
      const on=b.dataset.season===settings.season;
      b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);
    });
    entry.hidden=!enabled;
    document.querySelector('#autoSeason').hidden=settings.season!=='Automatic';
    if(!enabled && panel.open)panel.close();
  }
  document.querySelectorAll('[data-season]').forEach(b=>b.onclick=()=>{
    settings.season=b.dataset.season;save();syncSeason();
  });
  function sync(){
    const s=settings.strings[group===groups.length?0:group];
    const mixed=k=>group===groups.length && settings.strings.some(v=>v[k]!==s[k]);
    panel.querySelectorAll('[data-group]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.group===group));
    const power=q('#lightPower');
    power.textContent=mixed('power')?'Switch all on':s.power?'Power · On':'Power · Off';
    power.setAttribute('aria-pressed',mixed('power')?'mixed':s.power);
    for(const k of ['palette','mode','bulb']){
      const select=q('#'+k);
      select.querySelector('[disabled]')?.remove();
      if(mixed(k)){
        const opt=new Option('Mixed','');opt.disabled=true;select.add(opt,0);
      }
      select.value=mixed(k)?'':s[k];
    }
    const colours=s.palette==='Custom'?s.custom:palettes[s.palette];
    q('#lightPreview').replaceChildren();
    if(!mixed('palette'))for(const colour of colours){
      const bead=document.createElement('i');bead.style.color=colour;q('#lightPreview').append(bead);
    }
    q('#customLights').hidden=s.palette!=='Custom'||mixed('palette');
    panel.querySelectorAll('input[type=color]').forEach((el,i)=>el.value=s.custom[i]);
    for(const k of ranges){
      q('#'+k).value=s[k];
      q('output[for='+k+']').textContent=mixed(k)?'Mix':s[k]+'%';
    }
    q('#lightReset').textContent=group===groups.length?'Reset all':'Reset group';
    q('#lightNote').textContent=matchMedia('(prefers-reduced-motion: reduce)').matches?'Reduced motion · steady':
      group===groups.length?'Edits apply to every set':s.mode==='Music Reactive'?'Follows hi-fi audio':'Saved automatically';
  }
  function change(k,v){
    edit(settings.strings,group,k,v);
    renderer.invalidate(group);
    sync();save();
  }
  panel.querySelectorAll('[data-group]').forEach(b=>b.onclick=()=>{group=+b.dataset.group;sync();});
  q('#lightPower').onclick=()=>change('power',group===groups.length?!settings.strings.every(s=>s.power):!settings.strings[group].power);
  q('#lightReset').onclick=()=>change('reset');
  for(const k of ['palette','mode','bulb'])q('#'+k).onchange=e=>change(k,e.target.value);
  for(const k of ranges)q('#'+k).oninput=e=>change(k,+e.target.value);
  panel.querySelectorAll('input[type=color]').forEach((el,index)=>{
    el.oninput=()=>change('custom',{index,colour:el.value});
  });
  entry.onclick=()=>{leaveFocus();sync();panel.showModal();};
  q('#doneLights').onclick=()=>panel.close();
  panel.onclose=()=>document.querySelector('#wm').focus({preventScroll:true});
  panel.onclick=e=>{
    const r=panel.getBoundingClientRect();
    if(e.target===panel && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))panel.close();
  };
  syncSeason();
  return {
    get enabled(){return enabled;},
    city(c,dt,reduced,energy,lowPower,night,cut){
      if(enabled)renderer.city(c,dt,reduced,energy,lowPower,night,cut);
    },
    draw(c,dt,reduced,energy,time,lowPower){
      if(settings.season==='Automatic' && time>=checkAt){checkAt=time+60;syncSeason();}
      if(enabled)renderer.draw(c,dt,reduced,energy,lowPower);
    },
    table(c){if(enabled)renderer.table(c);}
  };
}
