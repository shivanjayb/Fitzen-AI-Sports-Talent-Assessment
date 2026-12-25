---
name: Fitzen
description: Silver ground, white and jet panels, one saturated light per signal, dot-matrix readouts.
colors:
  ground: "#ececeb light / #09090a dark"
  surface: "#ffffff light / near-black panel dark"
  jet: "contrast panels, navigation, selected controls"
  ember: "#f2540c brand accent and today marker"
  signals: "recovery jet, sleep indigo, strain ember, heart crimson"
typography:
  text: "Manrope Variable, bundled"
  display: "Libre Caslon Display (Google Fonts), falls back to Didot, Bodoni 72, Georgia"
---

# Fitzen visual system

`src/x/lux.css` is the last stylesheet and the source of truth for the app. `src/x/performance.css` owns the landing page. Older layers (`app/glass.css`, `app/quiet.css`, `x/studio.css`, `x/refinements.css`, `x/surfaces.css`) still supply layout, so change appearance in `lux.css` first.

- **Ground and panels.** Silver ground, white panels, jet panels for contrast. Radii run from 16px controls to 28-40px panels. Dark mode uses the same tokens; never hard-code white or black on a surface that changes with the theme.
- **Dot matrix is the signature.** `Dots.tsx` draws headline readouts (recovery, sleep, form score) and bar charts use columns of dots. Use it for one number per view; everything else is Manrope.
- **Signal colour.** Sleep, strain and heart rate each keep one mesh-gradient tile. These colours identify a signal and never mean good or bad. Form judgement stays green, amber and red.
- **Display serif.** Only on photographic headlines (landing, Home hero, exercise hero, guided start). Not for data, labels or controls.
- **Navigation.** Jet pill with a white active item on desktop; a floating jet dock with a white circle on phones.
- **Glass.** Solid by default. The Liquid Glass setting in Profile and its three levels stay supported.
- **Floor.** 44px controls, visible focus, text contrast of at least 4.5:1 (3:1 at 24px and above), reduced motion honoured, no horizontal scroll from 390px up.

Data rules are unchanged: missing signals are shown as missing and never as zero, sample data is always labelled, only eligible attempts are compared, and the landing score (89, 5 of 6 reps) is the real output of the built-in bodyweight squat demo. Re-check it if the engine changes.
