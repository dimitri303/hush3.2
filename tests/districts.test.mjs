import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignAt, DARK, ORIGINAL, brands, districtAt, districtLight, exposedTrain, shiftStrength } from '../src/scene/districts.js';

test('the four signs carry nine campaigns and preserve stretches of darkness', () => {
  const seen = new Set();
  for (let h = 0; h < 24; h++) {
    for (let t = 0; t < 720; t += 10) {
      for (let i = 0; i < 4; i++) {
        const id = campaignAt(i,h,t);
        if (id >= 0) seen.add(brands[id].name);
        if (h === 3) assert.equal(id,DARK);
        if (id === 3 || id === 0) assert.ok(h >= 19 || h < 2);
      }
    }
  }
  assert.equal(seen.size, 9);
  assert.equal(campaignAt(3,5,0),4);
  assert.equal(campaignAt(2,10,0),ORIGINAL);
  assert.equal(campaignAt(2,19,0),3);
  assert.equal(campaignAt(2,1.99,140),0);
  assert.equal(campaignAt(2,2,140),DARK);
});
test('the cleaning floor descends, residents rise early and yard workers take over', () => {
  assert.deepEqual([[600,275],[600,502],[1120,536],[1318,515]].map(([x,y]) => districtAt(x,y)), [0,1,2,3]);
  assert.equal(districtLight(600,275,22.26,0.4),true);
  assert.equal(districtLight(600,275,22.6,0.4),false);
  assert.equal(districtLight(600,315,22.6,0.4),true);
  assert.equal(districtLight(600,502,5.55,0.1),true);
  assert.equal(districtLight(1120,536,2.05,0.6),true);
  assert.equal(districtLight(1120,536,2.4,0.6),false);
  assert.equal(districtLight(1450,520,4.9,0.5),true);
  assert.equal(districtLight(1250,520,4.9,0.5),false);
  assert.ok(shiftStrength(5.25) > shiftStrength(4.75));
  assert.equal(shiftStrength(3),0);
});
test('train sound follows exposed carriages on the same track in both directions', () => {
  const left = {dir:1, cars:4, x:200/1071};
  assert.equal(exposedTrain(left),1);
  assert.ok(exposedTrain({...left,x:405/1071}) < 0.45);
  assert.ok(Math.abs(exposedTrain(left)-exposedTrain({...left,dir:-1,x:98.4/1071})) < 1e-6);
  assert.equal(exposedTrain({...left,x:-0.05}),0);
});

import { powerCutAt } from '../src/scene/districts.js';
import { drawCampaign } from '../src/render/campaigns.js';
import { images } from '../src/assets/loader.js';

test('power returns to the lower floors first and leaves other blocks alone', () => {
  const cut = {seed:2,t:80,dur:100};
  assert.equal(powerCutAt(cut,1260,460),false);
  assert.equal(powerCutAt(cut,1260,360),true);
  assert.equal(powerCutAt(cut,1150,360),false);
});

test('sign fades settle on the right artwork and stop lighting the room after closing', () => {
  const ctx = new Proxy({createRadialGradient:()=>({addColorStop(){}})}, {get:(o,k)=>o[k] ?? (()=>{})});
  const env = {hour:22,time:0,reduced:true,campaigns:true,events:{get:()=>null}};
  const light = {};
  const q = {tl:{x:0,y:0},tr:{x:100,y:0},bl:{x:0,y:40},br:{x:100,y:40}};
  const draw = () => drawCampaign(ctx,q,{x:0,y:0,w:100,h:40},2,env,{billboardAnimSpeed:1},1,light);
  const settle = () => {draw(); env.time += 5; draw();};
  settle();
  assert.equal(light.title,'original');
  images.campaigns = {complete:true,naturalWidth:800,naturalHeight:600};
  try {
    settle();
    assert.equal(light.title,'Side B');
    env.hour = 3;
    draw(); env.time += 2; draw();
    assert.equal(light.level,0.5);
    settle();
    assert.equal(light.level,0);
    env.campaigns = false;
    settle();
    assert.equal(light.title,'original');
  } finally {delete images.campaigns;}
});
test('every video spot is booked within the first few minutes after loading', () => {
  for (const h of [9.5, 13, 18, 22]) {
    const first = {};
    for (let t = 0; t < 240; t += 1)
      for (let i = 0; i < 4; i++) {
        const id = campaignAt(i, h, t);
        if ([4, 10, 11, 12].includes(id) && first[id] == null) first[id] = t;
      }
    assert.deepEqual(Object.keys(first).map(Number).sort((a, b) => a - b), [4, 10, 11, 12], 'hour ' + h);
    assert.ok(first[10] === 0 && first[11] === 0 && first[4] === 0, 'hour ' + h);
  }
});
