import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnvironment } from '../src/scene/environment.js';
import { paneTravel, rainSlope, advanceRain, cloudCover } from '../src/scene/weather-motion.js';

test('the sliding panes stay inside their tracks and expose the same gap as the sill', () => {
  const w = 1071;
  assert.equal(paneTravel(-0.01,w), 0);
  assert.equal(paneTravel(1.01,w), w * 0.41);
  assert.equal(paneTravel(0.5,w), paneTravel(1,w) / 2);
});

test('streaks follow the drop path at 30 and 60 fps even in a storm', () => {
  for (const storm of [false,true]) for (const wind of [-0.05,0.05]) {
    const slope = rainSlope(wind,12);
    const track = fps => {
      const d = {x:0.5,y:0.1,vy:0.45};
      for (let i=0; i<fps; i++) advanceRain(d,1/fps,slope,1071/473,storm);
      assert.ok(Math.abs((d.x-0.5)*1071/((d.y-0.1)*473)-slope) < 1e-10);
      return d;
    };
    const a = track(30), b = track(60);
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y) < 1e-10);
  }
});

test('rush hour traffic never overlaps or overtakes in its own lane', () => {
  const env = createEnvironment({seed: 42});
  let following = false;
  for (let i=0; i<12000; i++) {
    env.update(0.05,{hour:18.5,night:0.6});
    for (const [index, car] of env.cars.entries()) {
      assert.ok(car.v > 0 && car.v <= car.cruise);
      if (car.v < car.cruise * 0.85) following = true;
      for (let j=0; j<index; j++) {
        const front = env.cars[j];
        if (front.dir === car.dir) assert.ok((front.x-car.x)*car.dir*1071 > 12);
      }
    }
  }
  assert.ok(following);
});


test('cloud arrives before it clears and fades at the same rate across frame caps', () => {
  assert.equal(cloudCover(null,{},0),0);
  assert.equal(cloudCover(null,{thunderstorm:true,rain:true},0),1);
  const rain = {rain:true};
  const overcast = cloudCover(0,rain,6);
  assert.ok(overcast > 0.7 && overcast < 0.82);
  assert.ok(cloudCover(overcast,{},6) > 0.45);
  assert.ok(cloudCover(overcast,{},90) < 0.01);
  let c = 0;
  for (let i=0;i<360;i++) c = cloudCover(c,rain,1/60);
  assert.ok(Math.abs(c-overcast) < 1e-10);
});
