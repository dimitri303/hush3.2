import { fxSettings } from './scene-fx.js';
import { winterLights } from '../scene/december.js';
import { powerCutAt } from '../scene/districts.js';
import { palettes,modes,pattern,groups } from '../scene/christmas.js';

const tau=2*Math.PI;
function surface(w,h) {
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d');
}
function bloom(rgb) {
  const g=surface(96,96);
  const grad=g.createRadialGradient(48,48,0,48,48,48);
  for(const [r,a] of [[0,1],[.09,.91],[.21,.48],[.45,.14],[.76,.032],[1,0]])
    grad.addColorStop(r,'rgba('+rgb+','+a+')');
  g.fillStyle=grad;g.fillRect(0,0,96,96);
  return g.canvas;
}
function colour(hex,sat){
  const rgb=hex.slice(1).match(/../g).map(c=>parseInt(c,16));
  return rgb.map(c=>Math.round(255+(c-255)*sat/100)).join(',');
}
function strand(points,x,y,w,h) {
  const layer=surface(w,h);
  // Only soft spill runs at quarter scale. Keep filament detail at full size.
  const spill=surface(Math.ceil(w/4),Math.ceil(h/4));
  spill.scale(.25,.25);
  spill.translate(-x,-y);
  layer.translate(-x,-y);
  return {points,clock:0,elapsed:0,paint:[],dirty:true,x,y,w,h,layer,spill,age:0,asleep:false};

}
function makeScene(image,wall){
  // Feather only the rightmost wall patch into the base room.
  const corner=surface(304,941);
  corner.drawImage(wall,0,0);
  corner.globalCompositeOperation='destination-in';
  const edge=corner.createLinearGradient(0,0,36,0);
  edge.addColorStop(0,'transparent');edge.addColorStop(1,'black');
  corner.fillStyle=edge;corner.fillRect(0,0,304,941);
  // The unlit atlas and cables never change. Keep each cutout in its own
  // small canvas so we don't need a second full-room frame buffer.
  const tree=surface(640,1254);
  tree.beginPath();tree.rect(0,0,574,1254);tree.rect(574,520,66,734);tree.clip();
  tree.drawImage(image,0,0);
  const cable=surface(1160,512);
  cable.translate(-380,-150);
  cable.strokeStyle='#100e13';cable.lineWidth=1.8;
  const window=[],fir=[],garland=[];
  let seed=1985;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function bulb(list,x,y,size) {
    list.push({x,y,size,phase:random(),level:0});
  }
  // One strand, running up the jamb then across three shallow swags.
  cable.beginPath();
  for(let i=0;i<=10;i++){
    const x=409+Math.sin(i*1.3)*4,y=536-36*i;
    cable.lineTo(x,y);
    if(i<10)bulb(window,x,y+4,1);
  }
  for(let j=0;j<3;j++){
    for(let k=0;k<=96;k++){
      const u=k/96,x=410+(j+u)*365,y=180+[39,47,37][j]*4*u*(1-u);
      cable.lineTo(x,y);
      if(k%8===4)bulb(window,x,y+5,.94+random()*.23);
    }
  }
  cable.stroke();
  for(const b of window){
    cable.fillStyle='#21191b';cable.fillRect(b.x-1.7,b.y-6,3.4,5);
  }
  // Strings follow successive tiers, alternating direction. Vary bulb depth.
  for(let row=0;row<10;row++){
    const n=4+row, half=17+row*13;
    for(let i=0;i<n;i++){
      const u=(row%2 ? n-1-i : i)/(n-1);
      bulb(fir,1785+(u*2-1)*half+random()*11-5,
        235+row*49+Math.sin(u*3.14)*23+random()*20-10,.63+random()*.66);
    }
  }
  // Reflect the nearest filament on each glass ornament in the atlas.
  for(const glint of [[1767,323],[1713,374],[1827,371],[1725,426],[1838,462],
     [1727,501],[1709,612],[1840,592],[1807,688],[1661,646]]){
    const distance=b=>Math.hypot(b.x-glint[0],b.y-glint[1]);
    fir.reduce((a,b)=>distance(a)<distance(b)?a:b).glint=glint;
  }
  for(let i=0;i<22;i++) bulb(garland,635+i*25,664+Math.sin(i*1.3)*4+random()*4,.76);
  const shade=bloom('0,0,0');
  const side=surface(349,1080);
  side.translate(-1571,0);
  side.drawImage(corner.canvas,1571,0,349,1080);
  stamp(side,shade,1790,808,286,66,.99);
  stamp(side,shade,1810,441,355,460,.94);
  side.globalAlpha=1;
  side.drawImage(tree.canvas,1592,143,400,690);
  const mantel=surface(770,100);
  mantel.translate(-426,-588);
  mantel.globalAlpha=.93;
  mantel.drawImage(image,580,142,596,322,428,591,137,74);
  for(let i=0;i<3;i++)mantel.drawImage(image,609,580,634,167,614+i*183,649,190,33);
  const saucer=surface(162,66);
  saucer.translate(-830,-925);
  stamp(saucer,shade,910,969,75,24,.93);
  saucer.globalAlpha=.88;
  saucer.drawImage(image,697,873,457,280,859,930,103,55);
  return {side:side.canvas,cable:cable.canvas,mantel:mantel.canvas,saucer:saucer.canvas,
    strings:[strand(fir,1330,60,590,920),strand(window,330,94,1240,510),strand(garland,570,600,650,136),
      strand(winterLights(),427,178,1071,445)]};
}
function stamp(c,texture,x,y,rx,ry,a){
  if(a<.002)return;
  c.globalAlpha=Math.min(1,a);
  c.drawImage(texture,x-rx,y-ry,rx*2,ry*2);
}
function illuminate(room,line,s,delta,reduced,energy,group,lowPower,cut=null){
  // Reuse steady lights and limit the animated layers independently of the room.
  line.age+=delta;
  const c=line.layer;
  const continuous=s.mode==='Music Reactive'||s.mode==='Chasing'||s.mode==='Sequential';
  const interval=lowPower ? .095 : continuous ? .032 : .049;
  const refresh=cut || line.hadCut || line.dirty || line.detail!==fxSettings.cinematicDetail || line.reduced!==reduced ||
    (!line.asleep && line.age>=interval);
  if(refresh){
    line.hadCut=!!cut;
    line.detail=fxSettings.cinematicDetail;
    line.reduced=reduced;
    c.clearRect(line.x,line.y,line.w,line.h);
    line.spill.clearRect(line.x,line.y,line.w+4,line.h+4);
    drawBulbs(c,line,s,line.age,reduced,energy,group,cut);
    c.save();
    c.globalCompositeOperation='lighter';
    c.drawImage(line.spill.canvas,line.x,line.y,line.w,line.h);
    c.restore();
    line.age=0;
  } else if(line.asleep)line.age=0;
  if(!s.power && line.asleep)return;
  room.drawImage(c.canvas,line.x,line.y);
}
function drawBulbs(c,line,s,dt,reduced,energy,group,cut){
  const {points,spill}=line;
  spill.globalCompositeOperation='lighter';
  if(line.dirty){
    const colours=s.palette==='Custom'?s.custom:palettes[s.palette];
    line.paint=colours.map(hex=>bloom(colour(hex,s.saturation)));
    line.dirty=false;
  }
  const paints=line.paint;
  line.clock+=dt*(.15+s.speed*.021);
  line.elapsed+=dt;
  const t=line.clock;
  const mode=reduced?'Steady On':s.mode==='Combination'?modes[Math.floor(line.elapsed/14)%8]:s.mode;
  const vintage=s.bulb==='Incandescent';
  const gain=s.power?s.brightness/100:0;
  const spread=s.glow/100;
  line.asleep=!gain || reduced || s.mode==='Steady On';
  c.save();
  c.globalCompositeOperation='lighter';
  for(let i=0;i<points.length;i++){
    const b=points[i];
    const target=gain*pattern(mode,t,i,points.length,b.phase,energy)*(vintage ? .83+.17*b.phase:1);
    b.level=reduced || !vintage ? target :
      target+(b.level-target)*Math.exp(-dt/(target>b.level ? .07:.17));
    if(Math.abs(b.level-target)>.001)line.asleep=false;
    if(b.level<.003 || (cut && powerCutAt(cut,b.x,b.y)))continue;
    const fading=mode==='Colour Fade';
    const pos=fading?t*.5:i;
    const idx=Math.floor(pos)%paints.length;
    const a=b.level,size=b.size;
    for(let j=0;j<(fading?2:1);j++){
      const alpha=a*(fading?(j?pos%1:1-pos%1):1);
      const paint=paints[(idx+j)%paints.length];
      const r=size*(13+spread*23);
      stamp(spill,paint,b.x,b.y,r,r,alpha*spread*1.55);
      stamp(c,paint,b.x,b.y,size*6,size*8,alpha*2.3);
      if(group===0){
        // Warm wall, reflected pools under the tree and glints in the glass.
        if(i%4===0)stamp(spill,paint,b.x+28,b.y,178,150,alpha*spread*.35);
        if(i>61){
          const y=819+b.phase*56;
          stamp(spill,paint,b.x,y,48,88,alpha*spread*.38);
          stamp(c,paint,b.x,y+6,30,3+b.phase*6,alpha*spread*.27);
        }
        if(i<4)stamp(spill,paint,1792,182,64,54,alpha*spread*.42);
        if(b.glint)stamp(c,paint,b.glint[0],b.glint[1],9,8,alpha*spread*.95);
        if(i%6===0)stamp(c,paint,1480-(b.x-1600)*.33,b.y,7,9,alpha*spread*.28);
      }else if(group===1){
        stamp(spill,paint,b.x,b.y-18,64,58,alpha*spread*.47);
        if(b.x>425)stamp(c,paint,b.x+3,b.y+9,5,6,alpha*spread*.45);
      }else if(group===2){
        stamp(spill,paint,b.x,675,42,19,alpha*spread*.82);
        // The actual garland colour grazes the rack lip below each bulb.
        if(fxSettings.cinematicDetail && i%2===0)
          stamp(spill,paint,b.x,693,25,5,alpha*spread*.44);
      }
    }
    c.globalAlpha=Math.min(1,a*1.38);
    c.fillStyle=vintage?(a<.28?'#ff9d45':'#fff0c6'):'#f7ffff';
    c.beginPath();c.ellipse(b.x,b.y,1.85*size,2.55*size,0,0,tau);c.fill();
  }
  c.restore();
}

