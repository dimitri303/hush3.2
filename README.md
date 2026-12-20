# Hush OS 3.3.1

An ambient room for a second monitor: a quiet apartment above a neon city, drawn entirely with Canvas 2D. The light follows the real London day, the weather on the window can follow the real London weather, and the room reacts to it.

**Live:** https://dimitri303.github.io/hush3.2/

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

Needs Node 20 or later.

```bash
git clone https://github.com/dimitri303/hush3.2.git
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

The city follows the apartment clock. West Exchange empties floor by floor. In Kasane Terraces an occasional arrival lights a hallway and then a second room. Lantern Row advertises Side B from 19:00 until closing at 02:00, with Yoru sharing the space. At 03:00 all four campaign screens are dark. East Yard starts recruiting at 04:30 as the loading bays wake up.

The six posters share one WebP atlas. Settings → Effects → Local Adverts restores the painted signs when switched off. City Routines controls the opening hours and neighbourhood lights. With routines disabled, the signs use their 22:00 programme. To preview the schedules, enable debug mode with Ctrl+Shift+G, press E and change the hour. Allow four seconds for fades with reduced motion.

Wet roads bring out the tyres on the existing traffic recording. Buildings soften the train as each carriage passes behind them. There is no continuous electrical tone.

### Vesper Pictures · After Hours

Choose Vesper TV on the CRT or in Settings → Room for a silent 132-second film retrospective starring Harper Vale. The programme includes the Tokyo premiere, an interview portrait, on-set photography and a preview of The Silent City. After Hours credits Kazuo Mori as director and Dimitri Spiropoulos for original music. The hi-fi keeps playing independently. Play Midnight Premiere selects Vesper and returns the camera to the room for a condensed 65-second showing. The TV remains on Vesper when the showing ends. Stop it from either control panel, by powering off the TV or by changing channels. Replay respects reduced motion and the individual city effect switches. A major event already under way must finish first. The natural premiere schedule and cooldown stay independent.


### Ambient and Night Drive

Ambient follows a ferry across a mountain lake from sunset to moonlight. Night Drive follows traffic above the waterfront towards East Yard. Both channels are silent. Their 216 px pictures update at 15 and 24 fps respectively, capped by the room frame rate. Low Power reduces both to 10 fps. Reduced motion holds the programmes still.

Both channels share a 12-second advert break every three minutes, starting 36 seconds into the session. The opening pair varies by start time. Nine of twelve regular slots feature local businesses. Each campaign follows up on a city sign. Switch off City Broadcasts in Settings → Effects for uninterrupted viewing and to disable the linked premiere.
