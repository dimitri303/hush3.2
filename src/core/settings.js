// v3.1: remember the room between visits (localStorage).
// Music is never restored as playing: browsers block sound before a click.

const KEY = 'hush.settings.v1';
const FIELDS = ['theme', 'lampOn', 'tvOn', 'tvCh', 'timeMode', 'timeCycle', 'winOpen', 'musicSource', 'radioStation', 'musicTrack'];

export function restoreSettings(state) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { saved = null; }
  if (!saved || typeof saved !== 'object') return;
  for (const k of FIELDS) {
    if (k in saved && typeof saved[k] === typeof state[k]) state[k] = saved[k];
  }
  if (!['day', 'sunset', 'night', 'auto'].includes(state.timeMode)) state.timeMode = 'auto';
  if (![0, 1, 2, 3].includes(state.tvCh)) state.tvCh = 1;
  if (![0,1,2].includes(state.musicTrack)) state.musicTrack=0;
  if (state.timeCycle) { state.cycleAt = performance.now(); state.cycleMinutesBase = state.currentMinutes; }
  // A manual weather choice is only kept when live weather is off
  if (!state.weatherLive && saved.weather && typeof saved.weather === 'object') {
    for (const k of Object.keys(state.weather)) state.weather[k] = !!saved.weather[k];
  }
  state.winAnim = state.winOpen ? 1 : 0;
}

let _last = '';
export function saveSettings(state) {
  const out = {};
  for (const k of FIELDS) out[k] = state[k];
  out.weather = { ...state.weather };
  const json = JSON.stringify(out);
  if (json === _last) return;
  _last = json;
  try { localStorage.setItem(KEY, json); } catch { /* private mode or full: ignore */ }
}
