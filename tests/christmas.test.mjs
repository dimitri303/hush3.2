import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restore, edit, inSeason, modes, pattern } from '../src/scene/christmas.js';

test('season is opt-in and automatic covers Christmas and Twelfth Night',()=>{
  assert.equal(restore(null).season,'Original');
  for(const [month,day,want] of [[10,30,false],[11,1,true],[11,31,true],[0,5,true],[0,6,false]]){
    const when=new Date(2026,month,day);
    assert.equal(inSeason('Automatic',when),want);
    assert.equal(inSeason('Original',when),false);
    assert.equal(inSeason('Christmas 1985',when),true);
  }
});
test('the three controllers stay independent through edits, saving and reset',()=>{
  const s=restore({season:'Christmas 1985'});
  const original=restore(null).strings;
  edit(s.strings,0,'power',false);
  edit(s.strings,0,'custom',{index:2,colour:'#091235'});
  edit(s.strings,1,'mode','Music Reactive');
  assert.equal(s.strings[0].mode,'Twinkle');
  assert.equal(s.strings[1].power,true);
  assert.deepEqual(s.strings[2],original[2]);
  edit(s.strings,3,'speed',10);
  assert.ok(s.strings.every(g=>g.speed===10));
  assert.equal(s.strings[0].power,false);
  assert.deepEqual(restore(JSON.parse(JSON.stringify(s))),s);
  edit(s.strings,0,'reset');
  assert.deepEqual(s.strings[0],original[0]);
  assert.equal(s.strings[1].speed,10);
  edit(s.strings,3,'reset');
  assert.deepEqual(s.strings,original);
});
test('invalid settings are ignored and ranges bounded',()=>{
  const data=restore({season:'?',strings:[{brightness:145,custom:['invalid'],mode:'bad'}]});
  assert.equal(data.strings[0].brightness,100);
  assert.equal(data.strings[0].mode,'Twinkle');
  assert.equal(data.strings[0].custom[0],'#ff4128');
});
test('music follows the three frequency bands and patterns stay in range',()=>{
  const quiet={bass:0,mid:0,treble:0};
  const read=e=>pattern('Music Reactive',0,0,16,.3,e);
  for(const band of Object.keys(quiet))assert.ok(read({...quiet,[band]:.5})>read(quiet));
  for(const mode of modes)for(let j=0;j<100;j++){
    const value=pattern(mode,j/7,j%12,12,j/100,quiet);
    assert.ok(value>=0&&value<=1);
  }
});
