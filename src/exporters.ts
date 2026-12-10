import { Muxer, ArrayBufferTarget } from 'mp4-muxer'
import {
  buildGlyphItems,
  buildMotionHelpers,
  buildSampledPaths,
  commandsToSvgPathD,
  interpolateCommands,
  loadFontForLayer,
  transformCommands,
} from './glyphEngine'
import { compileRenderFrame, executeRenderFrame } from './sandbox'
import type {
  DrawGlyphOptions,
  GlyphCommand,
  GlyphRenderItem,
  MotionPath,
  ParamSchema,
  StudioLayer,
} from './types'
import opentype from 'opentype.js'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeInlineScript(code: string): string {
  return code.replace(/<\/script/gi, '<\\/script')
}

export type ExportSnapshotInput = {
  projectName: string
  width: number
  height: number
  duration: number
  fps: 30 | 60
  layers: StudioLayer[]
  motionPaths: MotionPath[]
  code: string
  params: ParamSchema[]
  transparentBg: boolean
}

async function prepareScene(input: ExportSnapshotInput) {
  const fontMap = new Map<string, opentype.Font>()
  await Promise.all(
    input.layers
      .filter((l): l is Extract<StudioLayer, { kind: 'text' }> => l.kind === 'text' && l.visible)
      .map(async (layer) => {
        const font = await loadFontForLayer(layer.fontFamily, layer.fontWeight)
        if (font) fontMap.set(`${layer.fontFamily}:${layer.fontWeight}`, font)
      }),
  )

  const glyphs = buildGlyphItems(input.layers, fontMap, input.width, input.height)
  const paths = buildSampledPaths(input.motionPaths)
  const { fn, error } = compileRenderFrame(input.code)
  if (!fn || error) {
    throw new Error(error || 'Animation code failed sandbox compilation.')
  }
  const paramMap = Object.fromEntries(input.params.map((p) => [p.key, p.value]))
  return { glyphs, paths, fn, paramMap }
}

type CapturedGlyphFrame = {
  x: number
  y: number
  rotationDeg: number
  scaleX: number
  scaleY: number
  alpha: number
  fill: string
  commands: GlyphCommand[]
}

function captureAllFrames(
  glyphs: GlyphRenderItem[],
  paths: ReturnType<typeof buildSampledPaths>,
  fn: NonNullable<ReturnType<typeof compileRenderFrame>['fn']>,
  paramMap: Record<string, number>,
  duration: number,
  fps: number,
  width: number,
  height: number,
) {
  const totalFrames = Math.max(2, Math.round(duration * fps))
  const perGlyphFrames: CapturedGlyphFrame[][] = glyphs.map(() => [])
  const baseHelpers = buildMotionHelpers(duration, fps, width, height)
  const dummyCanvas = document.createElement('canvas')
  dummyCanvas.width = 16
  dummyCanvas.height = 16
  const dummyCtx = dummyCanvas.getContext('2d')!

  for (let frame = 0; frame <= totalFrames; frame++) {
    const t = frame / totalFrames
    const frameMap = new Map<number, CapturedGlyphFrame>()
    const recordingHelpers = {
      ...baseHelpers,
      drawGlyph: (_ctx: CanvasRenderingContext2D, glyph: GlyphRenderItem, opts: DrawGlyphOptions = {}) => {
        let cmds = glyph.commands
        if (opts.morph && opts.morph > 0 && glyph.morphCommands) {
          cmds = interpolateCommands(cmds, glyph.morphCommands, Math.max(0, Math.min(1, opts.morph)))
        }
        cmds = transformCommands(cmds, opts)
        frameMap.set(glyph.index, {
          x: opts.x ?? glyph.x,
          y: opts.y ?? glyph.y,
          rotationDeg: ((opts.rotation ?? 0) * 180) / Math.PI,
          scaleX: (opts.scaleX ?? 1) * 100,
          scaleY: (opts.scaleY ?? 1) * 100,
          alpha: Math.max(0, Math.min(1, (opts.alpha ?? 1) * glyph.opacity)) * 100,
          fill: opts.fill ?? glyph.fill,
          commands: cmds,
        })
      },
    }

    const err = executeRenderFrame(fn, dummyCtx, glyphs, paths, t, paramMap, recordingHelpers)
    if (err) throw new Error(err)

    glyphs.forEach((g, idx) => {
      const hit = frameMap.get(g.index)
      perGlyphFrames[idx].push(
        hit ?? {
          x: g.x,
          y: g.y,
          rotationDeg: 0,
          scaleX: 100,
          scaleY: 100,
          alpha: 0,
          fill: g.fill,
          commands: g.commands,
        },
      )
    })
  }

  return { totalFrames, perGlyphFrames }
}

