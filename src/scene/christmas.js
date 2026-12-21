export const groups = ['Tree', 'Window', 'Garland', 'City'];
export const palettes = {
  'Vintage Christmas': ['#ff3923','#ffad37','#00ca79','#408bff','#ffca67'],
  'Warm White': ['#ffbe69','#ffcf87','#ffb561'],
  'Winter Frost': ['#e5f7ff','#498bff','#8bddff'],
  Traditional: ['#ff2914','#13bf52','#ffbd47'],
  Champagne: ['#ffc55a','#fff2c9','#ffa241'],
  'Cyber Christmas': ['#c03aff','#00caff','#ff2687'],
  'Candy Cane': ['#ff241e','#fff0d5'],
  Custom: ['#ff4128','#ffbe52','#3aa8ff','#ae38ff']
};
export const modes = ['Steady On','Twinkle','Slow Glow','Sequential','Chasing','Waves',
  'Alternating','Colour Fade','Combination','Music Reactive'];
export const key = 'hush.christmas.v1';
export function defaults(i) {
  return {power:true, palette:i===3 ? 'Champagne' : i ? 'Warm White' : 'Vintage Christmas', custom:[...palettes.Custom],
    mode:['Twinkle','Steady On','Slow Glow','Twinkle'][i], brightness:[85,55,40,76][i], speed:[35,35,22,24][i],
    glow:65, saturation:90, bulb:'Incandescent'};
}
export function restore(data) {
  const season = ['Original','Christmas 1985','Automatic'].includes(data?.season) ? data.season : 'Original';
  const strings = groups.map((_,i)=>{
    const s=defaults(i), saved=data?.strings?.[i];
    if (!saved) return s;
    if (typeof saved.power==='boolean') s.power=saved.power;
    if (Object.hasOwn(palettes,saved.palette)) s.palette=saved.palette;
    if (modes.includes(saved.mode)) s.mode=saved.mode;
    if (saved.bulb==='LED') s.bulb='LED';
    for(const k of ['brightness','speed','glow','saturation'])
      if(Number.isFinite(saved[k])) s[k]=Math.max(0,Math.min(100,saved[k]));
    s.custom=s.custom.map((c,j)=>/^#[0-9a-f]{6}$/i.test(saved.custom?.[j]) ? saved.custom[j] : c);
    return s;
  });
  return {season,strings};
}
export function inSeason(season,date=new Date()){
  return season==='Christmas 1985' || (season==='Automatic' &&
    (date.getMonth()===11 || (date.getMonth()===0 && date.getDate()<=5)));
}
export function edit(strings,group,field,value) {
  strings.forEach((s,i)=>{
    if(group!==i && group!==groups.length) return;
    if(field==='reset') strings[i]=defaults(i);
    else if(field==='custom') {s.custom[value.index]=value.colour; s.palette='Custom';}
    else s[field]=value;
  });
}
const tau=2*Math.PI;
export function pattern(mode,t,i,n,phase,energy){
  const p=i/n;
  switch(mode) {
    case 'Twinkle': return .45+.55*Math.pow(.5+.5*Math.sin(phase*37+t*(2+phase*3)),2);
    case 'Slow Glow': return .24+.76*(.5+.5*Math.cos(t*1.6));
    case 'Sequential': return p<(t*.28)%1 ? 1 : .045;
    case 'Chasing': return (i+Math.floor(t*6))%6<2 ? 1 : .05;
    case 'Waves': return .12+.88*(.5+.5*Math.cos(t*3-p*4*tau));
    case 'Alternating': return (i+Math.floor(t*1.6))%2 ? .06 : 1;
    case 'Music Reactive': return Math.min(1,.1+.6*energy.bass+
      energy.mid*(.5+.5*Math.sin(t*5-p*tau*3)) + Math.max(0,energy.treble*2-phase)*.75);
    default:return 1;
  }
}