export function createChristmasRenderer(settings,onError){
  let scene,loading=false;
  function request(){
    if(loading)return;
    loading=true;
    const image=new Image();
    const wall=new Image();
    image.src='assets/seasons/christmas.webp';
    wall.src='assets/seasons/corner.webp';
    Promise.all([image.decode(),wall.decode()]).then(()=>{
      scene=makeScene(image,wall);
    }).catch(()=>{loading=false;onError();});
  }
  function draw(c,dt,reduced,energy,lowPower){
    if(!scene){request();return;}
    c.save();
    c.drawImage(scene.side,1571,0);
    c.drawImage(scene.cable,380,150);
    c.drawImage(scene.mantel,426,588);
    c.globalCompositeOperation='lighter';
    for(let i=0;i<3;i++)illuminate(c,scene.strings[i],settings.strings[i],dt,reduced,energy,i,lowPower);
    c.restore();
  }
  function table(c){
    if(scene)c.drawImage(scene.saucer,830,925);
  }
  function city(c,dt,reduced,energy,lowPower,night,cut){
    if(!scene)return;
    c.save();
    c.globalCompositeOperation='lighter';
    c.globalAlpha=.27+.73*night;
    illuminate(c,scene.strings[3],settings.strings[3],dt,reduced,energy,3,lowPower,cut);
    c.restore();
  }
  return {draw,table,city,invalidate(group){scene?.strings.forEach((s,i)=>{if(i===group || group===groups.length)s.dirty=true;});}};
}
