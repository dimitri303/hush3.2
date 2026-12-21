export function setupUiControls(deps) {
  const {
    canvas,
    RW,
    RH,
    state,
    UI,
    tracks,
    hitTest,
    setFocus,
    updateUiState,
    showLabel,
    applyTheme,
    onAudioInteract, onVesper,
    openGuestbook,
    getRadioStationName,
  } = deps;

  canvas.addEventListener('mousemove', (e) => {
    state.hover = hitTest(e.clientX, e.clientY);
    canvas.style.cursor = state.hover ? 'pointer' : 'default';
    const rect = canvas.getBoundingClientRect();
    const scale = rect.width / RW;
    state.mx = ((e.clientX - rect.left) / scale / RW) * 2 - 1;
    state.my = ((e.clientY - rect.top) / scale / RH) * 2 - 1;
  });

  canvas.addEventListener('click', (e) => {
    const hit = hitTest(e.clientX, e.clientY);
    if (!hit) {
      if (state.focus) setFocus(null);
      return;
    }

    if (hit.id === 'lamp') {
      onAudioInteract?.();
      state.lampOn = !state.lampOn;
      updateUiState(); // also saves settings
      showLabel(state.lampOn ? '[ LAMP ON ]' : '[ LAMP OFF ]', '#ffe2bb');
      return;
    }

    if (hit.id === 'clock') {
      UI.wmUi.classList.add('show'); // v3.1: the clock opens Settings
      showLabel('[ SETTINGS ]', '#7de8ff', 1.2);
      return;
    }

    if (hit.id === 'guestbook') {
      if (state.focus) setFocus(null);
      showLabel('[ GUESTBOOK ]', '#e8d8b0', 1.2);
      openGuestbook?.();
      return;
    }

    if (state.focus === hit.id) {
      if (hit.id === 'tv') {
        onAudioInteract?.();
        state.tvCh = (state.tvCh + 1) % 4;
        if (state.tvCh===3) onVesper?.();
        updateUiState();
        showLabel(['[ AMBIENT ]', '[ ANIME ]', '[ NIGHT DRIVE ]', '[ VESPER PICTURES ]'][state.tvCh], '#b4f2ff');
        return;
      }
      if (hit.id === 'hifi') {
        onAudioInteract?.();
        const seq = ['vinyl', 'spotify', 'radio'];
        const i = seq.indexOf(state.musicSource);
        state.musicSource = seq[(i + 1) % seq.length];
        state.musicOn = true;
        updateUiState();
        showLabel(state.musicSource === 'radio'
          ? `[ RADIO · ${getRadioStationName?.(state).toUpperCase()} ]`
          : `[ ${state.musicSource.toUpperCase()} ]`, '#ffd8ff');
        return;
      }
      if (hit.id === 'holo') {
        const themes = ['classic', 'cool-world'];
        const next = themes[(themes.indexOf(state.theme) + 1) % themes.length];
        applyTheme(next);
        showLabel(`[ ${state.theme === 'cool-world' ? 'COOL WORLD' : 'CLASSIC'} ]`, '#d8c2ff');
        return;
      }
    }
    if (hit.id === 'hifi') onAudioInteract?.();
    setFocus(hit.id);
  });

  UI.back.addEventListener('click', () => setFocus(null));
  UI.clock.addEventListener('click', () => UI.wmUi.classList.toggle('show'));
  UI.wm.addEventListener('click', () => UI.wmUi.classList.toggle('show'));

  document.querySelectorAll('[data-time]').forEach((el) => {
    el.addEventListener('click', () => {
      const mode = el.dataset.time;
      if (mode === 'cycle') {
        state.timeMode = 'auto';
        state.timeCycle = true;
        state.cycleAt = performance.now();
        state.cycleMinutesBase = state.currentMinutes;
      } else if (mode === 'auto') {
        state.timeMode = 'auto';
        state.timeCycle = false;
      } else {
        state.timeMode = mode;
        state.timeCycle = false;
      }
      updateUiState(); // also saves settings
      showLabel(`[ ${mode.toUpperCase()} ]`, '#b4f2ff');
    });
  });
  document.querySelectorAll('[data-source]').forEach((el) => el.addEventListener('click', () => {
    onAudioInteract?.();
    state.musicSource = el.dataset.source;
    state.musicOn = true;
    updateUiState();
  }));
  UI.musicPow.addEventListener('click',  () => { onAudioInteract?.(); state.musicOn = !state.musicOn; updateUiState(); });
  UI.musicPlay.addEventListener('click', () => { onAudioInteract?.(); state.musicOn = !state.musicOn; updateUiState(); });
  // v3.1: on RADIO, PREV / NEXT change station
  const stepMusic = (dir) => {
    onAudioInteract?.();
    if (state.musicSource === 'radio') {
      state.radioStation = (state.radioStation || 0) + dir;
      updateUiState();
      showLabel(`[ ${getRadioStationName?.(state).toUpperCase()} ]`, '#ffd8ff');
    } else {
      state.musicTrack = (state.musicTrack + tracks.length + dir) % tracks.length;
      updateUiState();
    }
    state.holoPulse = 1;
  };
  UI.musicPrev.addEventListener('click', () => stepMusic(-1));
  UI.musicNext.addEventListener('click', () => stepMusic(1));

  document.querySelectorAll('[data-tvch]').forEach((el) => el.addEventListener('click', () => { onAudioInteract?.(); state.tvOn=true; state.tvCh = +el.dataset.tvch; updateUiState(); }));
  UI.tvPow.addEventListener('click', () => { onAudioInteract?.(); if(!state.tvOn && state.tvCh===3) onVesper?.(); state.tvOn = !state.tvOn; updateUiState(); });
  UI.winToggle.addEventListener('click', () => { onAudioInteract?.(); state.winOpen = !state.winOpen; updateUiState(); showLabel(state.winOpen ? '[ WINDOW OPEN ]' : '[ WINDOW CLOSED ]', '#c7f0ff'); });
  UI.winLean.addEventListener('click', () => { state.leanOut = !state.leanOut; updateUiState(); showLabel(state.leanOut ? '[ LEAN OUT ]' : '[ STEP BACK ]', '#c7f0ff'); });

  document.querySelectorAll('[data-weather]').forEach((el) => el.addEventListener('click', () => {
    onAudioInteract?.();
    const key = el.dataset.weather;
    state.weatherLive = false; // v3.1: a manual choice overrides live weather
    try { localStorage.setItem('hush.weatherLive', '0'); } catch {}
    const wasActive = state.weather[key];
    Object.keys(state.weather).forEach((k) => { state.weather[k] = false; });
    if (!wasActive) {
      state.weather[key] = true;
      showLabel(`[ ${key.toUpperCase()} ]`, '#c7f0ff');
    } else {
      showLabel('[ CLEAR ]', '#c7f0ff');
    }
    updateUiState();
  }));

  document.querySelectorAll('[data-theme]').forEach((el) => el.addEventListener('click', () => {
    applyTheme(el.dataset.theme);
    showLabel(`[ ${state.theme === 'cool-world' ? 'COOL WORLD' : 'CLASSIC'} ]`, '#d8c2ff');
  }));

  if (UI.adaptiveToggle) {
    UI.adaptiveToggle.addEventListener('click', () => {
      state.toggleAdaptiveQuality?.();
      updateUiState();
    });
  }
  UI.resChips.forEach((el) => el.addEventListener('click', () => {
    const mode = el.dataset.res;
    state.setQualityMode?.(mode);
    updateUiState();
  }));

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.focus) {
      e.preventDefault();
      setFocus(null);
    }
  });
}
