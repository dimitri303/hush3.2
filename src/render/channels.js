// A small, independent CRT raster. Both programmes use the apartment clock.
import { images } from '../assets/loader.js';
import { broadcast } from '../scene/media.js';

const {sin, cos, PI} = Math;
const dusk = t => .5 + .5*cos(t*PI/90);
const mix = (a,b,u) => a.map((v,i)=>Math.round(v+(b[i]-v)*u));
const colour = (a,b,u) => 'rgb('+mix(a,b,u)+')';
const clock = t => broadcast.still ? 0 : t;

export function channelLight(ch,t) {
  t=clock(t);
  return ch===0 ? mix([98,156,235],[246,137,112],dusk(t))
    : mix([139,122,213],[255,179,100],(.5+.5*cos((t+.72)*2*PI/2.4))**4);
}

let screen, last, previousChannel;
export function channel(ctx,x,y,w,h,ch,t,low) {
  const rate=low ? 10 : ch===0 ? 15 : 24;
  const tick=Math.floor(clock(t)*rate);
  if(!screen){
    screen=document.createElement('canvas');
    screen.width=screen.height=216;
  }
  const key=tick+':'+low+':'+!!images.cityNight?.naturalWidth;
  if(key!==last || previousChannel!==ch){
    const c=screen.getContext('2d');
    c.setTransform(2,0,0,2,0,0);
    const time=tick/rate;
    if(ch===0) lake(c,time,low);
    else expressway(c,time,low);
    last=key;
    previousChannel=ch;
  }
  ctx.drawImage(screen,x,y,w,h);
}

function wash(c,y,b,top,bottom){
  const g=c.createLinearGradient(0,y,0,b);
  g.addColorStop(0,top);
  g.addColorStop(1,bottom);
  c.fillStyle=g;
  c.fillRect(0,y,108,b-y);
}
function disc(c,x,y,r,fill){
  c.fillStyle=fill;
  c.beginPath();
  c.arc(x,y,r,0,2*PI);
  c.fill();
}
function glow(c,x,y,r,fill){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,fill);
  g.addColorStop(1,'transparent');
  c.fillStyle=g;
  c.fillRect(x-r,y-r,r*2,r*2);
}

function lake(c,t,low){
  const u=dusk(t), x=66+12*sin(t*.035), y=23+13*u;
  const horizon=colour([82,155,192],[255,166,98],u);
  wash(c,0,66,colour([6,10,44],[81,46,104],u),horizon);
  c.globalAlpha=1-u;
  c.fillStyle='#ffeac8';
  for(let i=0;i<40;i++)c.fillRect(i*43%109,i*i*23%46,.7,.7);
  c.globalAlpha=1;
  c.globalAlpha=.48;
  glow(c,x,y,33,colour([77,158,211],[233,144,94],u));
  c.globalAlpha=1;
  disc(c,x,y,10+u*3,colour([192,239,255],[255,225,143],u));
  c.fillStyle='#ffe1ce32';
  for(let i=0;i<10;i++)c.fillRect((t*(.4+i*.07)+i*63)%160-50,16+i*17%34,22+i*3,.7);
  // Three staggered ridgelines, separated by bands of mist.
  for(let j=0;j<3;j++){
    const base=48+8*j;
    c.beginPath();
    c.moveTo(0,66);
    for(let i=0;i<=108;i++){
      const p=i+j*42+sin(t*.04)*(1+j);
      c.lineTo(i,base-(2.7-j)*Math.abs(5*sin(p*.054)+2*cos(p*.145)+.48*sin(p*.78)));
    }
    c.lineTo(108,66);
    c.fillStyle=['#43356480','#302958bc','#141731'][j];
    c.fill();
    if(j<2)wash(c,base-6,base+2,'transparent','#ffe3cf22');
  }
  wash(c,66,108,horizon,'#10122c');
  // Broken vertical path of light across the water.
  for(let i=0;i<(low?44:90);i++){
    const d=i*19%43;
    c.fillStyle=i%3?'#15153352':'#ffefc2b0';
    c.fillRect((i%3 ? i*37%114-6 : x-5+sin(i*17)*d*.17)+sin(t*1.3+i)*2,66+d,4+i%11,.45+d*.012);
  }
  const boat=(t*1.3+42)%154-23;
  c.fillStyle='#fff3c580';
  c.fillRect(boat-16,78,29,.5);
  c.fillStyle='#10112a';
  c.fillRect(boat,75,14,2);
  c.fillRect(boat+4,72,7,3);
  c.fillRect(boat+6,69,.8,4);
  c.fillStyle='#ffcc80';
  for(let j=0;j<3;j++)c.fillRect(boat+5+j*2,73,1,1);
  glow(c,boat+9,74,5,'#ffae5466');
  for(let i=0;i<3;i++){
    const bx=122-(t*2.1+79)%155+i*5, by=27+sin(t*.42+i)*2+i*2;
    c.strokeStyle='#201830';
    c.lineWidth=.7;
    c.beginPath();c.moveTo(bx-2,by-cos(t*3+i));c.lineTo(bx,by+1);c.lineTo(bx+2,by-cos(t*3+i));c.stroke();
  }
}

