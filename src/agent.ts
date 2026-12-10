import type { BrainId, MotionAgentOutput, ParamSchema, PresetId } from './types'

export type BrainDefinition = {
  id: BrainId
  label: string
  group: 'Cloud' | 'Local' | 'Built-in'
  detail: string
}

export const BRAIN_CATALOG: BrainDefinition[] = [
  { id: 'gemini', label: 'Gemini 4 Flash', group: 'Cloud', detail: 'Server Gemini SDK' },
  { id: 'antigravity', label: 'Antigravity', group: 'Cloud', detail: 'Gemini Agentic Coding' },
  { id: 'local-ollama', label: 'Local Gemma / Ollama', group: 'Local', detail: 'Localhost LLM endpoint' },
  { id: 'opencode', label: 'OpenCode', group: 'Cloud', detail: 'OpenRouter / Free models' },
  { id: 'freebuff', label: 'Freebuff', group: 'Cloud', detail: 'Free open-weights router' },
  { id: 'claude', label: 'Claude Code', group: 'Cloud', detail: 'Anthropic server env' },
  { id: 'codex', label: 'Codex', group: 'Cloud', detail: 'OpenAI server env' },
  { id: 'procedural', label: 'Instant Math Brain', group: 'Built-in', detail: 'Offline deterministic synthesis' },
]

