import type { BezierAnchor, GlyphCommand, MotionPath, SampledPath, SvgShape } from './types'

export type Point2D = { x: number; y: number }

export function simplifyRDP(points: Point2D[], tolerance: number): Point2D[] {
  if (points.length < 3) return points
  const first = points[0]
  const last = points[points.length - 1]
  let maxDistance = 0
  let index = 0
  const dx = last.x - first.x
  const dy = last.y - first.y
  const len = Math.hypot(dx, dy) || 1

  for (let i = 1; i < points.length - 1; i++) {
    const d = Math.abs(dy * points[i].x - dx * points[i].y + last.x * first.y - last.y * first.x) / len
    if (d > maxDistance) {
      maxDistance = d
      index = i
    }
  }

  if (maxDistance > tolerance) {
    const left = simplifyRDP(points.slice(0, index + 1), tolerance)
    const right = simplifyRDP(points.slice(index), tolerance)
    return [...left.slice(0, -1), ...right]
  }
  return [first, last]
}

export function fitBezierAnchors(rawPoints: Point2D[]): BezierAnchor[] {
  const simplified = simplifyRDP(rawPoints, 8)
  if (simplified.length === 0) return []
  if (simplified.length === 1) {
    const p = simplified[0]
    return [{ x: p.x, y: p.y, cpInX: p.x, cpInY: p.y, cpOutX: p.x, cpOutY: p.y }]
  }

  const tension = 0.25
  return simplified.map((pt, i) => {
    const prev = simplified[Math.max(0, i - 1)]
    const next = simplified[Math.min(simplified.length - 1, i + 1)]
    const tx = (next.x - prev.x) * tension
    const ty = (next.y - prev.y) * tension
    return {
      x: pt.x,
      y: pt.y,
      cpInX: i === 0 ? pt.x : pt.x - tx,
      cpInY: i === 0 ? pt.y : pt.y - ty,
      cpOutX: i === simplified.length - 1 ? pt.x : pt.x + tx,
      cpOutY: i === simplified.length - 1 ? pt.y : pt.y + ty,
    }
  })
}

function cubicAt(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const mt = 1 - t
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3
}

function cubicDerivAt(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const mt = 1 - t
  return 3 * mt * mt * (p1 - p0) + 6 * mt * t * (p2 - p1) + 3 * t * t * (p3 - p2)
}

export function sampleMotionPath(path: MotionPath, samplesPerSegment = 24): SampledPath {
  const { anchors, closed } = path
  if (anchors.length < 2) {
    const p = anchors[0] ?? { x: 0, y: 0 }
    return {
      id: path.id,
      closed,
      length: 0,
      getPointAt: () => ({ x: p.x, y: p.y, angle: 0 }),
    }
  }

  const segCount = closed ? anchors.length : anchors.length - 1
  const samples: { x: number; y: number; angle: number; dist: number }[] = []
  let totalDist = 0
  let prevX = anchors[0].x
  let prevY = anchors[0].y

  for (let s = 0; s < segCount; s++) {
    const a = anchors[s]
    const b = anchors[(s + 1) % anchors.length]
    const steps = samplesPerSegment
    for (let i = s === 0 ? 0 : 1; i <= steps; i++) {
      const u = i / steps
      const x = cubicAt(a.x, a.cpOutX, b.cpInX, b.x, u)
      const y = cubicAt(a.y, a.cpOutY, b.cpInY, b.y, u)
      const dx = cubicDerivAt(a.x, a.cpOutX, b.cpInX, b.x, u)
      const dy = cubicDerivAt(a.y, a.cpOutY, b.cpInY, b.y, u)
      const angle = Math.atan2(dy, dx)
      if (samples.length > 0) {
        totalDist += Math.hypot(x - prevX, y - prevY)
      }
      prevX = x
      prevY = y
      samples.push({ x, y, angle, dist: totalDist })
    }
  }

  return {
    id: path.id,
    closed,
    length: totalDist,
    getPointAt: (u: number) => {
      if (samples.length === 0) return { x: 0, y: 0, angle: 0 }
      const clamped = Math.max(0, Math.min(1, u))
      const target = clamped * totalDist
      let lo = 0
      let hi = samples.length - 1
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (samples[mid].dist < target) lo = mid + 1
        else hi = mid
      }
      const curr = samples[lo]
      const prev = samples[Math.max(0, lo - 1)]
      const span = curr.dist - prev.dist
      const frac = span > 0.0001 ? (target - prev.dist) / span : 0
      return {
        x: prev.x + (curr.x - prev.x) * frac,
        y: prev.y + (curr.y - prev.y) * frac,
        angle: prev.angle + (curr.angle - prev.angle) * frac,
      }
    },
  }
}

