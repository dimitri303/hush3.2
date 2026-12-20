import test from 'node:test';
import assert from 'node:assert/strict';
import { dialogue, captionAt, colaBreak } from '../src/scene/interview.js';

test('interview cues follow the tape, including seeks and silent pauses',()=>{
  assert.equal(dialogue.length,17);
  let cursor=0;
  for(const [start,end,speaker,line] of dialogue){
    assert.ok(start>=cursor && end>start && end<46.6);
    assert.equal(captionAt(start),speaker+' · '+line);
    assert.equal(captionAt(end),'');
    cursor=end;
  }
  assert.match(captionAt(43.3),/everything/);
  assert.match(captionAt(4),/Host/);
});
test('cola break only covers the end card with adverts enabled',()=>{
  for(const t of [0,40,46.6,51.5,59]) assert.equal(colaBreak(t,true),0);
  assert.equal(colaBreak(48,false),0);
  assert.equal(colaBreak(48,true),1);
  assert.ok(colaBreak(46.7,true)<1);
});