function commandsToLottieShapes(commands: GlyphCommand[]) {
  // Split into contours on M and convert segments to Lottie Bezier vertices (v, i, o, c)
  const contours: { v: [number, number][]; i: [number, number][]; o: [number, number][]; c: boolean }[] = []
  let current: { v: [number, number][]; i: [number, number][]; o: [number, number][]; c: boolean } | null = null

  const pushVertex = (x: number, y: number, ix = 0, iy = 0) => {
    if (!current) {
      current = { v: [], i: [], o: [], c: false }
      contours.push(current)
    }
    current.v.push([Number(x.toFixed(2)), Number(y.toFixed(2))])
    current.i.push([Number(ix.toFixed(2)), Number(iy.toFixed(2))])
    current.o.push([0, 0])
  }

  for (const cmd of commands) {
    if (cmd.type === 'M') {
      current = { v: [], i: [], o: [], c: false }
      contours.push(current)
      pushVertex(cmd.x ?? 0, cmd.y ?? 0)
    } else if (cmd.type === 'L') {
      pushVertex(cmd.x ?? 0, cmd.y ?? 0)
    } else if (cmd.type === 'Q' && current && current.v.length > 0) {
      const prev = current.v[current.v.length - 1]
      const qx = cmd.x1 ?? 0
      const qy = cmd.y1 ?? 0
      const nx = cmd.x ?? 0
      const ny = cmd.y ?? 0
      const c1x = prev[0] + ((qx - prev[0]) * 2) / 3
      const c1y = prev[1] + ((qy - prev[1]) * 2) / 3
      const c2x = nx + ((qx - nx) * 2) / 3
      const c2y = ny + ((qy - ny) * 2) / 3
      current.o[current.o.length - 1] = [Number((c1x - prev[0]).toFixed(2)), Number((c1y - prev[1]).toFixed(2))]
      pushVertex(nx, ny, c2x - nx, c2y - ny)
    } else if (cmd.type === 'C' && current && current.v.length > 0) {
      const prev = current.v[current.v.length - 1]
      const nx = cmd.x ?? 0
      const ny = cmd.y ?? 0
      current.o[current.o.length - 1] = [
        Number(((cmd.x1 ?? prev[0]) - prev[0]).toFixed(2)),
        Number(((cmd.y1 ?? prev[1]) - prev[1]).toFixed(2)),
      ]
      pushVertex(nx, ny, (cmd.x2 ?? nx) - nx, (cmd.y2 ?? ny) - ny)
    } else if (cmd.type === 'Z' && current) {
      current.c = true
    }
  }

  return contours.filter((c) => c.v.length > 1)
}

function hexToRgb01(hex: string): [number, number, number, number] {
  const clean = hex.replace('#', '')
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255
    const g = parseInt(clean[1] + clean[1], 16) / 255
    const b = parseInt(clean[2] + clean[2], 16) / 255
    return [r, g, b, 1]
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255
    const g = parseInt(clean.slice(2, 4), 16) / 255
    const b = parseInt(clean.slice(4, 6), 16) / 255
    return [Number(r.toFixed(3)), Number(g.toFixed(3)), Number(b.toFixed(3)), 1]
  }
  return [0.95, 0.95, 0.93, 1]
}