export function parseSvgMarkup(svgText: string): {
  shapes: SvgShape[]
  viewBox: { width: number; height: number }
} {
  const parser = new DOMParser()
  const doc = parser.parseFromString(svgText, 'image/svg+xml')
  const parserError = doc.querySelector('parsererror')
  if (parserError) {
    throw new Error('Invalid SVG markup.')
  }
  const svg = doc.querySelector('svg')
  if (!svg) {
    throw new Error('No <svg> root element found.')
  }

  let vbWidth = 240
  let vbHeight = 240
  const vbAttr = svg.getAttribute('viewBox')
  if (vbAttr) {
    const parts = vbAttr.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && Number.isFinite(parts[2]) && parts[2] > 0 && Number.isFinite(parts[3]) && parts[3] > 0) {
      vbWidth = parts[2]
      vbHeight = parts[3]
    }
  } else {
    const w = parseFloat(svg.getAttribute('width') || '')
    const h = parseFloat(svg.getAttribute('height') || '')
    if (Number.isFinite(w) && w > 0) vbWidth = w
    if (Number.isFinite(h) && h > 0) vbHeight = h
  }

  const shapes: SvgShape[] = []
  const elements = svg.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line')
  elements.forEach((el) => {
    const tag = el.tagName.toLowerCase()
    const fill = el.getAttribute('fill') || undefined
    const stroke = el.getAttribute('stroke') || undefined
    const sw = parseFloat(el.getAttribute('stroke-width') || '')
    const strokeWidth = Number.isFinite(sw) ? sw : undefined
    let d = ''

    if (tag === 'path') {
      d = el.getAttribute('d') || ''
    } else if (tag === 'rect') {
      const x = parseFloat(el.getAttribute('x') || '0') || 0
      const y = parseFloat(el.getAttribute('y') || '0') || 0
      const w = parseFloat(el.getAttribute('width') || '0') || 0
      const h = parseFloat(el.getAttribute('height') || '0') || 0
      d = `M${x} ${y} L${x + w} ${y} L${x + w} ${y + h} L${x} ${y + h} Z`
    } else if (tag === 'circle') {
      const cx = parseFloat(el.getAttribute('cx') || '0') || 0
      const cy = parseFloat(el.getAttribute('cy') || '0') || 0
      const r = parseFloat(el.getAttribute('r') || '0') || 0
      const k = r * 0.5522847498
      d = `M${cx} ${cy - r} C${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} C${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} C${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} C${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} Z`
    } else if (tag === 'ellipse') {
      const cx = parseFloat(el.getAttribute('cx') || '0') || 0
      const cy = parseFloat(el.getAttribute('cy') || '0') || 0
      const rx = parseFloat(el.getAttribute('rx') || '0') || 0
      const ry = parseFloat(el.getAttribute('ry') || '0') || 0
      const kx = rx * 0.5522847498
      const ky = ry * 0.5522847498
      d = `M${cx} ${cy - ry} C${cx + kx} ${cy - ry} ${cx + rx} ${cy - ky} ${cx + rx} ${cy} C${cx + rx} ${cy + ky} ${cx + kx} ${cy + ry} ${cx} ${cy + ry} C${cx - kx} ${cy + ry} ${cx - rx} ${cy + ky} ${cx - rx} ${cy} C${cx - rx} ${cy - ky} ${cx - kx} ${cy - ry} ${cx} ${cy - ry} Z`
    } else if (tag === 'polygon' || tag === 'polyline') {
      const pts = (el.getAttribute('points') || '')
        .trim()
        .split(/[\s,]+/)
        .map(Number)
        .filter(Number.isFinite)
      if (pts.length >= 4) {
        const segs = [`M${pts[0]} ${pts[1]}`]
        for (let i = 2; i < pts.length; i += 2) {
          segs.push(`L${pts[i]} ${pts[i + 1]}`)
        }
        if (tag === 'polygon') segs.push('Z')
        d = segs.join(' ')
      }
    } else if (tag === 'line') {
      const x1 = parseFloat(el.getAttribute('x1') || '0') || 0
      const y1 = parseFloat(el.getAttribute('y1') || '0') || 0
      const x2 = parseFloat(el.getAttribute('x2') || '0') || 0
      const y2 = parseFloat(el.getAttribute('y2') || '0') || 0
      d = `M${x1} ${y1} L${x2} ${y2}`
    }

    if (d.trim()) {
      shapes.push({ d: d.trim(), fill, stroke, strokeWidth })
    }
  })

  if (shapes.length === 0) {
    throw new Error('No vector shapes (<path>, <rect>, <circle>, <polygon>) found in SVG.')
  }

  return { shapes, viewBox: { width: vbWidth, height: vbHeight } }
}

