# Hush OS 3.3.3

An ambient room for a second monitor: a quiet apartment above a neon city, drawn entirely with Canvas 2D. The light follows the real London day, the weather on the window can follow the real London weather, and the room reacts to it.


## Using it

Select Vesper TV to see Harper Vale. Live World follows London time and weather. Low Power caps rendering at 20 fps. [Release notes and preview instructions](docs/3.3.md).

Click things in the room to use them:

| Object | What it does |
|---|---|
| Window | Weather (live London, clear, rain, snow, storm), open or close the window, lean out |
| Hi-fi | Vinyl or radio, play and pause, previous and next |
| TV | Ambient, Anime, Night Drive and Vesper channels, power and premiere replay |
| Lamp | On and off |
| Hologram cube | Changes the mood |
| Clock | Opens Settings |

**Keys:** `M` opens Settings, `F` toggles full screen, `Esc` closes Settings or steps back from an object.

**Settings** (`M`, the room clock, or the button bottom left) has time of day, weather, the room, volume sliders (master, music, rain and weather, city, room), display (quality, frame rate, full screen, on-screen clock) and Effects, where every optional visual and ambient effect can be switched on or off. Choices are remembered in the browser.

The city keeps its own hours: offices empty through the evening, homes go dark one by one after midnight, trains stop running in the small hours and start again before dawn. Now and then something small happens out there. Nothing announces it.

## Running it locally

Clone the repository first. Requires Node 20 or later.

```bash
cd hush3.2
npx -y pnpm@10 install
npx -y pnpm@10 dev
```

Then open http://localhost:5173/hush3.2/.

Other commands: `pnpm build` (production build), `pnpm preview` (serve the build), `pnpm typecheck`, `pnpm test` (regression tests), `pnpm test:e2e` (browser smoke test, after a build) and `pnpm check:assets`. pnpm is pinned to version 10; version 12 fails to install.

Every pull request runs the type check, the tests, the asset check and a build. Merging to `main` deploys to GitHub Pages.

## For developers

`CLAUDE.md` describes the architecture: the render passes, the performance rules, the split render modules and the optional effects. Developer tools are hidden from normal use: `Ctrl+Shift+G` turns on debug mode, after which `L` opens the city panel, `E` the environment panel (time override, rare event triggers, audio layers) and `W` the speaker calibration.

## Traffic recording

[Highway from Bridge, Center](https://commons.wikimedia.org/wiki/File:Highway_from_bridge_center.ogg) by stephan, PDSounds 203, public domain. The local 153-second MP3 uses a mono excerpt with distance filtering, dynamic compression and a five-second crossfade. The City slider controls traffic and trains. Room controls object sounds, and Sill Drips uses the weather volume.

## Phase 3 neighbourhoods

The city follows the apartment clock. West Exchange empties floor by floor. In Kasane Terraces an occasional arrival lights a hallway and then a second room. Lantern Row advertises Side B from 19:00 until closing at 02:00, with Yoru sharing the space. At 03:00 all four campaign screens are dark. At 04:30 the East Yard screens wake up with adverts for the Sorai GT flying coupé and Red Orbit weekends on Mars. Look for Naru Cybernetics at West Exchange and Cocoa Cola in Kasane Terraces.

Nine local advertisers share two WebP atlases. Settings → Effects → Local Adverts restores the painted signs when switched off. City Routines controls the opening hours and neighbourhood lights. With routines disabled, the signs use their 22:00 programme. To preview the schedules, enable debug mode with Ctrl+Shift+G, press E and change the hour. Allow four seconds for fades with reduced motion.

Wet roads bring out the tyres on the existing traffic recording. Buildings soften the train as each carriage passes behind them. There is no continuous electrical tone.

### Vesper Pictures · Neon Witness

Choose **Vesper TV** to watch [In Conversation](public/assets/vesper.mp4), a one-minute interview with Harper Vale on the night of the Tokyo premiere. The 1981 studio appearance, 1983 VELA campaign, red carpet and 1986 film preview are short inserts in the same programme. The dialogue was recorded in advance with ElevenLabs using Harper Vale and Eric. Playback makes no calls to ElevenLabs. The close-ups use an audio-driven performance based on Harper’s studio portrait. The CRT adds its own scanlines and a short Cocoa Cola spot over the end card when both Local Adverts and City Broadcasts are enabled.

Focus the TV to hear the dialogue more clearly. **Interview ↺** starts it again without a city event. **CC** toggles captions. Vesper volume and captions are saved. A restored channel starts muted until you interact with the TV. The soundtrack passes through Master independently of the hi-fi. Changing channels, switching off or hiding the page pauses the tape.

After the interview the silent 132-second film retrospective plays, then the programme repeats. Reduced motion or a video decoding error keeps the stills programme available. **Play Midnight Premiere** starts the tape from the beginning with the existing 65-second city event. Stopping that event leaves Vesper tuned in. The natural premiere schedule and cooldown stay independent.

[Preview the interview on the CRT](docs/interview.jpg)

### Ambient and Night Drive

Ambient follows a ferry across a mountain lake from sunset to moonlight. Night Drive follows traffic above the waterfront towards East Yard. Both channels are silent. Their 216 px pictures update at 15 and 24 fps respectively, capped by the room frame rate. Low Power reduces both to 10 fps. Reduced motion holds the programmes still.

Both channels share a 12-second advert break every three minutes, starting 36 seconds into the session. The opening pair varies by start time. Nine of twelve regular slots feature local businesses. Each campaign follows up on a city sign. Switch off City Broadcasts in Settings → Effects for uninterrupted viewing and to disable the linked premiere.