function expressway(c,t,low){
  const bend=14*sin(t*.19)+5*sin(t*.37);
  const centre=d=>54+bend*(1-d)**2;
  wash(c,0,52,'#090921','#b24a79');
  disc(c,83-bend*.4,19,7,'#ffcdab');
  if(images.cityNight?.naturalWidth)c.drawImage(images.cityNight,-25+bend*.7,-18,154,80);

  // Waterfront below the elevated road.
  c.fillStyle='#101027';
  c.fillRect(0,50,108,58);
  for(let i=0;i<46;i++){
    const x=(i*37+1.25*centre(0))%111;
    c.fillStyle=i%3?'#d467855e':'#62c3ef80';
    c.fillRect(x,51+i%4,1.7,.7);
    c.fillRect(x,57+i%5,.6,2+i%8);
  }
  // Project lane boundaries into strips. Dashes accelerate towards the viewer.
  for(let i=0;i<36;i++){
    const d=i/36, m=centre(d), w=d*64, y=50+d*58;
    c.fillStyle=colour([83,42,86],[16,15,34],d);
    c.fillRect(m-w,y,w*2,2);
    for(const side of [-1,1]){
      c.fillStyle='#f3b48b';
      c.fillRect(m+side*w,y,.6+d,2);
      c.fillStyle='#342643';
      c.fillRect(m+side*w,y-10*d,side*(2+d*9),3);
      c.fillStyle='#a490b2';
      c.fillRect(m+side*w,y-10*d,side*(1+d*3),2);
      if((3/(d+.01)+(t%60)*2)%2<1){
        c.fillStyle='#f0cacc';
        c.fillRect(m+side*w*.32,y,.5+1.5*d,1.7);
      }
    }
  }
  for(let i=8;i>=1;i--){
    const d=1/(i-(t/2.4)%1+.1);
    if(d>1.12)continue;
    for(const s of [-1,1]){
      const x=centre(d)+s*70*d, y=50-62*d;
      c.fillStyle='#191426';
      c.fillRect(x,y,1.8*d,114*d);
      c.fillRect(x-s*13*d,y,s*14*d,2*d);
      glow(c,x-s*12*d,y,22*d,'#ff8c38cc');
      c.fillStyle='#ffe4a2';
      c.fillRect(x-s*12*d,y,6*d,2.7*d);
      c.fillStyle='#ffa75045';
      c.fillRect(centre(d)+s*51*d,50+46*d,3*d,20*d);
    }
  }
  const z=1/(.25+(1-(t/19)%1)*8);
  if(z<1.3){
    c.save();c.translate(centre(z),50-55*z);c.scale(z,z);
    c.fillStyle='#160f26';c.fillRect(-76,0,152,4);
    c.fillRect(-70,0,3,103);
    c.fillRect(67,0,3,103);
    c.fillStyle='#15726d';c.fillRect(-38,-13,69,19);
    c.fillStyle='#ffffdb';c.font='bold 10px sans-serif';c.textAlign='center';
    c.fillText('↖  EAST YARD',-4,0,63);
    c.restore();
  }
  for(const lane of [1,0,-1]){
    const d=lane===0?.45+.14*sin(t*.46):.12+.53*(.5+.5*sin(t*(lane===1?.29:.18)+lane))**2;
    const m=centre(d)+lane*42*d, y=50+58*d;
    c.fillStyle='#09081a';
    c.fillRect(m-15*d,y-10*d,30*d,11*d);
    c.fillRect(m-10*d,y-15*d,20*d,7*d);
    c.fillStyle='#6a455e';c.fillRect(m-8*d,y-14*d,16*d,4*d);
    for(const s of [-1,1]){
      const x=m+10*d*s;
      glow(c,x,y-6*d,11*d,'#ff2525cd');
      c.fillStyle='#ff6148';c.fillRect(x-4*d,y-7*d,8*d,2.8*d);
      c.fillStyle='#ff392958';c.fillRect(x-2*d,y+2*d,4*d,18*d);
    }
  }
  if(!low){
    c.fillStyle='#f5d8ff55';
    for(let i=0;i<39;i++)c.fillRect(i*47%109,(i*67+t*(39+i))%114-5,.45,2+i%4);
  }
}
