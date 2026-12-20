// v3.2 immersion pass: the environment debug panel.
// Debug mode only (Ctrl+Shift+G), then E. Loaded on first use like the other
// panels. Lets each new system be judged on its own: effect toggles, an
// environment time override, rare event triggers, audio layer isolation,
// storm and train controls, and live costs/counters.

import { billboardLight } from '../render/city-fx.js';
import { EVENT_NAMES } from '../scene/events.js';

export function initEnvPanel(d) {
  const { env, events, envDebug, fx, setFx, envAudioDebug, glassDebug, glassStats, occupancyStats, painted, getWorkMs, updateUiState } = d;
  const el = document.createElement('div');
  el.id = 'env-panel';
  el.style.cssText = 'position:fixed;top:10px;right:10px;width:300px;max-height:92vh;overflow:auto;z-index:9999;background:rgba(8,8,14,.92);color:#cfe;font:11px/1.45 monospace;padding:10px;border:1px solid #345;border-radius:6px;';
  document.body.appendChild(el);

  const FX_KEYS = ['campaigns', 'cityRoutine', 'trains', 'passingLight', 'neonSpill', 'glassDrops', 'glassReflect', 'condensation', 'lightningRoom', 'tvLight', 'cityReflections', 'ventSteam', 'rareEvents', 'roomSounds', 'objectSounds'];
  const btn = (label, on, fn, title = '') => `<button data-k="${fn}" title="${title}" style="margin:2px;padding:2px 6px;font:10px monospace;background:${on ? '#2a6' : '#223'};color:#eee;border:1px solid #456;border-radius:3px;cursor:pointer">${label}</button>`;

  function html() {
    const r = env.routine;
    const st = env.storm;
    return `
<b style="color:#8ff">ENVIRONMENT</b> <span style="float:right;cursor:pointer" data-k="close">✕</span>
<div>hour ${env.hour.toFixed(2)} ${envDebug.hourOverride != null ? '(override)' : '(clock)'} · night ${env.night.toFixed(2)} · wet ${env.wetness.toFixed(2)}</div>
<div>routine: office ${r.office.toFixed(2)} homes ${r.homes.toFixed(2)} traffic ${r.traffic.toFixed(2)} trains ${r.trains.toFixed(2)} neon ${r.neon.toFixed(2)} industry ${r.industry.toFixed(2)}</div>
<div style="margin-top:4px">Time override <input type="range" min="-1" max="24" step="0.25" value="${envDebug.hourOverride ?? -1}" data-in="hour" style="width:150px;vertical-align:middle"> ${btn('clock', envDebug.hourOverride == null, 'hourClear')}</div>
<hr style="border-color:#234">
<div>Signs · ${billboardLight.map(l => l.title || '—').join(' · ')}</div>
<b>Effects</b><div>${FX_KEYS.map((k) => btn(k === 'roomSounds' ? 'sill drips' : k, fx[k], 'fx:' + k)).join('')}</div>
<hr style="border-color:#234">
<b>Rare events</b> ${btn('scheduler', !envDebug.eventsPaused, 'evOn')}
<div>${EVENT_NAMES.map((n) => btn(n, !!events.get(n), 'ev:' + n, 'trigger now')).join('')}</div>
<div>active: ${events.active.map((a) => `${a.name} ${a.t.toFixed(0)}/${a.dur.toFixed(0)}s`).join(', ') || 'none'}</div>
<div>elapsed ${(events.elapsed / 60).toFixed(1)} min · last: ${events.log.slice(0, 4).map((l) => l.name + (l.forced ? '*' : '')).join(', ') || '-'}</div>
<hr style="border-color:#234">
<b>Storm & trains</b>
<div>${btn('strike near', false, 'strikeNear')}${btn('strike far', false, 'strikeFar')}${btn('train →', false, 'train1')}${btn('train ←', false, 'train-1')}${btn('soak glass', false, 'soak')}${btn('dry glass', false, 'dry')}</div>
<div>storm energy ${st.energy.toFixed(2)} · last strike ${st.last ? `${st.last.km.toFixed(1)} km, thunder +${st.last.delay.toFixed(1)}s` : '-'}</div>
<div>trains: ${env.trains.map((t) => `${t.dir > 0 ? '→' : '←'} ${t.x.toFixed(2)} ${t.state}`).join(' | ') || 'none'} · next in ${env.nextTrain.toFixed(0)}s</div>
<hr style="border-color:#234">
<b>Audio layers</b>
<div>${Object.keys(envAudioDebug.layers).map((k) => btn(k, envAudioDebug.layers[k], 'au:' + k)).join('')}</div>
<hr style="border-color:#234">
<b>Debug views</b> ${btn('city cells & routes', envDebug.showCityLife, 'showCity')}
<hr style="border-color:#234">
<b>Cost</b>
<div>render work ${getWorkMs().toFixed(1)} ms/frame (avg)</div>
<div>painted windows ${painted.debug.count} (found in ${painted.debug.ms} ms) · dark ${occupancyStats.dark} · overlay rebuilds ${occupancyStats.rebuilds} (${occupancyStats.lastMs} ms)</div>
<div>glass beads ${glassStats.beads} · running ${glassStats.runners} · layer ${glassStats.layerMs} ms (3 Hz)</div>
<div>passing lights ${env.passing.length}</div>
<div style="margin-top:6px">${btn('reset to defaults', false, 'reset')}</div>`;
  }

  function render() { if (el.style.display !== 'none') el.innerHTML = html(); }
  el.addEventListener('click', (e) => {
    const k = e.target?.dataset?.k;
    if (!k) return;
    if (k === 'close') el.style.display = 'none';
    else if (k === 'hourClear') envDebug.hourOverride = null;
    else if (k.startsWith('fx:')) { const key = k.slice(3); setFx(key, !fx[key]); updateUiState(); }
    else if (k === 'evOn') envDebug.eventsPaused = !envDebug.eventsPaused;
    else if (k.startsWith('ev:')) { const n = k.slice(3); const a = events.get(n); if (a) a.t = a.dur; else events.start(n, { force: true }); }
    else if (k === 'strikeNear') env.strike({ km: 1.5 });
    else if (k === 'strikeFar') env.strike({ km: 12 });
    else if (k === 'train1' || k === 'train-1') env.spawnTrain({ dir: k === 'train1' ? 1 : -1 });
    else if (k === 'soak') glassDebug('soak');
    else if (k === 'dry') glassDebug('clear');
    else if (k.startsWith('au:')) { const n = k.slice(3); envAudioDebug.layers[n] = !envAudioDebug.layers[n]; }
    else if (k === 'showCity') envDebug.showCityLife = !envDebug.showCityLife;
    else if (k === 'reset') {
      envDebug.hourOverride = null; envDebug.showCityLife = false; envDebug.eventsPaused = false;
      for (const key of FX_KEYS) setFx(key, true);
      for (const n of Object.keys(envAudioDebug.layers)) envAudioDebug.layers[n] = true;
      updateUiState();
    }
    render();
  });
  el.addEventListener('input', (e) => {
    if (e.target?.dataset?.in === 'hour') { const v = +e.target.value; envDebug.hourOverride = v < 0 ? null : v; }
  });
  const timer = setInterval(() => { if (!document.activeElement || document.activeElement.tagName !== 'INPUT') render(); }, 500);
  render();
  return {
    toggle() { el.style.display = el.style.display === 'none' ? 'block' : 'none'; render(); },
    destroy() { clearInterval(timer); el.remove(); },
  };
}
