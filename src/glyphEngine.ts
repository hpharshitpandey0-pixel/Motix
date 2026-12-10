import opentype from 'opentype.js'
import { parsePathDToCommands, sampleMotionPath } from './bezier'
import type {
  DrawGlyphOptions,
  GlyphCommand,
  GlyphRenderItem,
  MotionHelpers,
  MotionPath,
  SampledPath,
  StudioLayer,
} from './types'

const fontMemoryCache = new Map<string, opentype.Font>()
const fontPendingCache = new Map<string, Promise<opentype.Font | null>>()

const FALLBACK_TTF_URL =
  'https://raw.githubusercontent.com/google/fonts/main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf'

export async function loadFontForLayer(family: string, weight: number): Promise<opentype.Font | null> {
  const key = `${family}:${weight}`
  const hit = fontMemoryCache.get(key)
  if (hit) return hit

  const pending = fontPendingCache.get(key)
  if (pending) return pending

  const promise = (async () => {
    try {
      const resp = await fetch(`/api/fonts/ttf?family=${encodeURIComponent(family)}&weight=${weight}`)
      if (resp.ok) {
        const buffer = await resp.arrayBuffer()
        const font = opentype.parse(buffer)
        fontMemoryCache.set(key, font)
        return font
      }
    } catch {
      // Fallback below
    }

    try {
      const fallback = fontMemoryCache.get('__fallback__')
      if (fallback) return fallback
      const resp = await fetch(FALLBACK_TTF_URL)
      if (!resp.ok) return null
      const buffer = await resp.arrayBuffer()
      const font = opentype.parse(buffer)
      fontMemoryCache.set('__fallback__', font)
      fontMemoryCache.set(key, font)
      return font
    } catch {
      return null
    }
  })()

  fontPendingCache.set(key, promise)
  return promise
}

function toGlyphCommands(path: opentype.Path): GlyphCommand[] {
  return path.commands.map((c) => {
    if (c.type === 'M' || c.type === 'L') return { type: c.type, x: c.x, y: c.y }
    if (c.type === 'Q') return { type: 'Q', x1: c.x1, y1: c.y1, x: c.x, y: c.y }
    if (c.type === 'C') return { type: 'C', x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2, x: c.x, y: c.y }
    return { type: 'Z' }
  })
}

export function commandsToSvgPathD(commands: GlyphCommand[]): string {
  return commands
    .map((c) => {
      if (c.type === 'M') return `M${(c.x ?? 0).toFixed(2)} ${(c.y ?? 0).toFixed(2)}`
      if (c.type === 'L') return `L${(c.x ?? 0).toFixed(2)} ${(c.y ?? 0).toFixed(2)}`
      if (c.type === 'Q') return `Q${(c.x1 ?? 0).toFixed(2)} ${(c.y1 ?? 0).toFixed(2)} ${(c.x ?? 0).toFixed(2)} ${(c.y ?? 0).toFixed(2)}`
      if (c.type === 'C') {
        return `C${(c.x1 ?? 0).toFixed(2)} ${(c.y1 ?? 0).toFixed(2)} ${(c.x2 ?? 0).toFixed(2)} ${(c.y2 ?? 0).toFixed(2)} ${(c.x ?? 0).toFixed(2)} ${(c.y ?? 0).toFixed(2)}`
      }
      return 'Z'
    })
    .join(' ')
}

function normalizeToCubic(cmds: GlyphCommand[]): GlyphCommand[] {
  const out: GlyphCommand[] = []
  let cx = 0
  let cy = 0
  for (const c of cmds) {
    if (c.type === 'M') {
      cx = c.x ?? 0
      cy = c.y ?? 0
      out.push({ type: 'M', x: cx, y: cy })
    } else if (c.type === 'L') {
      const nx = c.x ?? 0
      const ny = c.y ?? 0
      out.push({
        type: 'C',
        x1: cx + (nx - cx) / 3,
        y1: cy + (ny - cy) / 3,
        x2: cx + ((nx - cx) * 2) / 3,
        y2: cy + ((ny - cy) * 2) / 3,
        x: nx,
        y: ny,
      })
      cx = nx
      cy = ny
    } else if (c.type === 'Q') {
      const qx = c.x1 ?? 0
      const qy = c.y1 ?? 0
      const nx = c.x ?? 0
      const ny = c.y ?? 0
      out.push({
        type: 'C',
        x1: cx + ((qx - cx) * 2) / 3,
        y1: cy + ((qy - cy) * 2) / 3,
        x2: nx + ((qx - nx) * 2) / 3,
        y2: ny + ((qy - ny) * 2) / 3,
        x: nx,
        y: ny,
      })
      cx = nx
      cy = ny
    } else if (c.type === 'C') {
      cx = c.x ?? 0
      cy = c.y ?? 0
      out.push({ ...c })
    } else if (c.type === 'Z') {
      out.push({ type: 'Z' })
    }
  }
  return out
}

