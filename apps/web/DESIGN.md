---
name: Fitzen Premium
description: One sunset. A photograph of the evening sky opens every page, plain cards sit on it, and a few cards are lit in its colours, ember, dawn, dusk and night.
colors:
  canvas: "#eceef2 (dark: #0a0c11)"
  surface: "#ffffff, a cool graphite in dark mode"
  signals: "--ember #ff5a1f (effort, heart) / --dawn #d2447a / --dusk #2f73d9 (sleep, breathing) / --night-ink #5a5fd0; brighter steps in dark mode"
  ink: "#161616"
  live accent: "#ff5a1f: where you are, latest reading, today, wordmark"
  form judgement: "green / amber / red, reserved for movement quality"
typography:
  interface: "Hanken Grotesk Variable"
  scenes: "Newsreader Variable, weight about 300, landing and sign-in headlines only"
  readings: "Fitzen Digits (numerals cut from Doto), every measured value"
---

# Fitzen Premium

**Where it lives.** `src/styles.css` is the only stylesheet entry. It loads the fonts and every earlier sheet into `@layer base`, then `src/x/premium.css` unlayered, so `premium.css` wins over any older rule that is not `!important`. For those, edit the old line. Add new styling to `premium.css`; do not import CSS from a component.

- **Scene.** `PageHead photo={…}` hangs a photograph behind the top bar, the title and the top of the first cards (`.x-scene` in `premium.css`). Text on it is white in both themes, so the scrim must keep it at 4.5:1. Home uses its background choice, Train the gym, Reports the stadium track, Health the clouds.
- **Cards.** 30px radius (26px on phones), no borders or shadows. Most cards are plain. `Card look="ember | dawn | dusk | night"` lights a card: deep colour at the bottom, a small sun in the top right corner. Use one or two on a screen, for the number that matters, never on every tile.
- **Numbers.** Every reading is set in dots with `font-family:var(--num)`; add a new value's selector to the one list in `premium.css` that does this. The face holds only numerals, so the unit beside it stays small, grey and in the interface face. Dates, captions and axis labels under 14px stay plain, because dots blur at that size.
- **Instruments.** `src/x/Instruments.tsx` holds the small drawings under a number, and the drawing depends on the measurement: a dial for a score, a gauge for a value inside a normal range, bars for daily amounts, a line for a trend, dots for a share, a ruler for weight. With no data they stay unlit and the tile says "No readings yet". Never write a fixed white or black on a themed surface; use `--x-surface`, `--x-well` and the inks.
- **Charts.** Thin marks, one hue per measurement, the latest point brightest. The week table tints each row by its own range.
- **Buttons.** Solid black pill for the one main action (white in dark mode and on night cards), quiet white pill for the rest. "Finish" in a live session is the only orange button.
- **Home widgets.** The catalogue, sizes (small, wide, tall), looks and starter layouts are in `src/x/homeLayout.ts`; new widgets go in `Widgets.tsx` and `Home.tsx`. A photo widget is the picture with a scrim and white text on it, no panel over the subject. Starter layouts fill whole rows of four.
- **Navigation.** Four words on dark glass over the scene; the current page is a solid white pill that slides. The phone dock follows the theme. Health sections use a sliding ember underline.
- **Imagery.** Real athletes and movement photos, all in evening light. Scene photos are Unsplash free-licence files: gym `photo-1742522197042-6a1f083f2330`, stadium `photo-1710993115028-74742698a22b`, clouds `photo-1778945469600-bef900cec017`, sunrise `photo-1594882645126-14020914d58d`. The dusk meadow appears only on landing and sign-in. The app window on the landing page is a real screenshot in labelled sample mode (`src/x/art/app-home.webp`); retake it when Home changes.
- **3D athlete.** `<Athlete def>` (`src/app/Figure.tsx`, drawn by `Athlete3D.tsx` with three.js) replays the exercise's own reference landmarks with its equipment and measured angle. It loads near the viewport, pauses off screen and falls back to photos without WebGL, on weak devices and offline. Dark surfaces get the light body, light surfaces the graphite one.
- **Motion.** Everything lives in `src/app/motion.ts` and the "motion" part of `premium.css`. Wrap a change of content in `transition(update)`; pages choose their own direction in `App.tsx` (forward, back, open). Cards fold in, lean to the pointer and spring when pressed; the theme opens as a circle from its button. All of it stops under Reduce Motion, and the live session has none.
- **Live session.** Always dark graphite so the joint colours carry the feedback.

**Floor.** Text contrast 4.5:1, 44px touch targets, visible focus, labelled scroll regions, reduced motion and reduced transparency honoured. No invented counts, testimonials or partners; sample data is always labelled. Liquid Glass stays optional and off by default.