export const PRESET_RECIPES: Record<Exclude<PresetId, 'custom'>, MotionAgentOutput> = {
  spring: {
    name: 'Elastic pop',
    description: 'Letters drop with damped spring physics and squash on impact.',
    params: [
      { key: 'stiffness', label: 'Stiffness', min: 2, max: 18, step: 0.5, value: 8.5 },
      { key: 'damping', label: 'Damping', min: 2, max: 14, step: 0.5, value: 6.5 },
      { key: 'squash', label: 'Impact squash', min: 0, max: 0.45, step: 0.02, value: 0.2, suffix: '%' },
      { key: 'stagger', label: 'Stagger', min: 0, max: 0.16, step: 0.01, value: 0.05, suffix: 's' },
    ],
    code: `function renderFrame(ctx, glyphs, paths, t, params, helpers) {
  const stiffness = params.stiffness ?? 8.5;
  const damping = params.damping ?? 6.5;
  const squash = params.squash ?? 0.2;
  const stagger = params.stagger ?? 0.05;
  const elapsed = t * helpers.duration;

  glyphs.forEach((glyph, i) => {
    const local = helpers.clamp((elapsed - i * stagger) / Math.max(0.2, helpers.duration * 0.65), 0, 1);
    const ease = helpers.spring(local * stiffness, 3.2, damping);
    const dropY = (1 - ease) * -140;
    const impact = Math.exp(-Math.pow((local - 0.58) * 11, 2));
    const scaleY = 1 - impact * squash;
    const scaleX = 1 + impact * (squash * 0.65);
    const rot = (1 - ease) * (i % 2 ? 0.16 : -0.16);

    helpers.drawGlyph(ctx, glyph, {
      x: glyph.x,
      y: glyph.y + dropY,
      rotation: rot,
      scaleX,
      scaleY,
      alpha: helpers.clamp(0.15 + local * 1.4, 0, 1),
    });
  });
}`,
  },
  liquid: {
    name: 'Liquid melt',
    description: 'Sine-wave vertex warping ripples and melts every glyph contour.',
    params: [
      { key: 'amplitude', label: 'Wave amplitude', min: 0, max: 28, step: 1, value: 12, suffix: 'px' },
      { key: 'frequency', label: 'Wave frequency', min: 1, max: 12, step: 0.5, value: 4.5 },
      { key: 'melt', label: 'Liquid melt', min: 0, max: 1, step: 0.05, value: 0.45 },
      { key: 'speed', label: 'Flow speed', min: 0.5, max: 10, step: 0.5, value: 4, suffix: 'x' },
    ],
    code: `function renderFrame(ctx, glyphs, paths, t, params, helpers) {
  const amp = params.amplitude ?? 12;
  const freq = params.frequency ?? 4.5;
  const melt = params.melt ?? 0.45;
  const speed = params.speed ?? 4;
  const elapsed = t * helpers.duration;

  glyphs.forEach((glyph, i) => {
    const wave = Math.sin(i * 0.7 - elapsed * speed);
    const dy = Math.sin(i * freq * 0.22 - elapsed * speed * 1.2) * amp;
    const dx = wave * (amp * 0.28);
    const rot = wave * 0.06;

    helpers.drawGlyph(ctx, glyph, {
      x: glyph.x + dx,
      y: glyph.y + dy,
      rotation: rot,
      warpX: amp * 0.45,
      warpY: amp * 0.75,
      warpFreq: freq * 0.015,
      warpPhase: elapsed * speed + i * 0.6,
      melt: melt * (0.4 + 0.6 * Math.sin(t * Math.PI)),
      alpha: 1,
    });
  });
}`,
  },
  path: {
    name: 'Bezier follow',
    description: 'Glyphs glide and orient smoothly along your drawn Motion Brush path.',
    params: [
      { key: 'follow', label: 'Path blend', min: 0, max: 1, step: 0.02, value: 1 },
      { key: 'spread', label: 'Glyph spacing', min: 0.02, max: 0.16, step: 0.005, value: 0.06 },
      { key: 'align', label: 'Tangent rotate', min: 0, max: 1, step: 0.05, value: 0.85 },
      { key: 'arcLift', label: 'Fallback arc', min: 0, max: 160, step: 5, value: 85, suffix: 'px' },
    ],
    code: `function renderFrame(ctx, glyphs, paths, t, params, helpers) {
  const follow = params.follow ?? 1;
  const spread = params.spread ?? 0.06;
  const align = params.align ?? 0.85;
  const arcLift = params.arcLift ?? 85;
  const path = paths[0];
  const total = Math.max(1, glyphs.length - 1);

  glyphs.forEach((glyph, i) => {
    const u = helpers.clamp(t * 1.25 - i * spread, 0, 1);
    if (path && path.length > 8) {
      const pt = helpers.pathPoint(path, u);
      const offsetOrder = (i - total / 2) * (glyph.width * 0.12);
      const tx = helpers.lerp(glyph.x, pt.x + offsetOrder, follow);
      const ty = helpers.lerp(glyph.y, pt.y, follow);
      helpers.drawGlyph(ctx, glyph, {
        x: tx,
        y: ty,
        rotation: pt.angle * align * follow,
        alpha: helpers.clamp(0.2 + u * 1.6, 0, 1),
      });
    } else {
      const angle = (1 - u) * Math.PI;
      const dx = Math.cos(angle) * arcLift * 0.45 * (i % 2 ? 1 : -1);
      const dy = -Math.sin(angle) * arcLift;
      helpers.drawGlyph(ctx, glyph, {
        x: glyph.x + dx,
        y: glyph.y + dy,
        rotation: (1 - u) * (i % 2 ? 0.25 : -0.25),
        alpha: helpers.clamp(0.2 + u * 1.4, 0, 1),
      });
    }
  });
}`,
  },
  morph: {
    name: 'Vertex morph & shatter',
    description: 'Glyph outlines shatter outward and vertex-morph into the target word.',
    params: [
      { key: 'morphWindow', label: 'Morph center', min: 0.2, max: 0.85, step: 0.05, value: 0.55 },
      { key: 'shatter', label: 'Shatter spread', min: 0, max: 140, step: 5, value: 45, suffix: 'px' },
      { key: 'warp', label: 'Liquid bridge', min: 0, max: 24, step: 1, value: 10, suffix: 'px' },
      { key: 'stagger', label: 'Stagger', min: 0, max: 0.12, step: 0.01, value: 0.03, suffix: 's' },
    ],
    code: `function renderFrame(ctx, glyphs, paths, t, params, helpers) {
  const morphCenter = params.morphWindow ?? 0.55;
  const shatter = params.shatter ?? 45;
  const warp = params.warp ?? 10;
  const stagger = params.stagger ?? 0.03;

  glyphs.forEach((glyph, i) => {
    const localT = helpers.clamp(t - i * stagger, 0, 1);
    const morphAmount = helpers.smoothstep(morphCenter - 0.22, morphCenter + 0.22, localT);
    const burst = Math.sin(localT * Math.PI);
    const angle = i * 1.9;
    const dx = Math.cos(angle) * shatter * burst * 0.45;
    const dy = Math.sin(angle) * shatter * burst * 0.45;

    helpers.drawGlyph(ctx, glyph, {
      x: glyph.x + dx,
      y: glyph.y + dy,
      rotation: burst * (i % 2 ? 0.22 : -0.22),
      scaleX: 1 + burst * 0.14,
      scaleY: 1 - burst * 0.1,
      warpY: warp * burst,
      warpFreq: 0.04,
      warpPhase: localT * 10 + i,
      shatter: burst * (shatter * 0.18),
      morph: morphAmount,
      alpha: 1,
    });
  });
}`,
  },
}

