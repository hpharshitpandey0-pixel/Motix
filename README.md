# Kinetix — Motion Studio

Kinetix is an open-source, browser-based kinetic typography playground. Phase 1 provides a dark split-pane studio, editable text rendered as individual OpenType glyph outlines, deterministic playback, and a local mock motion agent with tunable animation recipes.

## Run locally

```bash
npm install
npm run dev
```

## Phase 1 features

- **Glyph rendering:** Space Grotesk variable font is fetched and parsed with `opentype.js`; if it is unavailable, the canvas falls back to system typography.
- **Deterministic timeline:** Scrub normalized progress, play/pause, loop, choose duration, and switch between 30 and 60 fps.
- **Motion recipes:** Damped spring stagger, sine-wave liquid warp, and Bezier-inspired path follow, with live parameter sliders.
- **Mock motion agent:** Prompt text selects a recipe locally—try “liquid wave”, “follow an arc”, or a spring description.
- **Motion brush:** Select Motion brush and sketch directly on the artboard. The displayed stroke is simplified with Ramer–Douglas–Peucker before smoothing.
- **Generated math drawer:** Inspect or copy the dependency-free animation-function example for the active recipe.

The mock agent runs entirely in the browser and does not call an LLM. Export encoders, SVG imports, and production path-to-Lottie baking are not part of this Phase 1 foundation.