export function parsePathDToCommands(d: string, offsetX = 0, offsetY = 0, scale = 1): GlyphCommand[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g)
  if (!tokens) return []
  const commands: GlyphCommand[] = []
  let i = 0
  let cmd = ''
  let prevUpper = ''
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  let lastCpX = 0
  let lastCpY = 0

  const num = () => parseFloat(tokens[i++] || '0') || 0
  const tx = (x: number) => (x + offsetX) * scale
  const ty = (y: number) => (y + offsetY) * scale

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++]
    }
    if (cmd === 'Z' || cmd === 'z') {
      commands.push({ type: 'Z' })
      cx = sx
      cy = sy
      prevUpper = 'Z'
      cmd = ''
      continue
    }
    if (i >= tokens.length) break
    const rel = cmd === cmd.toLowerCase()
    const upper = cmd.toUpperCase()

    if (upper === 'M') {
      const nx = (rel ? cx : 0) + num()
      const ny = (rel ? cy : 0) + num()
      cx = nx
      cy = ny
      sx = nx
      sy = ny
      commands.push({ type: 'M', x: tx(cx), y: ty(cy) })
      prevUpper = 'M'
      cmd = rel ? 'l' : 'L'
    } else if (upper === 'L') {
      const nx = (rel ? cx : 0) + num()
      const ny = (rel ? cy : 0) + num()
      cx = nx
      cy = ny
      commands.push({ type: 'L', x: tx(cx), y: ty(cy) })
      prevUpper = 'L'
    } else if (upper === 'H') {
      const nx = (rel ? cx : 0) + num()
      cx = nx
      commands.push({ type: 'L', x: tx(cx), y: ty(cy) })
      prevUpper = 'H'
    } else if (upper === 'V') {
      const ny = (rel ? cy : 0) + num()
      cy = ny
      commands.push({ type: 'L', x: tx(cx), y: ty(cy) })
      prevUpper = 'V'
    } else if (upper === 'C') {
      const x1 = (rel ? cx : 0) + num()
      const y1 = (rel ? cy : 0) + num()
      const x2 = (rel ? cx : 0) + num()
      const y2 = (rel ? cy : 0) + num()
      const nx = (rel ? cx : 0) + num()
      const ny = (rel ? cy : 0) + num()
      lastCpX = x2
      lastCpY = y2
      cx = nx
      cy = ny
      commands.push({ type: 'C', x1: tx(x1), y1: ty(y1), x2: tx(x2), y2: ty(y2), x: tx(cx), y: ty(cy) })
      prevUpper = 'C'
    } else if (upper === 'S') {
      const x1 = prevUpper === 'C' || prevUpper === 'S' ? 2 * cx - lastCpX : cx
      const y1 = prevUpper === 'C' || prevUpper === 'S' ? 2 * cy - lastCpY : cy
      const x2 = (rel ? cx : 0) + num()
      const y2 = (rel ? cy : 0) + num()
      const nx = (rel ? cx : 0) + num()
      const ny = (rel ? cy : 0) + num()
      lastCpX = x2
      lastCpY = y2
      cx = nx
      cy = ny
      commands.push({ type: 'C', x1: tx(x1), y1: ty(y1), x2: tx(x2), y2: ty(y2), x: tx(cx), y: ty(cy) })
      prevUpper = 'S'
    } else if (upper === 'Q') {
      const x1 = (rel ? cx : 0) + num()
      const y1 = (rel ? cy : 0) + num()
      const nx = (rel ? cx : 0) + num()
      const ny = (rel ? cy : 0) + num()
      lastCpX = x1
      lastCpY = y1
      cx = nx
      cy = ny
      commands.push({ type: 'Q', x1: tx(x1), y1: ty(y1), x: tx(cx), y: ty(cy) })
      prevUpper = 'Q'
    } else if (upper === 'T') {
      const x1 = prevUpper === 'Q' || prevUpper === 'T' ? 2 * cx - lastCpX : cx
      const y1 = prevUpper === 'Q' || prevUpper === 'T' ? 2 * cy - lastCpY : cy
      const nx = (rel ? cx : 0) + num()
      const ny = (rel ? cy : 0) + num()
      lastCpX = x1
      lastCpY = y1
      cx = nx
      cy = ny
      commands.push({ type: 'Q', x1: tx(x1), y1: ty(y1), x: tx(cx), y: ty(cy) })
      prevUpper = 'T'
    } else {
      i++
    }
  }
  return commands
}
