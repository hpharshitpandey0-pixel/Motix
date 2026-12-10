import { useEffect, useRef } from 'react'
import opentype from 'opentype.js'
import { useStudio } from './store'

type GlyphItem = { glyph: opentype.Glyph; char: string; x: number; width: number; line: number }
const FONT_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf'

function spring(progress: number, stiffness: number, damping: number) {
  const t = Math.max(0, progress)
  return 1 - Math.exp(-damping * t) * Math.cos(stiffness * t)
}

export default function Artboard() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fontRef = useRef<opentype.Font | null>(null)
  const { text, progress, duration, presetId, params, drawing, setDrawing } = useStudio()
  const paramsRef = useRef(params)
  const textRef = useRef(text)
  const progressRef = useRef(progress)
  const drawingRef = useRef(false)
  const pointsRef = useRef<{ x: number; y: number }[]>([])
  useEffect(() => { paramsRef.current = params }, [params])
  useEffect(() => { textRef.current = text }, [text])
  useEffect(() => { progressRef.current = progress }, [progress])
  useEffect(() => { drawingRef.current = drawing }, [drawing])

  useEffect(() => {
    let alive = true
    fetch(FONT_URL).then((response) => { if (!response.ok) throw new Error('Font request failed'); return response.arrayBuffer() })
      .then((buffer) => { if (alive) { fontRef.current = opentype.parse(buffer); draw() } })
      .catch(() => { if (alive) draw() })
    const resize = () => { const canvas = canvasRef.current; if (!canvas) return; const rect = canvas.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; canvas.width = rect.width * dpr; canvas.height = rect.height * dpr; draw() }
    window.addEventListener('resize', resize); resize()
    return () => { alive = false; window.removeEventListener('resize', resize) }
  }, [])

  useEffect(() => { draw() }, [progress, text, presetId, params])

  function draw() {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const ctx = canvas.getContext('2d')
    if (!ctx || rect.width === 0) return
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, rect.width, rect.height)
    // Artboard guide and subtle alignment grid.
    ctx.fillStyle = '#111419'; ctx.fillRect(0, 0, rect.width, rect.height)
    ctx.strokeStyle = 'rgba(255,255,255,.025)'; ctx.lineWidth = 1
    for (let x = 0; x < rect.width; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, rect.height); ctx.stroke() }
    for (let y = 0; y < rect.height; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(rect.width, y); ctx.stroke() }
    const frameW = Math.min(rect.width * .78, 790), frameH = Math.min(rect.height * .64, 340)
    const frameX = (rect.width - frameW) / 2, frameY = (rect.height - frameH) / 2
    ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(255,255,255,.13)'; ctx.strokeRect(frameX, frameY, frameW, frameH); ctx.setLineDash([])
    const lines = textRef.current.split('\n')
    const font = fontRef.current
    const fontSize = Math.min(120, frameW / Math.max(4, ...lines.map((line) => line.length)) * 1.1)
    const lineHeight = fontSize * 1.05
    const glyphs: GlyphItem[] = []
    lines.forEach((line, lineIndex) => {
      let x = 0
      for (const char of line) {
        const glyph = font?.charToGlyph(char)
        const width = glyph ? glyph.advanceWidth! * (fontSize / font.unitsPerEm) : fontSize * .58
        glyphs.push({ glyph: glyph ?? ({} as opentype.Glyph), char, x, width, line: lineIndex })
        x += width * .92
      }
    })
    const totalLinesWidth = lines.map((line) => line.length * fontSize * .57)
    const anchorX = rect.width / 2
    const anchorY = rect.height / 2 + fontSize * .34
    const values = Object.fromEntries(paramsRef.current.map((param) => [param.key, param.value]))
    const progress = progressRef.current
    const elapsed = progress * duration
    const follow = presetId === 'path'
    const drawPosition = (g: GlyphItem, index: number, ctx2: CanvasRenderingContext2D) => {
      const lineWidth = totalLinesWidth[g.line] || fontSize
      const x = anchorX - lineWidth / 2 + g.x * .92
      const y = anchorY + (g.line - (lines.length - 1) / 2) * lineHeight
      const stagger = values.stagger ?? .05
      const local = Math.max(0, Math.min(1, (elapsed - index * stagger) / Math.max(.01, duration * .7)))
      let offsetX = 0, offsetY = 0, rotation = 0, scaleX = 1, scaleY = 1
      if (presetId === 'spring') {
        const ease = spring(local * (values.stiffness ?? 8), 3.2, values.damping ?? 7)
        offsetY = (1 - ease) * -120
        const impact = Math.exp(-Math.pow((local - .68) * 13, 2))
        scaleY = 1 - impact * .13; scaleX = 1 + impact * .07
        rotation = (1 - ease) * (index % 2 ? .12 : -.12)
      } else if (presetId === 'liquid') {
        const wave = Math.sin(index * .62 - elapsed * (values.speed ?? 4))
        offsetY = Math.sin(index * (values.frequency ?? 5) * .17 - elapsed * 6) * (values.amplitude ?? 13) * (1 - local * .35)
        offsetX = wave * 4 * (1 - local * .5)
        rotation = wave * .07 * (1 - local * .25)
        scaleY = 1 + Math.cos(index * .4 - elapsed * 5) * .035
      } else {
        const ease = spring(local * 5, 3.1, 7)
        const t = 1 - ease
        const tension = (values.curve ?? 52) / 100
        offsetX = t * (values.distance ?? 115) * (index % 2 ? -1 : 1) * .38
        offsetY = t * (values.distance ?? 115) * (1 - tension * .55)
        rotation = t * (index % 2 ? .35 : -.35)
      }
      ctx2.save(); ctx2.translate(x + offsetX, y + offsetY); ctx2.rotate(rotation); ctx2.scale(scaleX, scaleY)
      const alpha = Math.min(1, .16 + local * 1.5)
      ctx2.globalAlpha = alpha; ctx2.fillStyle = '#f1f2ed'
      if (g.glyph && font) g.glyph.getPath('', 0, 0).draw(ctx2)
      if (g.glyph && font) {
        const path = g.glyph.getPath(0, 0, fontSize)
        path.draw(ctx2)
      } else {
        ctx2.font = `700 ${fontSize}px Manrope, sans-serif`; ctx2.textBaseline = 'alphabetic'; ctx2.fillText(g.char, 0, 0)
      }
      ctx2.restore()
    }
    if (font) {
      const fontSizeScale = fontSize / font.unitsPerEm
      ctx.save(); ctx.translate(0, 0); ctx.scale(1, 1)
      glyphs.forEach((g, index) => {
        // opentype's glyph path is drawn in font units; scale the context around the glyph origin.
        const lineWidth = totalLinesWidth[g.line] || fontSize
        const x = anchorX - lineWidth / 2 + g.x * .92
        const y = anchorY + (g.line - (lines.length - 1) / 2) * lineHeight
        const stagger = values.stagger ?? .05
        const local = Math.max(0, Math.min(1, (elapsed - index * stagger) / Math.max(.01, duration * .7)))
        let dy = 0, dx = 0, rot = 0, sx = 1, sy = 1
        if (presetId === 'spring') { const ease = spring(local * (values.stiffness ?? 8), 3.2, values.damping ?? 7); dy = (1 - ease) * -120; const impact = Math.exp(-Math.pow((local - .68) * 13, 2)); sy = 1 - impact * .13; sx = 1 + impact * .07; rot = (1 - ease) * (index % 2 ? .12 : -.12) }
        else if (presetId === 'liquid') { dy = Math.sin(index * (values.frequency ?? 5) * .17 - elapsed * 6) * (values.amplitude ?? 13) * (1 - local * .35); dx = Math.sin(index * .62 - elapsed * (values.speed ?? 4)) * 4; rot = Math.sin(index * .62 - elapsed * 4) * .07; sy = 1 + Math.cos(index * .4 - elapsed * 5) * .035 }
        else { const ease = spring(local * 5, 3.1, 7); const t = 1 - ease; dx = t * (values.distance ?? 115) * (index % 2 ? -1 : 1) * .38; dy = t * (values.distance ?? 115) * (1 - (values.curve ?? 52) / 100 * .55); rot = t * (index % 2 ? .35 : -.35) }
        ctx.save(); ctx.translate(x + dx, y + dy); ctx.rotate(rot); ctx.scale(sx, sy); ctx.scale(fontSizeScale, fontSizeScale)
        ctx.globalAlpha = Math.min(1, .16 + local * 1.5); ctx.fillStyle = '#f1f2ed'
        const glyph = font.charToGlyph(g.char); glyph.getPath(0, 0, font.unitsPerEm).draw(ctx); ctx.restore()
      })
      ctx.restore()
    } else {
      ctx.font = `800 ${fontSize}px Manrope, sans-serif`; ctx.fillStyle = '#f1f2ed'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      lines.forEach((line, lineIndex) => {
        const lineW = totalLinesWidth[lineIndex] || fontSize
        let x = anchorX - lineW / 2
        for (const [index, char] of Array.from(line).entries()) { const y = anchorY + (lineIndex - (lines.length - 1) / 2) * lineHeight; ctx.fillText(char, x, y); x += fontSize * .57 }
      })
    }
    // Motion sketch overlay: sampled points are simplified before display.
    if (pointsRef.current.length > 1) {
      const simplified = simplify(pointsRef.current, 3)
      ctx.beginPath(); ctx.moveTo(simplified[0].x, simplified[0].y)
      for (let i = 1; i < simplified.length; i++) { const prev = simplified[i - 1], point = simplified[i], midX = (prev.x + point.x) / 2, midY = (prev.y + point.y) / 2; ctx.quadraticCurveTo(prev.x, prev.y, midX, midY) }
      const last = simplified[simplified.length - 1]; ctx.lineTo(last.x, last.y)
      ctx.strokeStyle = '#a5f05b'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.stroke()
      simplified.forEach((point) => { ctx.fillStyle = '#a5f05b'; ctx.beginPath(); ctx.arc(point.x, point.y, 3, 0, Math.PI * 2); ctx.fill() })
    }
    // Keep references for intentionally optional path-rendering helpers out of the hot path.
    void drawPosition; void follow
  }

  function simplify(points: { x: number; y: number }[], tolerance: number) {
    if (points.length < 3) return points
    const first = points[0], last = points[points.length - 1]
    let maxDistance = 0, index = 0
    for (let i = 1; i < points.length - 1; i++) { const distance = Math.abs((last.y - first.y) * points[i].x - (last.x - first.x) * points[i].y + last.x * first.y - last.y * first.x) / (Math.hypot(last.y - first.y, last.x - first.x) || 1); if (distance > maxDistance) { maxDistance = distance; index = i } }
    if (maxDistance > tolerance) { const left = simplify(points.slice(0, index + 1), tolerance), right = simplify(points.slice(index), tolerance); return [...left.slice(0, -1), ...right] }
    return [first, last]
  }

  function pointerPoint(event: React.PointerEvent<HTMLCanvasElement>) { const rect = event.currentTarget.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top } }
  return <canvas ref={canvasRef} className="artboard-canvas" aria-label="Animated typography canvas" onPointerDown={(event) => { if (!drawing) return; event.currentTarget.setPointerCapture(event.pointerId); pointsRef.current = [pointerPoint(event)]; draw() }} onPointerMove={(event) => { if (!drawing || !event.currentTarget.hasPointerCapture(event.pointerId)) return; pointsRef.current.push(pointerPoint(event)); draw() }} onPointerUp={() => { if (drawing) { setDrawing(false); draw() } }} />
}
