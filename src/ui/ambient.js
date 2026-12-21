// v3.1: ambient behaviour for a second-monitor room.
//
// - After a quiet spell with no input, the HUD fades away, the cursor hides,
//   and the room starts a very slow "breathing" camera drift (CSS transform on
//   #wrap, so it costs the compositor, not the canvas). Any input brings
//   everything back and the drift eases out.
// - F toggles full-screen mode: browser full screen with all UI chrome hidden.

const IDLE_AFTER_S = 25;     // seconds without input before the room settles
const DRIFT_EASE_S = 4;      // seconds to ease the drift in or out
const DRIFT_SCALE  = 0.035;  // max extra zoom while drifting
const DRIFT_PAN    = 0.7;    // max pan, % of the view

export function createAmbient({ state, showLabel, prefersReducedMotion }) {
  const wrap = document.getElementById('wrap');
  const body = document.body;
  let lastInput = performance.now();
  let idle = false;
  let drift = 0;          // 0..1 eased drift amount
  let lastTransform = '';

  function wake() {
    lastInput = performance.now();
    if (idle) { idle = false; body.classList.remove('hush-idle'); }
  }
  ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
    window.addEventListener(ev, wake, { passive: true }));

  // ── Screen wake lock (full-screen mode only) ───────────
  // Keeps the monitor from sleeping while Hush is the thing on screen.
  let wakeLock = null;
  async function holdWakeLock(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock && !document.hidden) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!on && wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch { wakeLock = null; /* not supported or refused: no harm */ }
  }
  // The browser drops the lock when the tab is hidden; take it back on return
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && body.classList.contains('hush-fullscreen')) holdWakeLock(true);
  });

  // ── Full-screen mode ───────────────────────────────────
  function setChrome(hidden) {
    body.classList.toggle('hush-fullscreen', hidden);
    document.getElementById('fullscreenToggle')?.classList.toggle('on', hidden);
    holdWakeLock(hidden);
  }
  function toggleFullscreen() {
    const on = !body.classList.contains('hush-fullscreen');
    setChrome(on);
    showLabel?.(on ? '[ FULL SCREEN · F TO EXIT ]' : '[ FULL SCREEN OFF ]', '#b4f2ff', 1.6);
    if (on) {
      // v3.1: if the browser refuses full screen, bring the controls back rather
      // than leave a hidden UI in a normal window. (Browsers with no full-screen
      // API at all, such as iPhone Safari, keep the hide-the-UI mode.)
      const req = document.documentElement.requestFullscreen?.();
      req?.catch?.(() => {
        if (document.fullscreenElement) return;
        setChrome(false);
        showLabel?.('[ FULL SCREEN BLOCKED BY THE BROWSER ]', '#ffd9a8', 1.8);
      });
    } else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }
  // v3.1: with the HUD hidden, a tap (or mouse move) briefly shows an Exit
  // control outside the HUD. Without it, a touch device on a browser with no
  // full-screen API (iPhone) had no way back except an F key it doesn't have.
  const fsExit = document.getElementById('fsExit');
  let fsExitTimer = null;
  function revealExit() {
    if (!fsExit || !body.classList.contains('hush-fullscreen')) return;
    fsExit.classList.add('show');
    fsExit.tabIndex = 0;
    clearTimeout(fsExitTimer);
    fsExitTimer = setTimeout(() => {
      if (fsExit.matches(':hover') || document.activeElement === fsExit) return revealExit();
      fsExit.classList.remove('show');
      fsExit.tabIndex = -1;
    }, 3500);
  }
  ['pointerdown', 'pointermove', 'touchstart'].forEach((ev) =>
    window.addEventListener(ev, (e) => { if (e.target !== fsExit) revealExit(); }, { passive: true }));
  fsExit?.addEventListener('click', () => {
    if (body.classList.contains('hush-fullscreen')) toggleFullscreen();
    fsExit.classList.remove('show');
    fsExit.tabIndex = -1;
  });

  // Leaving browser full screen with Esc also brings the chrome back
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && body.classList.contains('hush-fullscreen')) setChrome(false);
  });
  window.addEventListener('keydown', (e) => {
    if ((e.key !== 'f' && e.key !== 'F') || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault();
    toggleFullscreen();
  });
  document.getElementById('fullscreenToggle')?.addEventListener('click', toggleFullscreen);

  // ── Per-frame update (called from render) ──────────────
  function update(dt, t) {
    if (!idle && (performance.now() - lastInput) / 1000 > IDLE_AFTER_S) {
      idle = true;
      body.classList.add('hush-idle');
    }
    // No drift when the OS asks for reduced motion (the HUD still fades)
    const target = idle && !state.focus && !prefersReducedMotion?.() ? 1 : 0;
    drift += Math.sign(target - drift) * Math.min(Math.abs(target - drift), dt / DRIFT_EASE_S);
    const a = drift * drift * (3 - 2 * drift); // smoothstep

    if (a > 0.0001) {
      // Gentle parallax on the city while drifting
      state.mx = Math.sin(t * 0.031) * 0.45 * a;
      state.my = Math.sin(t * 0.023 + 1.3) * 0.25 * a;
    }

    const tf = a > 0.0001
      ? `scale(${(1 + DRIFT_SCALE * a * (0.75 + 0.25 * Math.sin(t * 0.017))).toFixed(5)}) ` +
        `translate(${(Math.sin(t * 0.021) * DRIFT_PAN * a).toFixed(4)}%, ${(Math.sin(t * 0.016 + 0.8) * DRIFT_PAN * 0.6 * a).toFixed(4)}%)`
      : '';
    if (tf !== lastTransform) {
      lastTransform = tf;
      wrap.style.transform = tf;
    }
  }

  return { update, toggleFullscreen };
}