export function interpolateCommands(a: GlyphCommand[], b: GlyphCommand[], u: number): GlyphCommand[] {
  if (u <= 0.001 || b.length === 0) return a
  if (u >= 0.999) return b
  const ca = normalizeToCubic(a)
  const cb = normalizeToCubic(b)
  const maxLen = Math.max(ca.length, cb.length)
  if (maxLen === 0) return ca

  const pad = (list: GlyphCommand[], target: number) => {
    if (list.length >= target) return list
    const res = [...list]
    const lastPt = [...list].reverse().find((c) => typeof c.x === 'number' && typeof c.y === 'number')
    const lx = lastPt?.x ?? 0
    const ly = lastPt?.y ?? 0
    while (res.length < target) {
      res.push({ type: 'C', x1: lx, y1: ly, x2: lx, y2: ly, x: lx, y: ly })
    }
    return res
  }

  const pa = pad(ca, maxLen)
  const pb = pad(cb, maxLen)
  const lerp = (v0: number, v1: number) => v0 + (v1 - v0) * u

  return pa.map((item, idx) => {
    const target = pb[idx]
    if (item.type === 'Z' && target.type === 'Z') return { type: 'Z' }
    if (item.type === 'M' || target.type === 'M') {
      return {
        type: 'M',
        x: lerp(item.x ?? 0, target.x ?? 0),
        y: lerp(item.y ?? 0, target.y ?? 0),
      }
    }
    return {
      type: 'C',
      x1: lerp(item.x1 ?? item.x ?? 0, target.x1 ?? target.x ?? 0),
      y1: lerp(item.y1 ?? item.y ?? 0, target.y1 ?? target.y ?? 0),
      x2: lerp(item.x2 ?? item.x ?? 0, target.x2 ?? target.x ?? 0),
      y2: lerp(item.y2 ?? item.y ?? 0, target.y2 ?? target.y ?? 0),
      x: lerp(item.x ?? 0, target.x ?? 0),
      y: lerp(item.y ?? 0, target.y ?? 0),
    }
  })
}

export function transformCommands(commands: GlyphCommand[], opts: DrawGlyphOptions): GlyphCommand[] {
  const warpX = opts.warpX ?? 0
  const warpY = opts.warpY ?? 0
  const warpFreq = opts.warpFreq ?? 0.04
  const warpPhase = opts.warpPhase ?? 0
  const melt = opts.melt ?? 0
  const shatter = opts.shatter ?? 0

  if (!warpX && !warpY && !melt && !shatter) return commands

  let contourIdx = 0
  const deformPt = (px: number, py: number, cIdx: number): [number, number] => {
    let x = px
    let y = py
    if (warpX) x += Math.sin(py * warpFreq + warpPhase) * warpX
    if (warpY) y += Math.cos(px * warpFreq + warpPhase) * warpY
    if (melt > 0) {
      const drip = Math.max(0, (py + 60) / 120)
      y += drip * drip * melt * 38
      x += Math.sin(py * 0.08 + warpPhase) * drip * melt * 12
    }
    if (shatter > 0) {
      const ang = cIdx * 2.1 + Math.atan2(py, px)
      x += Math.cos(ang) * shatter
      y += Math.sin(ang) * shatter
    }
    return [x, y]
  }

  return commands.map((c) => {
    if (c.type === 'M') {
      contourIdx += 1
      const [x, y] = deformPt(c.x ?? 0, c.y ?? 0, contourIdx)
      return { type: 'M', x, y }
    }
    if (c.type === 'L') {
      const [x, y] = deformPt(c.x ?? 0, c.y ?? 0, contourIdx)
      return { type: 'L', x, y }
    }
    if (c.type === 'Q') {
      const [x1, y1] = deformPt(c.x1 ?? 0, c.y1 ?? 0, contourIdx)
      const [x, y] = deformPt(c.x ?? 0, c.y ?? 0, contourIdx)
      return { type: 'Q', x1, y1, x, y }
    }
    if (c.type === 'C') {
      const [x1, y1] = deformPt(c.x1 ?? 0, c.y1 ?? 0, contourIdx)
      const [x2, y2] = deformPt(c.x2 ?? 0, c.y2 ?? 0, contourIdx)
      const [x, y] = deformPt(c.x ?? 0, c.y ?? 0, contourIdx)
      return { type: 'C', x1, y1, x2, y2, x, y }
    }
    return c
  })
}

