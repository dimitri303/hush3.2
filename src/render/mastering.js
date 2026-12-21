// Hush mastering: a small, reversible set of room-scale adjustments, not new effects.
export const MASTER = Object.freeze({
  indoorHaze: .75, windowSpill: .8, floorSheen: .8, tableSheen: .8,
  shadowTint: .8, matteSheen: .7, floorReflection: .8,
});
export const masterScale = (on, key) => on ? MASTER[key] : 1;

// Coarse light envelope for cached passes; the local lamp sprite still follows
// the continuous envelope. Quantisation avoids repainting on every small flicker.
export function lampEnvelope(state) {
  const level = state.lampGlow ?? Number(state.lampOn);
  return Math.round(Math.max(0, Math.min(1, level)) * 8) / 8;
}
export function tvEnvelope(state) { return state.tvOn ? 1 : 0; }
export function settle(current, target, dt, rate, reduced = false) {
  if (reduced) return target;
  const next = current + (target - current) * -Math.expm1(-Math.max(0, dt) * rate);
  return Math.abs(target - next) < .002 ? target : next;
}
// Let the largest central signs lead; other clips remain fully booked and visible.
export function signEmission(index, master = true) {
  return master ? ([.82, .90, 1, .87][index] ?? 1) : 1;
}
