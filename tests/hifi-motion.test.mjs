import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceHifi, createMeters } from '../src/audio/hifi-motion.js';

const initial = () => ({ vinylSpin: 0, vuLeft: 0, vuRight: 0 });

test('33⅓ RPM at all frame caps, with no phase reset on stop or radio', () => {
  for (const rate of [20, 30, 60]) {
    const state = initial();
    for (let i = 0; i < rate * 2.7; i++) advanceHifi(state, 1/rate, true, null);
    assert.ok(Math.abs(state.vinylSpin - Math.PI) < 1e-8);
    const angle = state.vinylSpin;
    advanceHifi(state, 3, false, () => .7);
    assert.equal(state.vinylSpin, angle);
    assert.ok(state.vuLeft > .6);
    advanceHifi(state, 2, false, null);
    assert.equal(state.vuLeft, 0);
    assert.equal(state.vuRight, 0);
  }
});

test('VU reads independent RMS levels and returns to rest on silence', () => {
  const signal = [0, .1];
  let channel = 0;
  const read = createMeters({
    createGain: () => ({connect(){}}),
    createChannelSplitter: () => ({connect(node, i){ assert.equal(node.index, i); }}),
    createAnalyser: () => ({index: channel++, getFloatTimeDomainData(a){a.fill(signal[this.index]);}})
  }, { connect(){} });
  const state = initial();
  advanceHifi(state, .3, true, read);
  assert.equal(state.vuLeft, 0);
  assert.ok(state.vuRight > .6 && state.vuRight < .7);
  signal[0] = 1;
  signal[1] = 0;
  advanceHifi(state, .1, true, read);
  assert.ok(state.vuLeft > .7 && state.vuRight > 0);
  advanceHifi(state, 2, true, read);
  assert.equal(state.vuRight, 0);
  assert.ok(state.vuLeft <= 1);
});
