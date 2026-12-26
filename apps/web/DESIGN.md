---
name: Fitzen Premium
description: Editorial, quiet and tactile. A grey studio canvas, light numerals, and cards in one two-colour family, ember and dusk, taken from the photography.
colors:
  canvas: "#ececeb (dark: #0c0c0d)"
  surface: "#ffffff (dark: #19191b)"
  ember / dusk: "#ffb68d / #b3c8ef, the only two card tints; darker in dark mode"
  night card: "#1b1b1d, behind photographs only"
  ink: "#161616"
  live accent: "#ff5a1f: where you are, latest reading, today, wordmark"
  form judgement: "green / amber / red, reserved for movement quality"
typography:
  interface: "Hanken Grotesk Variable"
  scenes: "Newsreader Variable, weight about 300, landing and sign-in headlines only"
  heart readouts: "Doto Variable, HR / resting HR / HRV numerals only"
---

# Fitzen Premium

**Where it lives.** `src/styles.css` is the only stylesheet entry. It loads the fonts and every earlier sheet into `@layer base`, then `src/x/premium.css` unlayered, so `premium.css` wins over any older rule that is not `!important`. For those, edit the old line. Add new styling to `premium.css`; do not import CSS from a component.

- **Cards.** 30px radius (26px on phones), no borders or shadows. Cards follow the theme; only a photograph stays dark in the light theme.
- **Numbers.** Large, light, tight; the unit is small and grey next to it.
- **Metric tiles.** `Card metric="…"` sets `data-metric`, which picks the ember mesh (effort, heart) or the dusk mesh (rest, breathing). No other hues. One colour set (`--m1..3`) serves both themes: `--tone` and `--rich` turn the pastels into deep colours in dark mode. Never write a fixed white or black on something that sits on a themed surface; use `--pill`, `--x-surface`, `--x-well` and the inks.
- **Charts.** Dotted columns for daily amounts, a thin ink line for continuous readings. The latest point alone is orange.
- **Buttons.** Solid black pill for the one main action (white in dark mode and on night cards), quiet white pill for the rest. "Finish" in a live session is the only orange button.
- **Home widgets.** The catalogue, sizes (small, wide, tall), looks (ember, dusk, plain, photo) and starter layouts are in `src/x/homeLayout.ts`; new widgets go in `Widgets.tsx` and `Home.tsx`. A photo widget is the picture plus a `.w-panel` in the theme's colour. Starter layouts fill whole rows of four.
- **Navigation.** Four words on a theme-coloured pill; the current one gets its icon and an ember highlight that slides. Same colours for the phone dock; the Health sections use a sliding ember underline.
- **Imagery.** Real athletes and movement photos. The dusk meadow appears only on landing and sign-in. The app window on the landing page is a real screenshot in labelled sample mode (`src/x/art/app-home.webp`); retake it when Home changes.
- **3D athlete.** `<Athlete def>` (`src/app/Figure.tsx`, drawn by `Athlete3D.tsx` with three.js) replays the exercise's own reference landmarks with its equipment and measured angle. It loads near the viewport, pauses off screen and falls back to photos without WebGL, on weak devices and offline. Dark surfaces get the light body, light surfaces the graphite one.
- **Motion.** Everything lives in `src/app/motion.ts` and the "motion" part of `premium.css`. Wrap a change of content in `transition(update)`; pages choose their own direction in `App.tsx` (forward, back, open). Cards fold in, lean to the pointer and spring when pressed; the theme opens as a circle from its button. All of it stops under Reduce Motion, and the live session has none.
- **Live session.** Always dark graphite so the joint colours carry the feedback.

**Floor.** Text contrast 4.5:1, 44px touch targets, visible focus, labelled scroll regions, reduced motion and reduced transparency honoured. No invented counts, testimonials or partners; sample data is always labelled. Liquid Glass stays optional and off by default.
