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
