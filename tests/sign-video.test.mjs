import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSignPlayer} from '../src/render/sign-video.js';

function fixture(){
  const videos=[];
  const player=createSignPlayer(()=>{
    const video={readyState:2,videoWidth:192,play:async()=>{},pause(){this.paused=true;},removeAttribute(){},load(){}};
    videos.push(video);
    return video;
  });
  function render(time,ids,on=true){
    player.begin(time,on);
    const frames=ids.map((id,i)=>player.frame(i,id));
    player.end();
    return frames;
  }
  return {render,videos};
}
test('only one screen moves, with seasonal priority and quiet periods',()=>{
  const {render,videos}=fixture();
  render(0,[4,10,'coat']);
  assert.equal(videos.length,1);
  assert.equal(videos[0].muted,true);
  assert.deepEqual(render(1,[4,10,'coat']),[null,null,videos[0]]);
  videos[0].ended=true;
  render(5,[4,10]);
  assert.equal(videos.length,1);
  render(25,[4,10]);
  assert.match(videos[1].src,/sorai/);
  render(26,[10,4]);
  assert.ok(videos[1].paused);
  render(50,[4,10]);
  assert.match(videos[2].src,/cola/);
});
test('static bookings and disabled motion never fetch clips, and playback stops immediately',()=>{
  const {render,videos}=fixture();
  render(0,[0,1,2,3,5,6,7,8,9,-1,-2,-3]);
  render(1,[4,10,11,12],false);
  assert.equal(videos.length,0);
  render(2,[11]);
  render(3,[11],false);
  assert.ok(videos[0].paused);
});
