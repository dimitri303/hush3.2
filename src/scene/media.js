import { films, studio } from './films.js';
// Each broadcast is followed by a booking on one sign. Offset the repeat
// without random choices during rendering. Time stops with the apartment.
export const campaigns = [
  { name:'Midnight Coffee Co.', line:'For the last train home', rgb:[242,144,66] },
  { name:'KASEN', line:'Hear the room', rgb:[97,182,236] },
  { name:'LUMEN', line:'A little more daylight', rgb:[243,158,120] },
  { name:'Side B', line:'After midnight', rgb:[230,75,70] },
  { name:'Metrolink 88', line:'Across the harbour', rgb:[110,203,175] },
  { name:'VELA', line:'Some things are impossible to forget', rgb:[187,185,204] },
];
export const artwork = [...campaigns,
  {...campaigns[5], rgb:[196,63,79]}, {...campaigns[5], rgb:[235,161,92]},
  {name:studio,film:films[4],rgb:[220,98,69]},
  {name:studio,film:films[5],rgb:[95,177,220]}];
const rotation = [6,1,4,9,0,2,8,3];
export const broadcast = { tv:-1, sign:-1, screen:-1, fade:0, brand:0 };
export function tune(t, enabled) {
  const slot = Math.floor(t/360), age = t%360;
  const id = rotation[slot%rotation.length];
  const start = 104 + (slot*73)%135;
  broadcast.brand = id;
  broadcast.tv = enabled && age>=36 && age<51 ? (age<42 && id===6 ? id^1 : id) : -1;
  broadcast.fade = Math.max(0,Math.min(1,age-36,51-age,id===6 ? Math.abs(age-42) : 1));
  broadcast.screen = [1,0,3,2][slot%4];
  broadcast.sign = enabled && age>=start && age<start+70 ? id : -1;
}

// Offsets are relative to the event, never to the user's wall clock.
export function premiereAt(a,fx,reduced) {
  broadcast.premiere=null;
  if(!a || reduced || !fx.airship || !fx.premiere || !fx.campaigns || !fx.broadcasts || !fx.rareEvents) return;
  broadcast.premiere=a;
  broadcast.brand=8;
  broadcast.sign=-1;
  broadcast.tv=a.t>=14 && a.t<30 ? 8 : -1;
  broadcast.fade=Math.max(0,Math.min(1,a.t-14,30-a.t));
}
export function cityBooking(i,normal) {
  if(normal===-2) return normal;
  const a=broadcast.premiere;
  if(a){
    const start=[37,5,68,96][i];
    return a.t>=start && a.t<a.dur-start*.45 ? [7,8,8,6][i] : normal;
  }
  return broadcast.screen===i && broadcast.sign>=0 ? broadcast.sign : normal;
}
