// Parallel stereo tap. No output connection, so the playback mix is unchanged.
export function createMeters(context, musicBus) {
  const stereo = context.createGain();
  stereo.channelCount = 2;
  stereo.channelCountMode = 'explicit'; // mono stations feed both needles
  const split = context.createChannelSplitter(2);
  musicBus.connect(stereo);
  stereo.connect(split);
  const taps = [0, 1].map(channel => {
    const tap = context.createAnalyser();
    tap.fftSize = 2048;
    split.connect(tap, channel);
    return tap;
  });
  const samples = new Float32Array(taps[0].fftSize);
  return channel => {
    taps[channel].getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    // 0 VU at -16 dBFS, with 4 dB of headroom above the reference mark.
    const db = 10 * Math.log10(Math.max(1e-10, sum / samples.length));
    return Math.min(1, Math.max(0, (db + 36) / 24));
  };
}

function follow(value, target, dt) {
  const tau = target > value ? .065 : .19;
  const next = target + (value - target) * Math.exp(-dt / tau);
  return next < .001 ? 0 : next;
}

export function advanceHifi(state, dt, spinning, read, detail = false, reduced = false) {
  // A 33⅓ RPM record makes one clockwise turn every 1.8 seconds.
  if (detail && !reduced) {
    // Integrate an exponential motor envelope exactly at every frame cap.
    const target=Number(spinning), speed=state.platterSpeed ?? 0;
    const tau=spinning?.15:.28;
    const elapsed=Math.min(.25,Math.max(0,dt));
    const decay=Math.exp(-elapsed/tau);
    const next=target+(speed-target)*decay;
    const distance=target*elapsed+(speed-target)*tau*(1-decay);
    state.platterSpeed=next<.002?0:next;
    state.vinylSpin=(state.vinylSpin+distance*2*Math.PI/1.8)%(2*Math.PI);
  } else {
    state.platterSpeed=reduced?0:Number(spinning);
    if (spinning && !reduced) state.vinylSpin=(state.vinylSpin+dt*2*Math.PI/1.8)%(2*Math.PI);
  }
  state.vuLeft = follow(state.vuLeft, read ? read(0) : 0, dt);
  state.vuRight = follow(state.vuRight, read ? read(1) : 0, dt);
}
