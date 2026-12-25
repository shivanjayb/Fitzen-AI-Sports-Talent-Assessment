---
name: Fitzen Premium
description: Editorial, quiet and tactile. A grey studio canvas, white cards, one near-black card, light numerals, and orange only where something is live.
colors:
  canvas: "#ececeb (dark: #0c0c0d)"
  surface: "#ffffff (dark: #19191b)"
  night card: "#1b1b1d in both themes"
  ink: "#161616"
  live accent: "#ff5a1f: latest reading, today, wordmark; never decoration"
  form judgement: "green / amber / red, reserved for movement quality"
typography:
  interface: "Hanken Grotesk Variable"
  scenes: "Newsreader Variable, weight about 300, landing and sign-in headlines only"
  heart readouts: "Doto Variable, HR / resting HR / HRV numerals only"
---

# Fitzen Premium

**Where it lives.** `src/styles.css` is the only stylesheet entry. It loads the fonts and every earlier sheet into `@layer base`, then `src/x/premium.css` unlayered, so `premium.css` wins over any older rule that is not `!important`. For those, edit the old line. Add new styling to `premium.css`; do not import CSS from a component.

- **Cards.** 30px radius (26px on phones), no borders or shadows. One near-black card per view carries the main number.
- **Numbers.** Large, light, tight; the unit is small and grey next to it.
- **Metric tiles.** `Card metric="…"` sets `data-metric`, which gives each signal its own pastel mesh. Tiles stay light in dark mode on purpose.
- **Charts.** Dotted columns for daily amounts, a thin ink line for continuous readings. The latest point alone is orange.
- **Buttons.** Solid black pill for the one main action (white in dark mode and on night cards), quiet white pill for the rest. "Finish" in a live session is the only orange button.
- **Navigation.** Black pill with a white current item: top bar on desktop, bottom dock on phones.
- **Imagery.** Real athletes and movement photos. The dusk meadow appears only on landing and sign-in. The app window on the landing page is a real screenshot in labelled sample mode (`src/x/art/app-home.webp`); retake it when Home changes.
- **Live session.** Always dark graphite so the joint colours carry the feedback.

**Floor.** Text contrast 4.5:1, 44px touch targets, visible focus, labelled scroll regions, reduced motion and reduced transparency honoured. No invented counts, testimonials or partners; sample data is always labelled. Liquid Glass stays optional and off by default.
