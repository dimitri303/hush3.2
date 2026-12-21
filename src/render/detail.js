// Cinematic detail: local, source-driven light. No full-frame filters or new pass.
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export function flightGlint(car, dark) {
  const x = clamp(car.x);
  // Only the lower, larger traffic is near enough to graze the window.
  const proximity = clamp((car.size - 1.65) / .65);
  return { x, level: .11 * proximity ** 2 * Math.sin(Math.PI * x) ** 2 * clamp(dark) };
}
export function pictureColour(data) {
  let r = 0, g = 0, b = 0;
  for (let i=0; i<data.length; i+=4) { r+=data[i]; g+=data[i+1]; b+=data[i+2]; }
  const n = Math.max(1, data.length / 4);
  r/=n; g/=n; b/=n;
  return { r, g, b, lum: (.2126*r + .7152*g + .0722*b)/255 };
}
export function roomBalance(state, volume) {
  // Don't duck the listener's programme or alter saved volume choices.
  const music = state.musicOn ? clamp(volume.music) : 0;
  const tv = state.tvOn ? clamp(volume.tv) : 0;
  return { city: 1 - .12*music - .06*tv, rain: 1 - .07*music - .04*tv };
}
export function themeVeil(p) {
  return .18 * Math.sin(Math.PI * clamp(p)) ** 2;
}
export function thunderPan(x, near) {
  return clamp((x-.5)*1.1*(.55+.45*clamp(near)), -.55, .55);
}

// Small, bounded palette cache: sprites are created once per quantised colour,
// never in proportion to the number of frames. Soft pools need only 48 pixels.
const pools = new Map();
export function softPool(cx, x, y, rx, ry, colour, amount, angle = 0) {
  if (amount < .001) return;
  let sprite = pools.get(colour);
  if (!sprite) {
    sprite = document.createElement('canvas');
    sprite.width = sprite.height = 48;
    const g = sprite.getContext('2d');
    // Keep the original pool's soft linear falloff rather than an opaque halo.
    const full = g.createRadialGradient(24,24,0,24,24,24);
    full.addColorStop(0,colour); full.addColorStop(1,'transparent');
    g.fillStyle=full; g.fillRect(0,0,48,48);
    if (pools.size >= 48) pools.delete(pools.keys().next().value);
    pools.set(colour,sprite);
  }
  cx.save();
  cx.translate(x,y);
  if (angle) cx.rotate(angle);
  cx.globalAlpha = Math.min(1,amount);
  cx.drawImage(sprite,-rx,-ry,2*rx,2*ry);
  cx.restore();
}
export function quantizedColour(r,g,b) {
  return 'rgb('+[r,g,b].map(v=>Math.round(clamp(v,0,255)/32)*32).map(v=>Math.min(255,v)).join(',')+')';
}

// Tiny paper-edge wear only where a sleeve is repeatedly handled.
// Draw in sleeve-local coordinates; the original art is never modified.
let sleeveWear;
export function drawSleeveWear(cx,w,h,lamp) {
  if (!sleeveWear) {
    sleeveWear = document.createElement('canvas'); sleeveWear.width=80; sleeveWear.height=80;
    const g=sleeveWear.getContext('2d');
    g.strokeStyle='rgba(222,190,154,.28)'; g.lineWidth=.7;
    for (const [x,y,len] of [[4,6,6],[4,14,3],[73,5,3],[70,73,6],[7,74,4]]) {
      g.beginPath();g.moveTo(x,y);g.lineTo(x+len,y+.9);g.stroke();
    }
    g.strokeStyle='rgba(12,8,7,.38)';
    g.beginPath();g.moveTo(5,6);g.lineTo(5,24);g.stroke();
  }
  cx.save(); cx.globalAlpha=.35+.65*clamp(lamp);
  cx.drawImage(sleeveWear,-w/2,-h/2,w,h); cx.restore();
}
