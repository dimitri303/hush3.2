import test from 'node:test';
import assert from 'node:assert/strict';
import {broadcast,tune} from '../src/scene/media.js';

test('VELA leads from CRT to a single billboard, with quiet gaps',()=>{
  for(const [t,tv,sign] of [[0,-1,-1],[39,7,-1],[46,6,-1],[85,-1,-1],[115,-1,6],[200,-1,-1]]){
    tune(t,true);
    assert.equal(broadcast.tv,tv);
    assert.equal(broadcast.sign,sign);
  }
  tune(115,false);
  assert.equal(broadcast.sign,-1);
});

import {premiereAt,cityBooking} from '../src/scene/media.js';
test('premiere staggers signs, honours darkness, ends and respects motion settings',()=>{
  const fx={airship:true,premiere:true,campaigns:true,broadcasts:true,rareEvents:true};
  tune(20,true);
  premiereAt({t:18,dur:200},fx,false);
  assert.equal(broadcast.tv,8);
  assert.equal(cityBooking(0,1),1);
  assert.equal(cityBooking(1,5),8);
  assert.equal(cityBooking(1,-2),-2);
  tune(20,true);
  premiereAt({t:18,dur:200},fx,true);
  assert.equal(cityBooking(1,5),5);
  assert.equal(broadcast.tv,-1);
});

test('a single-photo commercial stays visible through its midpoint',()=>{
  tune(402,true);
  assert.equal(broadcast.tv,1);
  assert.equal(broadcast.fade,1);
});
test('switching off the airship also stops its linked takeover',()=>{
  tune(10,true);
  premiereAt({t:20,dur:190},{premiere:true,airship:false,rareEvents:true,campaigns:true,broadcasts:true},false);
  assert.equal(broadcast.premiere,null);
  assert.equal(broadcast.tv,-1);
});