export async function exportLottieJson(input: ExportSnapshotInput): Promise<string> {
  const { glyphs, paths, fn, paramMap } = await prepareScene(input)
  const { totalFrames, perGlyphFrames } = captureAllFrames(
    glyphs,
    paths,
    fn,
    paramMap,
    input.duration,
    input.fps,
    input.width,
    input.height,
  )

  // Sample keyframes every 2 frames for compact Bodymovin JSON
  const stride = input.fps === 60 ? 2 : 1
  const layers = glyphs.map((glyph, gIdx) => {
    const frames = perGlyphFrames[gIdx]
    const posK: unknown[] = []
    const scaleK: unknown[] = []
    const rotK: unknown[] = []
    const opK: unknown[] = []
    const baseContours = commandsToLottieShapes(glyph.commands)

    for (let f = 0; f <= totalFrames; f += stride) {
      const st = frames[f]
      const next = frames[Math.min(totalFrames, f + stride)]
      posK.push({
        t: f,
        s: [Number(st.x.toFixed(2)), Number(st.y.toFixed(2)), 0],
        e: [Number(next.x.toFixed(2)), Number(next.y.toFixed(2)), 0],
        i: { x: 0.4, y: 1 },
        o: { x: 0.6, y: 0 },
      })
      scaleK.push({
        t: f,
        s: [Number(st.scaleX.toFixed(2)), Number(st.scaleY.toFixed(2)), 100],
        e: [Number(next.scaleX.toFixed(2)), Number(next.scaleY.toFixed(2)), 100],
      })
      rotK.push({
        t: f,
        s: [Number(st.rotationDeg.toFixed(2))],
        e: [Number(next.rotationDeg.toFixed(2))],
      })
      opK.push({
        t: f,
        s: [Number(st.alpha.toFixed(1))],
        e: [Number(next.alpha.toFixed(1))],
      })
    }

    const shapesGroup = baseContours.map((contour, cIdx) => {
      // Check if contour vertex count stays constant for shape morphing keyframes
      const canAnimateShape = frames.every((fr) => commandsToLottieShapes(fr.commands)[cIdx]?.v.length === contour.v.length)
      const shProp = canAnimateShape
        ? {
            a: 1,
            k: Array.from({ length: Math.floor(totalFrames / stride) + 1 }, (_, kIdx) => {
              const f = kIdx * stride
              const cNow = commandsToLottieShapes(frames[f].commands)[cIdx] ?? contour
              return { t: f, s: [cNow] }
            }),
          }
        : { a: 0, k: contour }

      return {
        ty: 'sh',
        ix: cIdx + 1,
        ks: shProp,
        nm: `Contour ${cIdx + 1}`,
      }
    })

    return {
      ddd: 0,
      ind: gIdx + 1,
      ty: 4,
      nm: `Glyph_${glyph.char}_${gIdx}`,
      sr: 1,
      ks: {
        o: { a: 1, k: opK },
        r: { a: 1, k: rotK },
        p: { a: 1, k: posK },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 1, k: scaleK },
      },
      shapes: [
        {
          ty: 'gr',
          nm: 'GlyphGroup',
          it: [
            ...shapesGroup,
            {
              ty: 'fl',
              c: { a: 0, k: hexToRgb01(glyph.fill) },
              o: { a: 0, k: 100 },
              r: 1,
              nm: 'Fill',
            },
            {
              ty: 'tr',
              p: { a: 0, k: [0, 0] },
              a: { a: 0, k: [0, 0] },
              s: { a: 0, k: [100, 100] },
              r: { a: 0, k: 0 },
              o: { a: 0, k: 100 },
            },
          ],
        },
      ],
      ip: 0,
      op: totalFrames,
      st: 0,
    }
  })

  const bodymovin = {
    v: '5.7.4',
    fr: input.fps,
    ip: 0,
    op: totalFrames,
    w: input.width,
    h: input.height,
    nm: input.projectName,
    ddd: 0,
    assets: [],
    layers,
  }

  return JSON.stringify(bodymovin, null, 2)
}

