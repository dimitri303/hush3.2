// Seconds in the edited tape. Cue times follow playback, including seeks and buffering.
export const dialogue = [
  [3.5, 4.925, "Host", "Tonight, on Vesper."],
  [5.175, 6.075, "Host", "Harper Vale."],
  [6.775, 9.798, "Host", "Do you remember your first time on this show?"],
  [10.248, 11.461, "Harper", "I was terrified."],
  [11.681, 14.205, "Harper", "I held that microphone with both hands."],
  [14.855, 17.097, "Host", "Then came the perfume campaign."],
  [17.347, 19.257, "Host", "And now, Neon Witness."],
  [19.907, 23.62, "Host", "They say you’re the most photographed woman in Tokyo."],
  [23.92, 25.433, "Host", "Does that ever get lonely?"],
  [26.483, 29.606, "Harper", "You’d be surprised how invisible you can feel…"],
  [29.826, 31.727, "Harper", "when everybody’s looking at you."],
  [32.727, 35.026, "Host", "And what do you do when you’re alone?"],
  [35.746, 37.016, "Harper", "I put a record on."],
  [37.436, 38.943, "Harper", "Turn the lights down."],
  [39.523, 40.482, "Harper", "Watch the city."],
  [41.282, 41.919, "Host", "That’s it?"],
  [43.039, 44.257, "Harper", "That’s everything."],
];

export function captionAt(t) {
  const cue = dialogue.find(([start,end]) => start <= t && t < end);
  return cue ? cue[2] + ' · ' + cue[3] : '';
}

export function colaBreak(t, enabled) {
  if (!enabled || t < 46.6 || t >= 51.5) return 0;
  return Math.min(1, (t-46.6)*4, (51.5-t)*4);
}