export function synthesizeProceduralMotion(prompt: string, hasPath: boolean): MotionAgentOutput {
  const lower = prompt.toLowerCase()
  const wantsMorph = /morph|transform|word|next|into|shatter|explode|split/.test(lower)
  const wantsLiquid = /liquid|melt|wave|ripple|goo|fluid|drip|water/.test(lower)
  const wantsPath = /path|brush|follow|trace|bezier|curve|arc|trajectory/.test(lower) || (hasPath && !wantsLiquid && !wantsMorph)

  const squashMatch = lower.match(/(\d+)\s*%\s*(?:squash|impact|compress)?/)
  const extractedSquash = squashMatch ? Math.min(0.45, Math.max(0.05, Number(squashMatch[1]) / 100)) : 0.2

  if (wantsMorph) {
    const base = structuredClone(PRESET_RECIPES.morph)
    base.name = 'Prompt morph & burst'
    base.description = `Synthesized from prompt: "${prompt.slice(0, 68)}${prompt.length > 68 ? '…' : ''}"`
    return base
  }
  if (wantsLiquid) {
    const base = structuredClone(PRESET_RECIPES.liquid)
    base.name = 'Prompt liquid warp'
    base.description = `Synthesized from prompt: "${prompt.slice(0, 68)}${prompt.length > 68 ? '…' : ''}"`
    if (/heavy|deep|big/.test(lower)) {
      base.params[0].value = 20
      base.params[2].value = 0.7
    }
    return base
  }
  if (wantsPath) {
    const base = structuredClone(PRESET_RECIPES.path)
    base.name = 'Prompt path flow'
    base.description = `Synthesized from prompt: "${prompt.slice(0, 68)}${prompt.length > 68 ? '…' : ''}"`
    return base
  }

  const base = structuredClone(PRESET_RECIPES.spring)
  base.name = 'Prompt spring impact'
  base.description = `Synthesized from prompt: "${prompt.slice(0, 68)}${prompt.length > 68 ? '…' : ''}"`
  const squashParam = base.params.find((p) => p.key === 'squash')
  if (squashParam) squashParam.value = Number(extractedSquash.toFixed(2))
  if (/heavy|slam|hard/.test(lower)) {
    base.params[0].value = 11.5
    base.params[1].value = 5.5
  }
  return base
}

