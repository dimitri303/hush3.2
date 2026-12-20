// Pane offsets in logical pixels. The outer edge remains behind the frame.
export function paneTravel(open, width) {
  const a = Math.max(0, Math.min(1, open));
  return a * a * (3 - 2 * a) * width * 0.41;
}

// Rain positions are normalised to the window. Render streaks tangent to
// their actual path, using the same gust for all three depth layers.
export function rainSlope(wind, time) {
  return 3 * (wind + Math.sin(time * 0.11) * 0.022);
}

export function advanceRain(drop, dt, slope, aspect, storm) {
  const dy = drop.vy * dt * (storm ? 1.3 : 1);
  drop.y += dy;
  drop.x += slope * dy / aspect;
  if (drop.y > 1.06) { drop.y = -0.06; drop.x = Math.random(); }
  if (drop.x > 1.05) drop.x -= 1.1;
  if (drop.x < -0.05) drop.x += 1.1;
}

// Initialise at the selected weather, then let the sky clear slowly after rain.
export function cloudCover(previous, weather, dt) {
  const target = weather.thunderstorm ? 1 : weather.snow ? 0.9 : weather.rain ? 0.82 : 0;
  if (previous == null) return target;
  return target + (previous - target) * Math.exp(-dt / (target > previous ? 3 : 16));
}
