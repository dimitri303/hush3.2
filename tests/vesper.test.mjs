import test from 'node:test';
import assert from 'node:assert/strict';
import { createReplay, premiereBlock, shotAt } from '../src/scene/vesper.js';
import { broadcast, tune, premiereAt, cityBooking } from '../src/scene/media.js';
const fx={rareEvents:true,airship:true,campaigns:true,broadcasts:true,premiere:true};
test('Vesper loops four frames every 48 seconds',()=>{
  assert.deepEqual([0,11.99,12,24,36,48].map(shotAt),[0,0,1,2,3,0]);
});
test('replay hits the TV and sign cues and ends after 65 visible seconds',()=>{
  const r=createReplay();
  r.start();
  r.advance(6,true);
  tune(6,true);
  premiereAt(r.current,fx,false);
  assert.equal(broadcast.tv,7);
  assert.equal(cityBooking(1,5),6);
  r.advance(59,true);
  assert.equal(r.current,null);
});
test('early exit and effect opt-outs',()=>{
  const r=createReplay();
  r.start();r.stop();assert.equal(r.current,null);
  r.start();r.advance(1,false);assert.equal(r.current,null);
  assert.equal(premiereBlock(fx,false),'');
  for(const k of Object.keys(fx))assert.ok(premiereBlock({...fx,[k]:false},false));
  assert.ok(premiereBlock(fx,true));
});