export function traceCommands(ctx: CanvasRenderingContext2D, commands: GlyphCommand[]) {
  ctx.beginPath()
  for (const c of commands) {
    if (c.type === 'M') ctx.moveTo(c.x ?? 0, c.y ?? 0)
    else if (c.type === 'L') ctx.lineTo(c.x ?? 0, c.y ?? 0)
    else if (c.type === 'Q') ctx.quadraticCurveTo(c.x1 ?? 0, c.y1 ?? 0, c.x ?? 0, c.y ?? 0)
    else if (c.type === 'C') ctx.bezierCurveTo(c.x1 ?? 0, c.y1 ?? 0, c.x2 ?? 0, c.y2 ?? 0, c.x ?? 0, c.y ?? 0)
    else if (c.type === 'Z') ctx.closePath()
  }
}

export function buildGlyphItems(
  layers: StudioLayer[],
  fontMap: Map<string, opentype.Font>,
  stageWidth: number,
  stageHeight: number,
): GlyphRenderItem[] {
  const items: GlyphRenderItem[] = []
  const cx = stageWidth / 2
  const cy = stageHeight / 2

  for (const layer of layers) {
    if (!layer.visible) continue
    if (layer.kind === 'text') {
      const font = fontMap.get(`${layer.fontFamily}:${layer.fontWeight}`) ?? fontMap.get('__fallback__')
      const lines = layer.text.split('\n')
      const morphLines = (layer.morphTarget || layer.text).split('\n')
      const lineHeight = layer.fontSize * 1.08

      lines.forEach((line, lineIdx) => {
        const targetLine = morphLines[lineIdx % morphLines.length] || line
        const chars = Array.from(line)
        const widths = chars.map((ch) => {
          if (font) {
            const g = font.charToGlyph(ch)
            return ((g.advanceWidth ?? font.unitsPerEm * 0.55) * (layer.fontSize / font.unitsPerEm)) + layer.fontSize * layer.tracking
          }
          return layer.fontSize * 0.58 + layer.fontSize * layer.tracking
        })
        const totalW = widths.reduce((a, b) => a + b, 0)
        let cursorX = cx + layer.x - totalW / 2
        const baselineY = cy + layer.y + (lineIdx - (lines.length - 1) / 2) * lineHeight + layer.fontSize * 0.34

        chars.forEach((char, charIdx) => {
          const w = widths[charIdx]
          const gx = cursorX + w / 2
          const gy = baselineY
          let commands: GlyphCommand[] = []
          let morphCommands: GlyphCommand[] | null = null

          if (font) {
            const glyph = font.charToGlyph(char)
            const path = glyph.getPath(-w / 2, 0, layer.fontSize)
            commands = toGlyphCommands(path)

            const targetChar = targetLine[charIdx % Math.max(1, targetLine.length)] || ' '
            const targetGlyph = font.charToGlyph(targetChar)
            const targetW = ((targetGlyph.advanceWidth ?? font.unitsPerEm * 0.55) * (layer.fontSize / font.unitsPerEm))
            morphCommands = toGlyphCommands(targetGlyph.getPath(-targetW / 2, 0, layer.fontSize))
          }

          items.push({
            char,
            index: items.length,
            total: 0, // populated after loop
            layerId: layer.id,
            x: gx,
            y: gy,
            width: w,
            height: layer.fontSize,
            fontSize: layer.fontSize,
            fill: layer.fill,
            opacity: layer.opacity,
            commands,
            morphCommands,
            svgPathD: commandsToSvgPathD(commands),
          })
          cursorX += w
        })
      })
    } else {
      const scale = layer.scale * (Math.min(stageWidth, stageHeight) * 0.22 / Math.max(1, Math.max(layer.viewBox.width, layer.viewBox.height)))
      const ox = -layer.viewBox.width / 2
      const oy = -layer.viewBox.height / 2
      layer.shapes.forEach((shape, sIdx) => {
        const commands = parsePathDToCommands(shape.d, ox, oy, scale)
        items.push({
          char: `svg-${sIdx}`,
          index: items.length,
          total: 0,
          layerId: layer.id,
          x: cx + layer.x,
          y: cy + layer.y,
          width: layer.viewBox.width * scale,
          height: layer.viewBox.height * scale,
          fontSize: layer.viewBox.height * scale,
          fill: shape.fill && shape.fill !== 'none' ? shape.fill : layer.fill,
          stroke: shape.stroke,
          strokeWidth: shape.strokeWidth,
          opacity: layer.opacity,
          commands,
          morphCommands: null,
          svgPathD: commandsToSvgPathD(commands),
          isVectorShape: true,
        })
      })
    }
  }

  for (const item of items) item.total = items.length
  return items
}

