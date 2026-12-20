import { films, studio } from './films.js';
// Each broadcast is followed by a booking on one sign. Offset the repeat
// without random choices during rendering. Time stops with the apartment.
export const campaigns = [
  { name:'YORU', line:'Japanese whisky', rgb:[242,144,66] },
  { name:'RELAY', line:'Hear the room', rgb:[97,182,236] },
  { name:'KASANE', line:'Terrace residences', rgb:[243,158,120] },
  { name:'Side B', line:'After midnight', rgb:[230,75,70] },
  { name:'SORAI GT', line:'Rise above traffic', tile:0, rgb:[118,160,246] },
  { name:'ITO', line:'Collection No. 85', rgb:[187,185,204] },
];
export const artwork = [...campaigns,
  {name:'VELA', line:'Nocturne', rgb:[196,63,79]}, {name:'VELA', line:'Nocturne', rgb:[235,161,92]},
  {name:studio,film:films[4],rgb:[220,98,69]},
  {name:studio,film:films[5],rgb:[95,177,220]},
  {name:'Cocoa Cola', line:'Ice cold. All night.', tile:1, rgb:[247,67,52]},
  {name:'NARU', line:'Cybernetics', tile:2, rgb:[100,212,192]},
  {name:'RED ORBIT', line:'Weekends on Mars', tile:3, rgb:[240,131,81]}
];
const rotation = [1,4,6,10,2,8,11,5,9,12,0,3];
export const broadcast = { tv:-1, sign:-1, screen:-1, fade:0, brand:0 };
export function tune(t, enabled, block=0) {
  const slot = Math.floor(t/180), age = t%180;
  const id = rotation[(slot+3*block)%rotation.length];
  const start = 65 + (slot*17)%44;
  broadcast.brand = id;
  broadcast.time = t;
  broadcast.progress = Math.max(0,Math.min(1,(age-36)/12));
  broadcast.tv = enabled && age>=36 && age<48 ? (age<42 && id===6 ? id^1 : id) : -1;
  broadcast.fade = Math.max(0,Math.min(1,age-36,48-age,id===6 ? Math.abs(age-42) : 1));
  broadcast.screen = [1,0,3,2][slot%4];
  broadcast.sign = enabled && age>=start && age<start+55 ? id : -1;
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
