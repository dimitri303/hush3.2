import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSignPlayer,movingImage} from '../src/render/sign-video.js';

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
test('every booked sign moves at once, looping until its booking ends',()=>{
  const {render,videos}=fixture();
  render(0,[4,10,'coat',3]);
  assert.equal(videos.length,3);
  assert.ok(videos.every(v=>v.muted && v.loop));
  assert.deepEqual(render(1,[4,10,'coat',3]).map(f=>f?.video),[...videos,undefined]);
  assert.equal(render(100,[4,10,'coat',3])[0].strength,1);
  assert.equal(videos.length,3);
  render(101,[4,5,'coat',3]);
  assert.deepEqual(videos.map(v=>!!v.paused),[false,true,false]);
  render(102,[12,10,'coat',3]);
  assert.ok(videos[0].paused);
  assert.match(videos[3].src,/orbit/);
  assert.match(videos[4].src,/cola/);
});
test('a clip that never loads is dropped and retried later, leaving the others running',()=>{
  const {render,videos}=fixture();
  render(0,[4,10]);
  videos[0].readyState=0;
  render(1,[4,10]);
  render(13,[4,10]);
  assert.ok(videos[0].paused && !videos[1].paused);
  render(40,[4,10]);
  assert.equal(videos.length,2);
  render(44,[4,10]);
  assert.equal(videos.length,3);
});
test('a fading advert keeps its clip but cannot start one',()=>{
  const videos=[];
  const player=createSignPlayer(()=>{const v={readyState:2,videoWidth:192,play:async()=>{},pause(){},removeAttribute(){},load(){}};videos.push(v);return v;});
  const at=(t,options)=>{player.begin(t,true);const f=player.frame(0,4,options);player.end();return f;};
  at(0,{leaving:true});
  assert.equal(videos.length,0);
  at(1);
  assert.equal(at(2,{leaving:true}).video,videos[0]);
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
test('the held last frame covers the moment a looping clip rewinds',()=>{
  const drawn=[];
  const ctx={globalAlpha:1,save(){},restore(){},drawImage:image=>drawn.push([image,ctx.globalAlpha])};
  const held={}, video={readyState:1,duration:4,currentTime:0};
  assert.equal(movingImage(ctx,{video,strength:1,held:null},0,0,9,9),undefined);
  assert.equal(movingImage(ctx,{video,strength:1,held},0,0,9,9),1);
  assert.deepEqual(drawn,[[held,1]]);
});
