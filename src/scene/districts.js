// Times are local to the apartment clock. x and y are in the 1920x1080 scene.
export const districts = ['West Exchange', 'Kasane Terraces', 'Lantern Row', 'East Yard'];
export function districtAt(x, y) {
  if (x < 792 && y < 476) return 0;
  if (x < 1035) return 1;
  if (x < 1212) return 2;
  return 3;
}

// The six tiles of campaigns.webp, in reading order. Negative IDs are the
// original painted screen and a powered-down screen, respectively.
export const brands = [
  { name: 'Yoru', rgb: [242, 144, 66] },
  { name: 'Relay', rgb: [97, 182, 236] },
  { name: 'Kasane', rgb: [243, 158, 120] },
  { name: 'Side B', rgb: [230, 75, 70] },
  { name: 'East Yard', rgb: [110, 203, 175] },
  { name: 'Ito', rgb: [187, 185, 204] },
];
export const ORIGINAL = -1, DARK = -2;
const slots = [157, 229, 131, 193];
export function campaignAt(screen, hour, seconds) {
  const h = hour % 24;
  const slot = Math.floor(seconds / slots[screen]);
  switch (screen) {
    case 0: // The Exchange leases its screen to the flats after the offices close.
      if (h >= 1 && h < 6) return DARK;
      return (slot + (h >= 17 && h < 22 ? 1 : 0)) % 2 ? 2 : 1;
    case 1: // Fashion photographs share the square sign with the painted fish.
      if (h >= 2 && h < 9) return DARK;
      return slot % 3 === 1 ? ORIGINAL : 5;
    case 2:
      if (h >= 2 && h < 7) return DARK;
      if (h >= 7 && h < 19) return ORIGINAL;
      return slot % 3 === 1 ? 0 : 3;
    case 3: // Shipyard takes the early shift before the other three wake.
      if (h >= 0.5 && h < 4.5) return DARK;
      return h >= 6 && slot % 3 === 2 ? ORIGINAL : 4;
    default: return ORIGINAL;
  }
}

// Return null to retain the individual occupant's existing schedule.
// The same time offset applies to an entire floor, with a small per-room delay.
export function districtLight(x, y, hour, variation) {
  const h = hour % 24;
  const floor = Math.floor(y / 5);
  switch (districtAt(x, y)) {
    case 0: {
      const close = 20.75 + ((floor * 13) % 19) / 10 + variation * 0.24;
      if (h > close && h < 23.9 && variation > 0.16) {
        // A cleaner moves down the tall west tower after the evening shift.
        const visit = 22 + (floor - 50) / 24;
        return x < 668 && h >= visit && h < visit + 0.12;
      }
      return null;
    }
    case 1:
      // The same few early commuters return to their kitchens every morning.
      if (y > 465 && variation < 0.24 && h >= 4.8 + variation * 4 && h < 6.3) return true;
      return null;
    case 2:
      if (y >= 491 && y < 575) {
        if (h >= 19 || h < 2) return variation < 0.82;
        if (h < 7) return h < 2 + 0.35 * variation || variation < 0.035;
      }
      return null;
    case 3:
      // Loading bays open in succession from the eastern edge.
      if (y > 440 && h >= 4 && h < 6) return h > 4.5 + (1498 - x) / 420 + variation * 0.18;
      if (y > 440 && h < 4 && variation < 0.13) return true;
      return null;
  }
}

export function shiftStrength(hour) {
  const h = hour % 24;
  return Math.max(0, 1 - Math.abs(h - 5.25) / 0.75);
}

// Share the near buildings between the rail clipping path and the sound engine.
export const railGaps = [[0,70],[95,205],[254,341],[406,513],[547,637],[705,770],[832,881],[944,1054]];
export const carPitch = 25.4;
export function exposedTrain(tr) {
  const head = tr.x * 1071, length = tr.cars * carPitch;
  const left = tr.dir > 0 ? head - length : head;
  let visible = 0;
  for (const [a, b] of railGaps) visible += Math.max(0, Math.min(b, left + length) - Math.max(a, left));
  return Math.min(1, visible / length);
}

export const BLACKOUT_ZONES = [
  { x: 545, y: 258, w: 113, h: 210 },  // left tall tower
  { x: 866, y: 330, w: 80, h: 150 },   // centre spire
  { x: 1214, y: 345, w: 110, h: 140 }, // right block
  { x: 1378, y: 440, w: 70, h: 100 },  // far right
];

// Restore only occupied rooms as power returns from the ground floor up.
export function powerCutAt(event, x, y, delay = 0) {
  if (!event) return false;
  const zone = BLACKOUT_ZONES[event.seed % BLACKOUT_ZONES.length];
  if (x < zone.x || x > zone.x + zone.w || y < zone.y || y > zone.y + zone.h) return false;
  const floor = 1 - (y - zone.y) / zone.h;
  return event.t / event.dur < 0.65 + 0.35 * (floor * 0.9 + delay * 0.1);
}