export function buildSampledPaths(motionPaths: MotionPath[]): SampledPath[] {
  return motionPaths.filter((p) => p.visible && p.anchors.length >= 2).map((p) => sampleMotionPath(p))
}

export function buildMotionHelpers(duration: number, fps: number, width: number, height: number): MotionHelpers {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
  const lerp = (a: number, b: number, u: number) => a + (b - a) * u
  const smoothstep = (edge0: number, edge1: number, x: number) => {
    const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1)
    return t * t * (3 - 2 * t)
  }
  const spring = (progress: number, stiffness = 3.2, damping = 7) => {
    const t = Math.max(0, progress)
    return 1 - Math.exp(-damping * t * 0.14) * Math.cos(stiffness * t * 0.48)
  }
  const easeOutBack = (t: number) => {
    const c1 = 1.70158
    const c3 = c1 + 1
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
  }
  const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
  const pathPoint = (path: SampledPath | undefined, u: number) => (path ? path.getPointAt(u) : { x: width / 2, y: height / 2, angle: 0 })

  const drawGlyph = (ctx: CanvasRenderingContext2D, glyph: GlyphRenderItem, opts: DrawGlyphOptions = {}) => {
    ctx.save()
    ctx.translate(opts.x ?? glyph.x, opts.y ?? glyph.y)
    if (opts.rotation) ctx.rotate(opts.rotation)
    if ((opts.scaleX ?? 1) !== 1 || (opts.scaleY ?? 1) !== 1) {
      ctx.scale(opts.scaleX ?? 1, opts.scaleY ?? 1)
    }
    ctx.globalAlpha = clamp((opts.alpha ?? 1) * glyph.opacity, 0, 1)
    ctx.fillStyle = opts.fill ?? glyph.fill

    if (glyph.commands.length > 0) {
      let cmds = glyph.commands
      if (opts.morph && opts.morph > 0 && glyph.morphCommands) {
        cmds = interpolateCommands(cmds, glyph.morphCommands, clamp(opts.morph, 0, 1))
      }
      cmds = transformCommands(cmds, opts)
      traceCommands(ctx, cmds)
      if (!glyph.isVectorShape || glyph.fill !== 'none') {
        ctx.fill()
      }
      if (glyph.stroke && glyph.stroke !== 'none') {
        ctx.strokeStyle = glyph.stroke
        ctx.lineWidth = glyph.strokeWidth ?? 2
        ctx.stroke()
      }
    } else if (!glyph.isVectorShape) {
      ctx.font = `800 ${glyph.fontSize}px Manrope, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(glyph.char, 0, 0)
    }
    ctx.restore()
  }

  return {
    duration,
    fps,
    width,
    height,
    spring,
    easeOutBack,
    easeInOutCubic,
    clamp,
    lerp,
    smoothstep,
    pathPoint,
    drawGlyph,
  }
}
