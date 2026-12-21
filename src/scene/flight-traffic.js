// One shared flight simulation for the window renderer and spatial audio.
export function advanceFlightTraffic(env, dt, enabled, random = Math.random) {
  if (!enabled) { env.airCars.length = 0; return; }
  const rand = (a, b) => a + random() * (b - a);
  env.nextAirCar -= dt;
  if (env.nextAirCar <= 0 && env.airCars.length < 3) {
    const dir = random() < 0.5 ? 1 : -1;
    const lane = random();
    env.airCars.push({
      x: dir > 0 ? -0.05 : 1.05, dir,
      y: 0.14 + lane * 0.36, size: 1.1 + (1 - lane) * 1.2,
      spd: rand(0.018, 0.04) * (0.6 + (1 - lane) * 0.6),
      bob: rand(0, 6), col: random() < 0.3 ? '255,90,200' : '120,220,255',
    });
    env.nextAirCar = rand(5, 16);
  }
  for (let i = env.airCars.length - 1; i >= 0; i--) {
    const car = env.airCars[i];
    car.x += car.spd * car.dir * dt;
    if (car.x < -0.08 || car.x > 1.08) env.airCars.splice(i, 1);
  }
}
