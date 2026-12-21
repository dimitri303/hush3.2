import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MASTER, masterScale, lampEnvelope, tvEnvelope, settle, signEmission} from '../src/render/mastering.js';

test('mastering attenuates selected room layers and can be switched off', () => {
  for (const k of Object.keys(MASTER)) {
    assert.ok(masterScale(true,k) > 0 && masterScale(true,k) < 1);
    assert.equal(masterScale(false,k),1);
  }
});
test('source accents vanish when off, and follow a coarse lamp envelope while cooling', () => {
  assert.equal(lampEnvelope({lampOn:false}),0);
  assert.equal(lampEnvelope({lampOn:true}),1);
  assert.equal(lampEnvelope({lampOn:false,lampGlow:.51}),.5);
  assert.equal(lampEnvelope({lampOn:false,lampGlow:.001}),0);
  assert.equal(tvEnvelope({tvOn:false}),0);
  assert.equal(tvEnvelope({tvOn:true}),1);
});
test('damped interactions are frame-rate independent, bounded and respect reduced motion', () => {
  const at = fps => Array.from({length:fps}).reduce(x => settle(x,1,1/fps,2.5),0);
  assert.ok(Math.abs(at(30)-at(60)) < 1e-9);
  assert.equal(settle(.5,0,.016,2.5,true),0);
  assert.equal(settle(.999,1,.016,2.5),1);
});
test('all billboard bookings retain emission while the main sign leads', () => {
  assert.equal(signEmission(2),1);
  for(let i=0;i<4;i++) {
    assert.ok(signEmission(i) >= .8);
    assert.equal(signEmission(i,false),1);
  }
});
