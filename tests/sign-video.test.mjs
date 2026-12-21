import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSignPlayer,RUN,GAP,REST} from '../src/render/sign-video.js';

function fixture(){
  const videos=[];
  const player=createSignPlayer(()=>{
    const video={readyState:2,videoWidth:192,play:async()=>{},pause(){this.paused=true;},removeAttribute(){},load(){}};
    videos.push(video);
    return video;
  });
  function render(time,ids,on=true){
    player.begin(time+4,on);
    const frames=ids.map((id,i)=>player.frame(i,id));
    player.end();
    return frames;
  }
  return {render,videos};
}
test('only one screen moves, with seasonal priority, a long run and a short gap',()=>{
  const {render,videos}=fixture();
  render(0,[4,10,'coat']);
  assert.equal(videos.length,1);
  assert.equal(videos[0].muted,true);
  assert.equal(videos[0].loop,true);
  const frames=render(1,[4,10,'coat']);
  assert.deepEqual(frames.map(f=>f?.video),[undefined,undefined,videos[0]]);
  assert.equal(render(10,[4,10,'coat'])[2].strength,1);
  render(1+RUN,[4,10]);
  assert.ok(videos[0].paused);
  assert.equal(videos.length,1);
  render(1+RUN+GAP,[4,10]);
  assert.match(videos[1].src,/sorai/);
  // Losing its booking stops a clip at once; the other sign gets the next turn.
  render(28,[10,4]);
  assert.ok(videos[1].paused);
  render(28+GAP,[4,10]);
  assert.match(videos[2].src,/cola/);
});
test('a clip rests before it returns, and one that never loads is dropped',()=>{
  const {render,videos}=fixture();
  render(0,[4]); render(1,[4]); render(1+RUN,[4]);
  render(RUN+REST,[4]);
  assert.equal(videos.length,1);
  render(1+RUN+REST,[4]);
  assert.equal(videos.length,2);
  videos[1].readyState=0;
  render(2+RUN+REST,[4]);
  render(14+RUN+REST,[4]);
  assert.ok(videos[1].paused);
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
