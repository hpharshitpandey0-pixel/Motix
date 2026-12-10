<div align="center">

# Motix

**A generative kinetic typography and motion studio for the browser.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square)](tsconfig.json)
[![Node](https://img.shields.io/badge/Node-%3E%3D20-16a34a?style=flat-square)](package.json)
[![React](https://img.shields.io/badge/React-19-087ea4?style=flat-square)](package.json)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?style=flat-square)](vite.config.ts)

[Walkthrough](#live-walkthrough) · [What Makes This Different](#what-makes-this-different) · [Design Decisions](#design-decisions--trade-offs) · [Under the Hood](#under-the-hood) · [Architecture](#architecture) · [Quick Start](#quick-start) · [Development](#development)

</div>

---

Keyframing individual letters in traditional timelines takes hours of manual curve editing. **Motix** replaces manual keyframe graphs with an interactive vector artboard paired with an AI motion synthesizer: type multi-line copy, pick any Google Font parsed into real `opentype.js` Bezier outlines or import `.svg` shapes, sketch freehand motion trajectories on an infinite pan/zoom canvas, and generate deterministic `renderFrame(ctx, glyphs, paths, t, params, helpers)` JavaScript math with live physics sliders.

> **Core focus:** Direct vector manipulation + sandboxed 60fps code synthesis — exportable as React components, standalone HTML/JS, baked Bodymovin Lottie JSON, Animated SVG/CSS, Transparent WebM, and H.264 MP4.

---

## Live Walkthrough

![Motix Studio workflow overview](./assets/demo.svg)

1. **Compose layers & glyphs**: Add multiple typography or imported `.svg` layers, set morph targets, and switch Google Fonts dynamically via `opentype.js`.
2. **Sketch & refine Bezier trajectories**: Draw freehand strokes with the **Motion Brush** (simplified via Ramer–Douglas–Peucker into cubic Bezier anchors) and drag tangent handles directly on stage.
3. **Synthesize with any AI brain**: Choose **Gemini 4 Flash**, **Antigravity**, **Local Gemma / Ollama**, **Claude Code**, **Codex**, **OpenCode**, **Freebuff**, or the offline **Instant Math Brain** to produce editable animation math and live parameter sliders.
4. **Bake & export**: Scrub normalized time (`0.00 -> 1.00`) at 30 or 60 FPS, then export deterministic frames to **React**, **Vanilla JS**, **Lottie JSON**, **SVG/CSS**, **WebM**, or **MP4**.

---

## What Makes This Different

| Area | Typical Timeline / Prompt Tools | Motix |
| --- | --- | --- |
| **Motion authoring** | Locks animation inside opaque keyframe curves or baked video | Generates inspectable, editable `renderFrame` JavaScript alongside live UI sliders |
| **Typography geometry** | Treats text as flat raster or whole-box DOM transforms | Parses true font `.ttf` glyphs via `opentype.js` for vertex warping, liquid melt, and outline morphing |
| **Freehand pathing** | Static preset curves only | Converts hand-drawn brush strokes into cubic Bezier curves with draggable anchor handles |
| **AI brain flexibility** | Tied to a single paid API or client-exposed key inputs | Supports server-proxied cloud brains, localhost Ollama/Gemma models, and an offline procedural engine |
| **Code execution safety** | Runs `eval` directly on unvalidated strings | Validates AST tokens, blocks Unicode escapes and `ctx.canvas` escapes, and enforces per-frame loop/time caps |

---

## Design Decisions & Trade-offs

- **Server-side Google Font `.ttf` resolver (`server.ts`)**: Browser Google Fonts CSS requests return compressed `.woff2` files that `opentype.js` cannot parse directly. `/api/fonts/ttf` requests the `.ttf` stylesheet on the server, verifies the `fonts.gstatic.com` host allowlist, and caches binaries in memory so font outlines load reliably without CORS errors.
- **Instrumented sandbox over async workers (`src/sandbox.ts`)**: Running `renderFrame` synchronously on the 2D canvas keeps Bezier overlay editing and 60fps scrubbing zero-latency. To keep user-edited or AI-generated math safe, `compileRenderFrame` blocks restricted identifiers and Unicode escapes, requires braced loops instrumented with a 25,000-iteration / 16ms frame guard, and wraps `CanvasRenderingContext2D` in a Proxy blocking `.canvas` DOM traversal.
- **Client-side vector & video bakers (`src/exporters.ts`)**: Lottie JSON (`v5.7.4`), Animated SVG/CSS, Transparent WebM (`MediaRecorder`), and H.264 MP4 (`mp4-muxer` + WebCodecs `VideoEncoder`) run directly in the browser without server FFmpeg overhead. Note that hardware H.264 MP4 export requires WebCodecs or native `video/mp4` recording support in the user's browser, with Transparent WebM available as an alternative.

---

## Under the Hood

| Module | Size | Responsibility |
| --- | ---: | --- |
| [`server.ts`](./server.ts) | 354 lines | Express + Vite server, Google Fonts `.ttf` cache proxy, and multi-brain AI routes (`/api/agent/*`) |
| [`src/exporters.ts`](./src/exporters.ts) | 659 lines | Deterministic frame sampler, Bodymovin Lottie JSON baker, SVG/CSS generator, WebM and WebCodecs MP4 encoders |
| [`src/store.ts`](./src/store.ts) | 479 lines | Zustand studio store with multi-layer state, Bezier path state, 40-step Undo/Redo history, and `localStorage` sync |
| [`src/Artboard.tsx`](./src/Artboard.tsx) | 420 lines | Infinite pan/zoom canvas, safe-frame guides, interactive Bezier handles, and 60fps render loop |
| [`src/glyphEngine.ts`](./src/glyphEngine.ts) | 416 lines | `opentype.js` outline extraction, cubic normalization, vertex sine warp, liquid melt, shatter, and glyph morphing |
| [`src/agent.ts`](./src/agent.ts) | 351 lines | Brain catalog, preset recipes, localhost Ollama/LM Studio client, and offline procedural prompt synthesizer |
| [`src/bezier.ts`](./src/bezier.ts) | 343 lines | Ramer–Douglas–Peucker simplification, cubic Bezier fitting, arc-length lookup sampler, and safe SVG parser |
| [`src/sandbox.ts`](./src/sandbox.ts) | 228 lines | Token/escape validator, loop-guard instrumenter, and Proxy-isolated `renderFrame` evaluator |

---

## Architecture

```mermaid
flowchart LR
  UI["Motix Studio (React 19 + Zustand)"] --> Stage["Infinite Artboard + Bezier Overlay"]
  UI --> AgentClient["Multi-Brain Client (src/agent.ts)"]
  Stage --> Glyph["Glyph & Vertex Engine (opentype.js)"]
  Stage --> Sandbox["Sandboxed Evaluator (src/sandbox.ts)"]
  UI --> Export["Exporters (Lottie / SVG / React / WebM / MP4)"]
  AgentClient -->|"Cloud Brains"| Server["Express Server (server.ts)"]
  AgentClient -->|"localhost:11434"| LocalLLM["Local Gemma / Ollama"]
  Glyph -->|"/api/fonts/ttf"| Server
  Server --> Gemini["Gemini / Cloud Env Providers"]
  Server --> GFonts["fonts.gstatic.com TTF"]
```

---

## Quick Start

### Windows (PowerShell)

```powershell
git clone <your-repo-url> motix
Set-Location motix
npm install
Copy-Item .env.example .env
npm run dev
```

### macOS / Linux

```bash
git clone <your-repo-url> motix && cd motix
npm install
cp -n .env.example .env 2>/dev/null || true
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Project Structure

```text
motix/
├── assets/
│   └── demo.svg             # Studio workflow overview graphic
├── src/
│   ├── App.tsx              # Split-pane studio, layer inspector, Brain selector, timeline
│   ├── Artboard.tsx         # Infinite pan/zoom stage & Bezier handle editor
│   ├── ExportModal.tsx      # Multi-format export dialog
│   ├── agent.ts             # Multi-brain orchestrator & offline procedural engine
│   ├── bezier.ts            # RDP simplification, Bezier math & SVG path parser
│   ├── exporters.ts         # Lottie JSON, SVG/CSS, React/JS, WebM & MP4 bakers
│   ├── glyphEngine.ts       # opentype.js font loader & vertex morph/warp helpers
│   ├── main.tsx             # React root entry
│   ├── sandbox.ts           # Validated, loop-guarded renderFrame evaluator
│   ├── store.ts             # Zustand state, undo/redo history & localStorage sync
│   ├── styles.css           # Dark-mode precision studio theme
│   └── types.ts             # Shared TypeScript interfaces
├── .env.example             # Optional server-side AI provider key placeholders
├── index.html               # HTML entry point
├── metadata.json            # App metadata and server capability flags
├── package.json             # Dependencies and scripts
├── server.ts                # Express + Vite middleware & API proxy routes
├── tsconfig.json            # Strict TypeScript compiler config
└── vite.config.ts           # Vite server config (0.0.0.0:3000)
```

---

## Configuration & Troubleshooting

<details>
<summary>Environment Variables (Optional — For Cloud AI Brains)</summary>

No API keys are needed to run the studio, edit layers, sketch Bezier paths, use **Instant Math Brain**, or connect **Local Gemma / Ollama**. To enable server-side cloud brains, set any of these in `.env` or **Settings > Secrets**:

- `GEMINI_API_KEY` — Enables **Gemini 4 Flash** and **Antigravity** via `@google/genai`
- `ANTHROPIC_API_KEY` — Enables **Claude Code**
- `OPENAI_API_KEY` — Enables **Codex**
- `OPENROUTER_API_KEY` — Enables **Freebuff** and cloud **OpenCode**

</details>

<details>
<summary>Troubleshooting</summary>

- **Local Ollama / LM Studio connection**: Select **Local Gemma / Ollama** in the right panel and verify your local server is listening on `http://localhost:11434` (or `http://127.0.0.1:1234`) with CORS enabled. External non-localhost URLs are blocked by design.
- **MP4 export unavailable**: WebCodecs H.264 hardware encoding works in Chromium browsers (Chrome/Edge) and recent Safari versions. Use **WebM** export if your current browser lacks `VideoEncoder` `avc1.42001f` support.
- **Sandbox error banner**: Custom edits inside **Generated math** must define `function renderFrame(ctx, glyphs, paths, t, params, helpers)`, keep loops wrapped in `{ ... }`, and avoid restricted browser globals.

</details>

---

## Development

```bash
npm install
npm run lint     # TypeScript strict check (tsc --noEmit)
npm run build    # Production type check + Vite bundle
npm run dev      # Start Express + Vite dev server on port 3000
```

---

*Documented in [`repo-canvas`](https://github.com/error-mr/repo-canvas) style and hardened with [`loopHoles`](https://github.com/error-mr/loopHoles) static & security checks.*
