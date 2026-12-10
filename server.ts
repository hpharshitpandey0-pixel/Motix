import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { GoogleGenAI, Type } from '@google/genai'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = 3000
const IS_PROD = process.env.NODE_ENV === 'production'

const FONT_CATALOG = [
  { family: 'Manrope', category: 'Sans', weights: [400, 600, 700, 800] },
  { family: 'Plus Jakarta Sans', category: 'Sans', weights: [400, 600, 700, 800] },
  { family: 'Outfit', category: 'Display', weights: [400, 600, 700, 800] },
  { family: 'Bricolage Grotesque', category: 'Display', weights: [400, 600, 700, 800] },
  { family: 'Syne', category: 'Display', weights: [500, 700, 800] },
  { family: 'Unbounded', category: 'Display', weights: [400, 600, 700, 900] },
  { family: 'Oswald', category: 'Condensed', weights: [400, 600, 700] },
  { family: 'Barlow Condensed', category: 'Condensed', weights: [500, 700, 800] },
  { family: 'Antonio', category: 'Condensed', weights: [400, 600, 700] },
  { family: 'Anton', category: 'Display', weights: [400] },
  { family: 'Archivo Black', category: 'Display', weights: [400] },
  { family: 'Playfair Display', category: 'Serif', weights: [500, 700, 800] },
  { family: 'Fraunces', category: 'Serif', weights: [400, 600, 700, 800] },
  { family: 'Cormorant Garamond', category: 'Serif', weights: [500, 700] },
  { family: 'DM Mono', category: 'Mono', weights: [400, 500] },
  { family: 'JetBrains Mono', category: 'Mono', weights: [400, 600, 700] },
]

const fontCache = new Map<string, Buffer>()

const SYSTEM_INSTRUCTION = `You are Motix Motion Agent, an expert creative technologist writing deterministic 60fps canvas animation math in JavaScript.
Given a designer's natural-language motion description, output ONLY valid JSON matching the requested schema:
{
  "name": "Short title (2-4 words)",
  "description": "One concise sentence describing the motion math",
  "code": "function renderFrame(ctx, glyphs, paths, t, params, helpers) { ... }",
  "params": [
    { "key": "camelCaseKey", "label": "UI Label", "min": 0, "max": 100, "step": 1, "value": 40, "suffix": "px" }
  ]
}

Strict rules for "code":
1. Function signature MUST be: function renderFrame(ctx, glyphs, paths, t, params, helpers)
2. "t" is normalized progress from 0 to 1. Use helpers.duration for seconds (elapsed = t * helpers.duration).
3. "glyphs" is an array of glyph objects: { char, index, total, x, y, width, height, fontSize, fill, path, commands, morphPath, morphCommands }.
4. "paths" is an array of user-drawn Bezier paths. Use helpers.pathPoint(paths[0], u) returning { x, y, angle } for u in [0..1].
5. Use helpers for deterministic physics & vertex effects:
   - helpers.spring(progress, stiffness, damping) -> eased value ~ 0..1 with bounce
   - helpers.clamp(v, min, max), helpers.lerp(a, b, u), helpers.smoothstep(a, b, x)
   - helpers.drawGlyph(ctx, glyph, options) where options = { x, y, rotation, scaleX, scaleY, alpha, fill, warpY, warpX, melt, morph }
     - "warpY" / "warpX" / "melt" deform individual glyph Bezier vertices smoothly in real time!
     - "morph" (0..1) morphs each glyph's vector outline toward its morph target!
   - You may also draw custom vector trails/particles on ctx using ctx.save()/ctx.restore().
6. NEVER reference window, document, fetch, eval, Function, globalThis, process, or external libraries.
7. Include 3 to 5 useful numeric parameters in "params" and read them via params.<key> ?? defaultValue.`

function extractJsonObject(raw: string) {
  const trimmed = raw.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1))
    }
    throw new Error('Model response was not valid JSON.')
  }
}

const ALLOWED_SERVER_BRAINS = new Set(['gemini', 'antigravity', 'claude', 'codex', 'freebuff', 'opencode'])

