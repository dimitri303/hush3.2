import test from 'node:test';
import assert from 'node:assert/strict';
import { createReplay, premiereBlock, shotAt } from '../src/scene/vesper.js';
import { broadcast, tune, premiereAt, cityBooking } from '../src/scene/media.js';
const fx={rareEvents:true,airship:true,campaigns:true,broadcasts:true,premiere:true};
test('Vesper loops the retrospective after eleven cuts',()=>{
  assert.deepEqual([0,11.99,12,24,36,48,132].map(shotAt),[0,0,1,2,3,4,0]);
});
test('replay hits the TV and sign cues and ends after 65 visible seconds',()=>{
  const r=createReplay();
  r.start();
  r.advance(6,true);
  tune(6,true);
  premiereAt(r.current,fx,false);
  assert.equal(broadcast.tv,8);
  assert.equal(cityBooking(1,5),8);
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

import { films, programme, score } from '../src/scene/films.js';
import { artwork } from '../src/scene/media.js';
test('all six Harper Vale films appear and the original score has a separate credit',()=>{
  assert.deepEqual(films.map(f=>f.year),[1981,1982,1983,1984,1985,1986]);
  for (const film of films) assert.ok(programme.some(([tile,title])=>tile===film.tile && title===film.title));
  assert.ok(programme.some(([,title,caption])=>title===score && caption==='ORIGINAL MUSIC'));
  assert.equal(programme[shotAt(37)][1],score);
  assert.equal(artwork[8].film.title,'After Hours');
  assert.equal(artwork[9].film.title,'The Silent City');
  assert.equal(artwork[6].name,'VELA');
});