export async function exportAnimatedSvg(input: ExportSnapshotInput): Promise<string> {
  const { glyphs, paths, fn, paramMap } = await prepareScene(input)
  const { totalFrames, perGlyphFrames } = captureAllFrames(
    glyphs,
    paths,
    fn,
    paramMap,
    input.duration,
    Math.min(30, input.fps),
    input.width,
    input.height,
  )

  const sampleStep = Math.max(1, Math.floor(totalFrames / 24))
  const keyTimes: number[] = []
  for (let f = 0; f <= totalFrames; f += sampleStep) keyTimes.push(f)
  if (keyTimes[keyTimes.length - 1] !== totalFrames) keyTimes.push(totalFrames)

  const cssRules: string[] = []
  const svgGroups = glyphs.map((g, idx) => {
    const frames = perGlyphFrames[idx]
    const keyframes = keyTimes
      .map((f) => {
        const pct = ((f / totalFrames) * 100).toFixed(1)
        const st = frames[f]
        return `  ${pct}% { transform: translate(${st.x.toFixed(1)}px, ${st.y.toFixed(1)}px) rotate(${st.rotationDeg.toFixed(2)}deg) scale(${(st.scaleX / 100).toFixed(3)}, ${(st.scaleY / 100).toFixed(3)}); opacity: ${(st.alpha / 100).toFixed(3)}; }`
      })
      .join('\n')
    cssRules.push(`@keyframes motix_g_${idx} {\n${keyframes}\n}`)
    cssRules.push(`.motix-g-${idx} { animation: motix_g_${idx} ${input.duration}s linear infinite; }`)

    const d = commandsToSvgPathD(g.commands)
    return `  <g class="motix-g-${idx}"><path d="${escapeXml(d)}" fill="${escapeXml(g.fill)}" /></g>`
  })

  const bgRect = input.transparentBg
    ? ''
    : `  <rect width="${input.width}" height="${input.height}" fill="#111419" />\n`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${input.width} ${input.height}" width="100%" height="100%">
  <style>
${cssRules.join('\n')}
  </style>
${bgRect}${svgGroups.join('\n')}
</svg>`
}

export async function exportCodeBundle(
  input: ExportSnapshotInput,
  target: 'react' | 'vanilla',
): Promise<string> {
  const { glyphs } = await prepareScene(input)
  const serializedGlyphs = JSON.stringify(
    glyphs.map((g) => ({
      char: g.char,
      index: g.index,
      total: g.total,
      x: Number(g.x.toFixed(2)),
      y: Number(g.y.toFixed(2)),
      width: Number(g.width.toFixed(2)),
      height: Number(g.height.toFixed(2)),
      fontSize: g.fontSize,
      fill: g.fill,
      opacity: g.opacity,
      d: g.svgPathD,
    })),
    null,
    2,
  )
  const serializedParams = JSON.stringify(
    Object.fromEntries(input.params.map((p) => [p.key, p.value])),
    null,
    2,
  )

  const runtimeHelpersCode = `const helpers = {
  duration: ${input.duration},
  fps: ${input.fps},
  width: ${input.width},
  height: ${input.height},
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  lerp: (a, b, u) => a + (b - a) * u,
  smoothstep: (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1))); return t * t * (3 - 2 * t); },
  spring: (p, stiffness = 3.2, damping = 7) => 1 - Math.exp(-damping * Math.max(0, p) * 0.14) * Math.cos(stiffness * Math.max(0, p) * 0.48),
  pathPoint: () => ({ x: ${input.width / 2}, y: ${input.height / 2}, angle: 0 }),
  drawGlyph: (ctx, glyph, opts = {}) => {
    ctx.save();
    ctx.translate(opts.x ?? glyph.x, opts.y ?? glyph.y);
    if (opts.rotation) ctx.rotate(opts.rotation);
    ctx.scale(opts.scaleX ?? 1, opts.scaleY ?? 1);
    ctx.globalAlpha = Math.max(0, Math.min(1, (opts.alpha ?? 1) * glyph.opacity));
    ctx.fillStyle = opts.fill ?? glyph.fill;
    if (glyph.d) ctx.fill(new Path2D(glyph.d));
    ctx.restore();
  },
};`

  if (target === 'react') {
    return `import { useEffect, useRef } from 'react';

const GLYPHS = ${serializedGlyphs};
const PARAMS = ${serializedParams};
const PATHS = [];

${runtimeHelpersCode}

${input.code}

export function MotixAnimation() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let raf = 0;
    const start = performance.now();

    const loop = (now) => {
      const t = (((now - start) / 1000) % helpers.duration) / helpers.duration;
      ctx.clearRect(0, 0, ${input.width}, ${input.height});
      ${input.transparentBg ? '' : `ctx.fillStyle = '#111419'; ctx.fillRect(0, 0, ${input.width}, ${input.height});`}
      renderFrame(ctx, GLYPHS, PATHS, t, PARAMS, helpers);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} width={${input.width}} height={${input.height}} style={{ width: '100%', height: 'auto' }} />;
}`
  }

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeXml(input.projectName)} — Motix Export</title></head>
<body style="margin:0;background:${input.transparentBg ? 'transparent' : '#111419'};display:grid;place-items:center;min-height:100vh;">
<canvas id="motix" width="${input.width}" height="${input.height}" style="max-width:100%;height:auto;"></canvas>
<script>
const GLYPHS = ${escapeInlineScript(serializedGlyphs)};
const PARAMS = ${escapeInlineScript(serializedParams)};
const PATHS = [];
${runtimeHelpersCode}
${escapeInlineScript(input.code)}
const canvas = document.getElementById('motix');
const ctx = canvas.getContext('2d');
const start = performance.now();
function tick(now) {
  const t = (((now - start) / 1000) % helpers.duration) / helpers.duration;
  ctx.clearRect(0, 0, ${input.width}, ${input.height});
  ${input.transparentBg ? '' : `ctx.fillStyle = '#111419'; ctx.fillRect(0, 0, ${input.width}, ${input.height});`}
  renderFrame(ctx, GLYPHS, PATHS, t, PARAMS, helpers);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
</script>
</body>
</html>`
}