async function startServer() {
  const app = express()
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    next()
  })
  app.use(express.json({ limit: '1mb' }))
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError) {
      return res.status(400).json({ error: 'Invalid JSON request body.' })
    }
    return next(err)
  })

  app.get('/api/fonts/catalog', (_req, res) => {
    res.json({ fonts: FONT_CATALOG })
  })

  app.get('/api/fonts/ttf', async (req, res) => {
    const rawFamily = typeof req.query.family === 'string' ? req.query.family.trim() : 'Manrope'
    const rawWeight = typeof req.query.weight === 'string' ? req.query.weight.trim() : '700'
    if (!/^[A-Za-z0-9 \-]{1,60}$/.test(rawFamily)) {
      return res.status(400).json({ error: 'Invalid font family name.' })
    }
    const weightNum = Number(rawWeight)
    const weight = Number.isFinite(weightNum) && weightNum >= 100 && weightNum <= 900 ? Math.round(weightNum / 100) * 100 : 700
    const cacheKey = `${rawFamily}:${weight}`
    const cached = fontCache.get(cacheKey)
    if (cached) {
      res.setHeader('Content-Type', 'font/ttf')
      res.setHeader('Cache-Control', 'public, max-age=86400')
      return res.send(cached)
    }

    try {
      const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(rawFamily)}:wght@${weight}`
      // Legacy user-agent causes Google Fonts CSS endpoint to emit TTF URLs compatible with opentype.js
      const cssResp = await fetch(cssUrl, {
        signal: AbortSignal.timeout(8000),
        headers: {
          'User-Agent': 'Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1; Trident/4.0)',
        },
      })
      if (!cssResp.ok) {
        return res.status(404).json({ error: `Font "${rawFamily}" could not be resolved.` })
      }
      const cssText = await cssResp.text()
      const match = cssText.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.ttf)\)/i)
        || cssText.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/i)
      if (!match?.[1]) {
        return res.status(404).json({ error: `No TTF asset found for "${rawFamily}".` })
      }
      const fontUrl = match[1]
      const parsed = new URL(fontUrl)
      if (parsed.protocol !== 'https:' || parsed.hostname !== 'fonts.gstatic.com') {
        return res.status(400).json({ error: 'Disallowed font host.' })
      }
      const binResp = await fetch(parsed.toString(), { signal: AbortSignal.timeout(8000) })
      if (!binResp.ok) {
        return res.status(502).json({ error: 'Failed to download font binary.' })
      }
      const buf = Buffer.from(await binResp.arrayBuffer())
      if (fontCache.size >= 40) {
        const oldest = fontCache.keys().next().value
        if (oldest) fontCache.delete(oldest)
      }
      fontCache.set(cacheKey, buf)
      res.setHeader('Content-Type', 'font/ttf')
      res.setHeader('Cache-Control', 'public, max-age=86400')
      return res.send(buf)
    } catch (err) {
      return res.status(502).json({ error: err instanceof Error ? err.message : 'Font proxy error.' })
    }
  })

  app.get('/api/agent/brains', (_req, res) => {
    res.json({
      configured: {
        gemini: Boolean(process.env.GEMINI_API_KEY),
        claude: Boolean(process.env.ANTHROPIC_API_KEY),
        codex: Boolean(process.env.OPENAI_API_KEY),
        freebuff: Boolean(process.env.OPENROUTER_API_KEY),
      },
    })
  })

  app.post('/api/agent/generate', async (req, res) => {
    const { prompt, brain, currentText, hasPath, layerCount, duration } = req.body ?? {}
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1200) {
      return res.status(400).json({ error: 'Prompt must be a non-empty string under 1200 characters.' })
    }
    if (typeof brain !== 'string' || !ALLOWED_SERVER_BRAINS.has(brain)) {
      return res.status(400).json({ error: `Unsupported server brain "${String(brain)}".` })
    }
    const userContext = `Prompt: ${prompt.trim()}
Context:
- Current text: ${JSON.stringify(String(currentText || 'MOTIX'))}
- User drew Bezier motion path: ${Boolean(hasPath)}
- Active layers: ${Number(layerCount) || 1}
- Composition duration: ${Number(duration) || 3}s`

    try {
      if (brain === 'gemini' || brain === 'antigravity') {
        const apiKey = process.env.GEMINI_API_KEY
        if (!apiKey) {
          return res.status(400).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets. You can also switch to Local Gemma or Instant Procedural Brain.' })
        }
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        })
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: userContext,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                description: { type: Type.STRING },
                code: { type: Type.STRING },
                params: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      key: { type: Type.STRING },
                      label: { type: Type.STRING },
                      min: { type: Type.NUMBER },
                      max: { type: Type.NUMBER },
                      step: { type: Type.NUMBER },
                      value: { type: Type.NUMBER },
                      suffix: { type: Type.STRING },
                    },
                    required: ['key', 'label', 'min', 'max', 'step', 'value'],
                  },
                },
              },
              required: ['name', 'description', 'code', 'params'],
            },
          },
        })
        const parsed = extractJsonObject(response.text ?? '') as { code?: unknown }
        if (typeof parsed?.code !== 'string' || parsed.code.length > 16000) {
          return res.status(502).json({ error: 'Model returned invalid or oversized animation code.' })
        }
        return res.json({ result: parsed, provider: brain })
      }

      if (brain === 'claude') {
        const apiKey = process.env.ANTHROPIC_API_KEY
        if (!apiKey) {
          return res.status(400).json({ error: 'ANTHROPIC_API_KEY is not set in server environment secrets. Switch to Gemini, Local Gemma, or Instant Procedural Brain.' })
        }
        const resp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          signal: AbortSignal.timeout(15000),
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: 'claude-3-5-sonnet-latest',
            max_tokens: 1800,
            system: SYSTEM_INSTRUCTION,
            messages: [{ role: 'user', content: userContext }],
          }),
        })
        if (!resp.ok) {
          const text = await resp.text()
          return res.status(resp.status).json({ error: `Claude API error: ${text.slice(0, 200)}` })
        }
        const data = await resp.json() as { content?: { text?: string }[] }
        const parsed = extractJsonObject(data.content?.[0]?.text ?? '') as { code?: unknown }
        if (typeof parsed?.code !== 'string' || parsed.code.length > 16000) {
          return res.status(502).json({ error: 'Model returned invalid or oversized animation code.' })
        }
        return res.json({ result: parsed, provider: 'claude' })
      }

      if (brain === 'codex') {
        const apiKey = process.env.OPENAI_API_KEY
        if (!apiKey) {
          return res.status(400).json({ error: 'OPENAI_API_KEY is not set in server environment secrets. Switch to Gemini, Local Gemma, or Instant Procedural Brain.' })
        }
        const resp = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          signal: AbortSignal.timeout(15000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: SYSTEM_INSTRUCTION },
              { role: 'user', content: userContext },
            ],
          }),
        })
        if (!resp.ok) {
          const text = await resp.text()
          return res.status(resp.status).json({ error: `Codex/OpenAI API error: ${text.slice(0, 200)}` })
        }
        const data = await resp.json() as { choices?: { message?: { content?: string } }[] }
        const parsed = extractJsonObject(data.choices?.[0]?.message?.content ?? '') as { code?: unknown }
        if (typeof parsed?.code !== 'string' || parsed.code.length > 16000) {
          return res.status(502).json({ error: 'Model returned invalid or oversized animation code.' })
        }
        return res.json({ result: parsed, provider: 'codex' })
      }

      if (brain === 'freebuff' || brain === 'opencode') {
        const apiKey = process.env.OPENROUTER_API_KEY
        if (!apiKey) {
          return res.status(400).json({ error: 'OPENROUTER_API_KEY is not set in server environment secrets for cloud Freebuff/OpenCode. Use Local Ollama/OpenCode or Instant Procedural Brain.' })
        }
        const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          signal: AbortSignal.timeout(15000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: 'google/gemma-3-27b-it:free',
            messages: [
              { role: 'system', content: SYSTEM_INSTRUCTION },
              { role: 'user', content: userContext },
            ],
          }),
        })
        if (!resp.ok) {
          const text = await resp.text()
          return res.status(resp.status).json({ error: `OpenRouter API error: ${text.slice(0, 200)}` })
        }
        const data = await resp.json() as { choices?: { message?: { content?: string } }[] }
        const parsed = extractJsonObject(data.choices?.[0]?.message?.content ?? '') as { code?: unknown }
        if (typeof parsed?.code !== 'string' || parsed.code.length > 16000) {
          return res.status(502).json({ error: 'Model returned invalid or oversized animation code.' })
        }
        return res.json({ result: parsed, provider: brain })
      }

      return res.status(400).json({ error: `Unsupported server brain "${String(brain)}".` })
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Agent generation failed.' })
    }
  })

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else {
    const distDir = path.resolve(__dirname, 'dist')
    app.use(express.static(distDir))
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) return next()
      const indexHtml = path.join(distDir, 'index.html')
      if (fs.existsSync(indexHtml)) {
        return res.sendFile(indexHtml)
      }
      return res.status(404).send('Build output not found. Run npm run build first.')
    })
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Motix studio server listening on http://0.0.0.0:${PORT}`)
  })
}

startServer()
