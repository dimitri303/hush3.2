// v3.1: the one Settings menu (bottom-left ⚙, the room clock, or M).
// Chips with data-time / data-weather / data-theme / data-tvch / data-res / data-fps
// are wired by controls.js and app.js like the focus cards; this module adds the
// menu-only actions, the volume sliders and open/close behaviour.
import { getVolume, setVolume } from '../audio/engine.js';
import { FX_LIST, fxSettings, setFx } from '../render/scene-fx.js';

const CLOCK_KEY = 'hush.clock.v1';

export function createMenu({ state, UI, updateUiState, showLabel, onAudioInteract, onVesper, refreshLiveWeather }) {
  const menu = UI.wmUi;
  if (!menu) return { sync() {}, open() {}, close() {}, isOpen: () => false };

  const isOpen = () => menu.classList.contains('show');

  // v3.1: while closed the panel is inert, so Tab can't land on hidden controls.
  // The ⚙ button, the clock and M all just toggle the 'show' class, so watch
  // it here: remember what had focus on open, and give focus back on close.
  let _returnFocus = null;
  const syncOpenState = () => {
    const open = isOpen();
    if (open === !menu.inert) return;
    menu.inert = !open;
    UI.wm?.setAttribute('aria-expanded', String(open));
    if (open) {
      _returnFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    } else if (menu.contains(document.activeElement)) {
      (_returnFocus && document.contains(_returnFocus) ? _returnFocus : UI.wm)?.focus({ preventScroll: true });
      _returnFocus = null;
    }
  };
  new MutationObserver(syncOpenState).observe(menu, { attributes: true, attributeFilter: ['class'] });
  menu.inert = !isOpen();
  const open = () => { menu.classList.add('show'); syncSliders(); };
  const close = () => menu.classList.remove('show');
  const toggle = () => (isOpen() ? close() : open());

  // Remember the on-screen clock choice
  try { if (localStorage.getItem(CLOCK_KEY) === '1' && UI.clock) UI.clock.style.display = ''; } catch {}

  const live = () => state.weatherLive && !state.timeCycle && state.timeMode==='auto'
    && fxSettings.cityRoutine && fxSettings.rareEvents;
  const actions = {
    world: () => {
      const enable=!live();
      state.timeCycle=false;
      state.timeMode=enable ? 'auto' : state.currentMinutes<360 || state.currentMinutes>=1200 ? 'night'
        : state.currentMinutes>=1020 ? 'sunset' : 'day';
      state.weatherLive=enable;
      try { localStorage.setItem('hush.weatherLive',enable?'1':'0'); } catch {}
      setFx('cityRoutine',enable);
      setFx('rareEvents',enable);
      if(enable) refreshLiveWeather?.();
      showLabel(enable?'[ LIVE WORLD · LONDON ]':'[ MANUAL WORLD ]','#c7f0ff');
    },
    'weather-live': () => {
      onAudioInteract?.();
      state.weatherLive = !state.weatherLive;
      try { localStorage.setItem('hush.weatherLive', state.weatherLive ? '1' : '0'); } catch {}
      showLabel(state.weatherLive ? '[ LIVE WEATHER ]' : '[ LIVE WEATHER OFF ]', '#c7f0ff');
      if (state.weatherLive) refreshLiveWeather?.();
    },
    'weather-clear': () => {
      state.weatherLive = false;
      try { localStorage.setItem('hush.weatherLive', '0'); } catch {}
      Object.keys(state.weather).forEach((k) => { state.weather[k] = false; });
      showLabel('[ CLEAR ]', '#c7f0ff');
    },
    lamp: () => {
      onAudioInteract?.();
      state.lampOn = !state.lampOn;
      showLabel(state.lampOn ? '[ LAMP ON ]' : '[ LAMP OFF ]', '#ffe2bb');
    },
    window: () => {
      onAudioInteract?.();
      state.winOpen = !state.winOpen;
      showLabel(state.winOpen ? '[ WINDOW OPEN ]' : '[ WINDOW CLOSED ]', '#c7f0ff');
    },
    'tv-off': () => {
      onAudioInteract?.();
      if(!state.tvOn && state.tvCh===3) onVesper?.();
      state.tvOn = !state.tvOn;
    },
    clock: () => {
      if (!UI.clock) return;
      const show = UI.clock.style.display === 'none';
      UI.clock.style.display = show ? '' : 'none';
      try { localStorage.setItem(CLOCK_KEY, show ? '1' : '0'); } catch {}
    },
  };

  menu.querySelectorAll('[data-action]').forEach((el) => el.addEventListener('click', () => {
    actions[el.dataset.action]?.();
    updateUiState();
  }));

  // Optional visual effects (saved)
  const fxLabel = Object.fromEntries(FX_LIST);
  menu.querySelectorAll('[data-fx]').forEach((el) => el.addEventListener('click', () => {
    const k = el.dataset.fx;
    setFx(k, !fxSettings[k]);
    showLabel(`[ ${fxLabel[k] || k} ${fxSettings[k] ? 'ON' : 'OFF'} ]`, '#c7f0ff');
    updateUiState();
  }));

  // Volume sliders (0–150%, saved by the audio engine)
  const sliders = [...document.querySelectorAll('input[data-vol]')];
  const readout = (input) => { const em = input.parentElement.querySelector('em'); if (em) em.textContent = `${input.value}%`; };
  function syncSliders() {
    sliders.forEach((input) => { input.value = String(Math.round(getVolume(input.dataset.vol) * 100)); readout(input); });
  }
  sliders.forEach((input) => input.addEventListener('input', () => {
    onAudioInteract?.();
    setVolume(input.dataset.vol, +input.value / 100);
    syncSliders();
  }));
  syncSliders();

  document.getElementById('menuClose')?.addEventListener('click', (e) => { e.stopPropagation(); close(); });

  // Close on a click outside the menu (the ⚙ button and the clock toggle it themselves)
  document.addEventListener('pointerdown', (e) => {
    if (!isOpen()) return;
    const t = e.target;
    if (menu.contains(t) || UI.wm?.contains(t) || UI.clock?.contains(t)) return;
    close();
  });

  // M opens/closes; Esc closes the menu before it steps back out of a focused object.
  // Capture phase, so Esc on an open menu does not also leave the focus view.
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' && document.activeElement.type !== 'range') return;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return;
    // The Christmas lights editor is a modal dialog: leave its keys (Esc closes it) alone.
    if (document.querySelector('dialog[open]')) return;
    if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      toggle();
    } else if (e.key === 'Escape' && isOpen()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    }
  }, true);

  function sync() {
    const on = (sel, v) => menu.querySelector(sel)?.classList.toggle('on', !!v);
    on('[data-action="world"]',live());
    on('[data-action="weather-live"]', state.weatherLive);
    on('[data-action="weather-clear"]', !state.weatherLive && !Object.values(state.weather).some(Boolean));
    on('[data-action="lamp"]', state.lampOn);
    on('[data-action="window"]', state.winOpen);
    on('[data-action="tv-off"]', !state.tvOn);
    on('[data-action="clock"]', UI.clock && UI.clock.style.display !== 'none');
    menu.querySelectorAll('[data-fx]').forEach((el) => {
      const active = !!fxSettings[el.dataset.fx];
      el.classList.toggle('on', active);
      el.setAttribute('aria-pressed', String(active));
    });
    // Channel chips only light while the TV is on
    menu.querySelectorAll('[data-tvch]').forEach((el) => { if (!state.tvOn) el.classList.remove('on'); });
  }

  return { sync, open, close, isOpen };
}
