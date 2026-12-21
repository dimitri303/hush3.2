import test from 'node:test';
import assert from 'node:assert/strict';
import {flightGlint,pictureColour,roomBalance,themeVeil,thunderPan,quantizedColour} from '../src/render/detail.js';
import {advanceHifi} from '../src/audio/hifi-motion.js';

test('only nearby cars illuminate the window, with a bounded, continuous envelope',()=>{
  assert.equal(flightGlint({x:.5,size:1.1},1).level,0);
  assert.equal(flightGlint({x:-.1,size:2.3},1).level,0);
  assert.ok(flightGlint({x:1.1,size:2.3},1).level<1e-9);
  assert.equal(flightGlint({x:.5,size:2.3},0).level,0);
  assert.ok(flightGlint({x:.5,size:2.3},1).level>.10);
});
test('actual sampled CRT colours preserve luminance, including black',()=>{
  assert.deepEqual(pictureColour([0,0,0,255]),{r:0,g:0,b:0,lum:0});
  const c=pictureColour([255,0,0,255,0,0,255,255]);
  assert.equal(c.r,127.5); assert.equal(c.b,127.5); assert.ok(c.lum>.1&&c.lum<.2);
  assert.equal(quantizedColour(258,130,-10),'rgb(255,128,0)');
});
test('audio balance is shallow, respects muted programmes and preserves saved sliders',()=>{
  const v={music:1,tv:1};
  assert.deepEqual(roomBalance({musicOn:false,tvOn:false},v),{city:1,rain:1});
  assert.deepEqual(roomBalance({musicOn:true,tvOn:true},{music:0,tv:0}),{city:1,rain:1});
  assert.ok(roomBalance({musicOn:true,tvOn:true},v).city>.8);
  assert.deepEqual(v,{music:1,tv:1});
  assert.equal(thunderPan(.5,1),0);
  assert.ok(thunderPan(.1,1)<0&&thunderPan(.9,1)>0);
});
test('theme veil is bounded and vanishes at both ends',()=>{
  assert.equal(themeVeil(0),0); assert.ok(themeVeil(1)<1e-9);
  assert.equal(themeVeil(.5),.18);
});
test('platter motor physics match across frame caps and coast to rest',()=>{
  const run=rate=>{
    const state={vinylSpin:0,vuLeft:0,vuRight:0};
    for(let i=0;i<rate;i++) advanceHifi(state,1/rate,true,null,true);
    const before=state.vinylSpin;
    for(let i=0;i<rate;i++) advanceHifi(state,1/rate,false,null,true);
    assert.notEqual(state.vinylSpin,before);
    assert.ok(state.platterSpeed<.03);
    return state;
  };
  assert.ok(Math.abs(run(30).vinylSpin-run(60).vinylSpin)<1e-8);
  const state=run(60), angle=state.vinylSpin;
  advanceHifi(state,1/60,true,null,true,true);
  assert.equal(state.vinylSpin,angle); assert.equal(state.platterSpeed,0);
});
