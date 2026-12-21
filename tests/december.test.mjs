import {test} from 'node:test';
import assert from 'node:assert/strict';
import {winterSlot,winterLights} from '../src/scene/december.js';
import {restore,edit} from '../src/scene/christmas.js';

test('winter posters rotate with quiet intervals and yield to premieres and curfew',()=>{
  for(const [time,slot] of [[0,'coat'],[34,null],[46,'wide'],[74,null],[99,'umbrella'],
    [125,null],[139,'west'],[159,null],[180,'coat']]){
    assert.equal(winterSlot(time,22,false),slot);
    assert.equal(winterSlot(time,6,false),slot);
    assert.equal(winterSlot(time,22,true),null);
    assert.equal(winterSlot(time,1,false),null);
    assert.equal(winterSlot(time,5.99,false),null);
  }
});
test('all decorative city lights stay within the painted skyline',()=>{
  const points=winterLights();
  assert.ok(points.length>200);
  for(const {x,y,size} of points)assert.ok(x>=427&&x<1498&&y>=178&&y<651&&size>0);
});
test('three saved indoor groups survive the new City controller',()=>{
  const strings=restore(null).strings.slice(0,3);
  strings[2].palette='Candy Cane';
  strings[0].power=false;
  const updated=restore({strings}).strings;
  assert.equal(updated[3].palette,'Champagne');
  edit(updated,3,'power',false);
  assert.equal(updated[3].power,false);
  assert.deepEqual(updated.slice(0,3),strings);
});