export async function exportWebMVideo(
  input: ExportSnapshotInput,
  onProgress?: (pct: number) => void,
): Promise<Blob> {
  const { glyphs, paths, fn, paramMap } = await prepareScene(input)
  const canvas = document.createElement('canvas')
  canvas.width = input.width
  canvas.height = input.height
  const ctx = canvas.getContext('2d')!
  const helpers = buildMotionHelpers(input.duration, input.fps, input.width, input.height)

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder is unavailable in this browser.')
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : ''
  if (!mimeType) {
    throw new Error('WebM recording is not supported in this browser.')
  }

  const stream = canvas.captureStream(input.fps)
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 })
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data)
  }

  const totalFrames = Math.max(2, Math.round(input.duration * input.fps))
  const frameDelayMs = 1000 / input.fps

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }))
    recorder.onerror = () => reject(new Error('WebM recording failed during capture.'))
  })

  recorder.start()
  for (let frame = 0; frame <= totalFrames; frame++) {
    const t = frame / totalFrames
    ctx.clearRect(0, 0, input.width, input.height)
    if (!input.transparentBg) {
      ctx.fillStyle = '#111419'
      ctx.fillRect(0, 0, input.width, input.height)
    }
    const err = executeRenderFrame(fn, ctx, glyphs, paths, t, paramMap, helpers)
    if (err) {
      recorder.stop()
      throw new Error(err)
    }
    onProgress?.(Math.round((frame / totalFrames) * 100))
    await new Promise((r) => setTimeout(r, frameDelayMs))
  }
  recorder.stop()
  return done
}

export async function exportMp4Video(
  input: ExportSnapshotInput,
  onProgress?: (pct: number) => void,
): Promise<Blob> {
  const { glyphs, paths, fn, paramMap } = await prepareScene(input)
  const canvas = document.createElement('canvas')
  // H.264 requires even dimensions
  const width = input.width % 2 === 0 ? input.width : input.width - 1
  const height = input.height % 2 === 0 ? input.height : input.height - 1
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const helpers = buildMotionHelpers(input.duration, input.fps, width, height)
  const totalFrames = Math.max(2, Math.round(input.duration * input.fps))

  if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
    const config: VideoEncoderConfig = {
      codec: 'avc1.42001f',
      width,
      height,
      bitrate: 6_000_000,
      framerate: input.fps,
    }
    const support = await VideoEncoder.isConfigSupported(config)
    if (support.supported) {
      const target = new ArrayBufferTarget()
      const muxer = new Muxer({
        target,
        video: { codec: 'avc', width, height },
        fastStart: 'in-memory',
      })

      let encoderError: Error | null = null
      const encoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (e) => {
          encoderError = e instanceof Error ? e : new Error(String(e))
        },
      })
      encoder.configure(config)

      const frameDurationUs = Math.round(1_000_000 / input.fps)
      for (let frame = 0; frame <= totalFrames; frame++) {
        if (encoderError) throw encoderError
        const t = frame / totalFrames
        ctx.fillStyle = '#111419'
        ctx.fillRect(0, 0, width, height)
        const err = executeRenderFrame(fn, ctx, glyphs, paths, t, paramMap, helpers)
        if (err) {
          encoder.close()
          throw new Error(err)
        }
        const vf = new VideoFrame(canvas, { timestamp: frame * frameDurationUs, duration: frameDurationUs })
        encoder.encode(vf, { keyFrame: frame % input.fps === 0 })
        vf.close()
        onProgress?.(Math.round((frame / totalFrames) * 100))
      }

      await encoder.flush()
      if (encoderError) throw encoderError
      encoder.close()
      muxer.finalize()
      return new Blob([target.buffer], { type: 'video/mp4' })
    }
  }

  if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4')) {
    const stream = canvas.captureStream(input.fps)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/mp4', videoBitsPerSecond: 6_000_000 })
    const chunks: BlobPart[] = []
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data)
    }
    const done = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/mp4' }))
      recorder.onerror = () => reject(new Error('MP4 recording failed during capture.'))
    })
    recorder.start()
    const frameDelayMs = 1000 / input.fps
    for (let frame = 0; frame <= totalFrames; frame++) {
      const t = frame / totalFrames
      ctx.fillStyle = '#111419'
      ctx.fillRect(0, 0, width, height)
      const err = executeRenderFrame(fn, ctx, glyphs, paths, t, paramMap, helpers)
      if (err) {
        recorder.stop()
        throw new Error(err)
      }
      onProgress?.(Math.round((frame / totalFrames) * 100))
      await new Promise((r) => setTimeout(r, frameDelayMs))
    }
    recorder.stop()
    return done
  }

  throw new Error('MP4 hardware encoding (WebCodecs H.264) is unavailable in this browser. Try WebM export or Chrome/Edge.')
}