function normalizeAgentResult(raw: unknown): MotionAgentOutput {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Agent output is empty.')
  }
  const obj = raw as Record<string, unknown>
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Generated motion'
  const description =
    typeof obj.description === 'string' && obj.description.trim()
      ? obj.description.trim()
      : 'AI-synthesized kinetic typography math.'
  const code = typeof obj.code === 'string' ? obj.code.trim() : ''
  if (!code) {
    throw new Error('Agent did not return a renderFrame function.')
  }
  const rawParams = Array.isArray(obj.params) ? obj.params : []
  const params: ParamSchema[] = rawParams
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .slice(0, 8)
    .map((p, idx) => {
      const min = Number.isFinite(Number(p.min)) ? Number(p.min) : 0
      const max = Number.isFinite(Number(p.max)) && Number(p.max) > min ? Number(p.max) : min + 100
      const step = Number.isFinite(Number(p.step)) && Number(p.step) > 0 ? Number(p.step) : (max - min) / 50
      const rawVal = Number(p.value)
      const value = Number.isFinite(rawVal) ? Math.min(max, Math.max(min, rawVal)) : (min + max) / 2
      return {
        key: typeof p.key === 'string' && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(p.key) ? p.key : `param${idx + 1}`,
        label: typeof p.label === 'string' && p.label.trim() ? p.label.trim() : `Param ${idx + 1}`,
        min,
        max,
        step,
        value,
        suffix: typeof p.suffix === 'string' ? p.suffix : undefined,
      }
    })

  return { name, description, code, params }
}

export function validateLocalEndpoint(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') return null
    return parsed.toString().replace(/\/$/, '')
  } catch {
    return null
  }
}

export async function invokeMotionBrain(opts: {
  brain: BrainId
  prompt: string
  currentText: string
  hasPath: boolean
  layerCount: number
  duration: number
  localEndpoint: string
  localModel: string
}): Promise<{ output: MotionAgentOutput; note: string }> {
  if (opts.brain === 'procedural') {
    return {
      output: synthesizeProceduralMotion(opts.prompt, opts.hasPath),
      note: 'Synthesized locally via Instant Math Brain.',
    }
  }

  if (opts.brain === 'local-ollama') {
    const baseUrl = validateLocalEndpoint(opts.localEndpoint)
    if (!baseUrl) {
      throw new Error('Local model URL must use http://localhost or http://127.0.0.1.')
    }
    const endpoint = baseUrl.endsWith('/v1') ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: opts.localModel || 'gemma3:4b',
        temperature: 0.3,
        messages: [
          {
            role: 'system',
            content:
              'Output ONLY raw JSON { "name": string, "description": string, "code": "function renderFrame(ctx, glyphs, paths, t, params, helpers) { ... }", "params": [{ "key": string, "label": string, "min": number, "max": number, "step": number, "value": number, "suffix"?: string }] }. Use helpers.drawGlyph(ctx, glyph, { x, y, rotation, scaleX, scaleY, alpha, warpX, warpY, melt, morph, shatter }), helpers.spring, helpers.pathPoint(paths[0], u), helpers.clamp, helpers.lerp, helpers.smoothstep.',
          },
          {
            role: 'user',
            content: `Create a 60fps kinetic typography renderFrame for: "${opts.prompt}". Text: ${JSON.stringify(opts.currentText)}. Path drawn: ${opts.hasPath}. Duration: ${opts.duration}s.`,
          },
        ],
      }),
    })
    if (!response.ok) {
      throw new Error(`Local model request failed (${response.status}). Ensure Ollama/LM Studio is running on ${baseUrl}.`)
    }
    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] }
    const rawText = data.choices?.[0]?.message?.content ?? ''
    const start = rawText.indexOf('{')
    const end = rawText.lastIndexOf('}')
    if (start < 0 || end <= start) {
      throw new Error('Local model did not return JSON.')
    }
    const parsed = JSON.parse(rawText.slice(start, end + 1))
    return {
      output: normalizeAgentResult(parsed),
      note: `Generated via local ${opts.localModel || 'gemma3:4b'}`,
    }
  }

  const response = await fetch('/api/agent/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      brain: opts.brain,
      prompt: opts.prompt,
      currentText: opts.currentText,
      hasPath: opts.hasPath,
      layerCount: opts.layerCount,
      duration: opts.duration,
    }),
  })
  const payload = (await response.json()) as { result?: unknown; error?: string; provider?: string }
  if (!response.ok || !payload.result) {
    throw new Error(payload.error || 'Agent generation request failed.')
  }
  return {
    output: normalizeAgentResult(payload.result),
    note: `Generated via ${payload.provider || opts.brain}`,
  }
}
