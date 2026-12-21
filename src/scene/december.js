// Positions relative to the 1071 × 473 city crop. Bulbs are attached to
// existing cornices, antenna masts and balconies, behind the weather.
export function winterLights(){
  const points=[];
  function lamp(x,y,size=.43){
    const phase=(Math.sin((points.length+1)*37.29)+1)/2;
    points.push({x:x+427,y:y+178,phase,level:0,size:size*(.84+.32*phase)});
  }
  function string(x,y,endX,endY,count,sag=0,size=.43){
    for(let i=0;i<count;i++){
      const u=i/count;
      lamp(x+(endX-x)*u,y+(endY-y)*u+4*sag*u*(1-u),size);
    }
  }
  // The Exchange's folded glass crown.
  string(111,67,136,58,5);
  string(136,58,242,66,19);
  string(121,27,148,28,5);
  string(148,28,178,14,6);
  string(178,14,190,42,5);
  // Suspended tree on the central mast. Three tiers and a five-point star.
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5-Math.PI/2, r=i%2?3.6:8;
    lamp(470+Math.cos(a)*r,71+Math.sin(a)*r,.54);
  }
  for(let k=0;k<3;k++){
    const top=81+k*15, base=top+22, half=11+k*7;
    string(470,top,470-half,base,5+k,0,.45);
    string(470+half,base,470,top,5+k,0,.45);
    string(470-half,base,470+half,base,6+3*k,3,.4);
  }
  // East Yard roof truss, strands draped from the roof's support pylons.
  for(let i=0;i<3;i++)string(783+39*i,155-i,822+39*i,154-i,9,12,.52);
  string(785,177,898,169,21,0,.35);
  // Neighbours light their balconies in different districts.
  for(const [x,y,len] of [[38,310,36],[178,275,63],[289,235,34],[384,377,26],
    [556,276,37],[587,302,26],[668,292,43],[819,320,50],[944,303,49],[1002,379,27]])
    string(x,y,x+len,y,Math.ceil(len/5),3,.39);
  return points;
}

export const DECEMBER = -3;
export const winterFilm = {name:'December in Tokyo',rgb:[246,111,82]};

// An opening poster, a later supporting billboard and a second portrait.
// Leave the stage clear for the scheduled Vesper premiere and overnight curfews.
export function winterSlot(seconds,hour,premiere){
  if(premiere || (hour>=1 && hour<6)) return null;
  const t=seconds%180;
  if(t<34) return 'coat';
  if(t>=46 && t<74) return 'wide';
  if(t>=99 && t<125) return 'umbrella';
  if(t>=139 && t<159) return 'west';
  return null;
}
