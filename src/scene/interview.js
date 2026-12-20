// Seconds in the edited tape. Cue times follow playback, including seeks and buffering.
export const dialogue = [
  [3.5, 5.16, "Host", "Tonight, on Vesper."],
  [5.5, 6.49, "Host", "Harper Vale."],
  [6.74, 8.84, "Host", "Do you remember your first time on this show?"],
  [10.08, 11.78, "Harper", "I was terrified."],
  [12.14, 14.57, "Harper", "I held that microphone with both hands."],
  [14.97, 16.78, "Host", "Then came the perfume campaign."],
  [17.04, 19.02, "Host", "And now, Neon Witness."],
  [19.25, 21.85, "Host", "They say you’re the most photographed woman in Tokyo."],
  [22.13, 23.47, "Host", "Does that ever get lonely?"],
  [26.15, 28.76, "Harper", "You’d be surprised how invisible you can feel…"],
  [28.98, 30.85, "Harper", "when everybody’s looking at you."],
  [32.94, 34.73, "Host", "And what do you do when you’re alone?"],
  [35.75, 36.92, "Harper", "I put a record on."],
  [37.18, 38.48, "Harper", "Turn the lights down."],
  [38.82, 39.77, "Harper", "Watch the city."],
  [41.12, 42.06, "Host", "That’s it?"],
  [42.95, 44.12, "Harper", "That’s everything."],
];

export function captionAt(t) {
  const cue = dialogue.find(([start,end]) => start <= t && t < end);
  return cue ? cue[2] + ' · ' + cue[3] : '';
}

export function colaBreak(t, enabled) {
  if (!enabled || t < 46.6 || t >= 51.5) return 0;
  return Math.min(1, (t-46.6)*4, (51.5-t)*4);
}
