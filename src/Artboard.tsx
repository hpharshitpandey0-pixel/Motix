import { useEffect, useMemo, useRef, useState } from 'react'
import opentype from 'opentype.js'
import { fitBezierAnchors, simplifyRDP, type Point2D } from './bezier'
import { buildGlyphItems, buildMotionHelpers, buildSampledPaths, loadFontForLayer } from './glyphEngine'
import { compileRenderFrame, executeRenderFrame } from './sandbox'
import { ASPECT_DIMENSIONS, useStudio } from './store'

type DragTarget =
  | { kind: 'pan'; startClientX: number; startClientY: number; startPanX: number; startPanY: number }
  | { kind: 'anchor'; pathId: string; anchorIdx: number; handle: 'anchor' | 'cpIn' | 'cpOut' }

export default function Artboard() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fontMapRef = useRef<Map<string, opentype.Font>>(new Map())
  const [fontTick, setFontTick] = useState(0)
  const [spaceDown, setSpaceDown] = useState(false)
  const brushPointsRef = useRef<Point2D[]>([])
  const dragRef = useRef<DragTarget | null>(null)

  const {
    aspect,
    layers,
    motionPaths,
    tool,
    camera,
    setCamera,
    progress,
    duration,
    fps,
    code,
    params,
    previewMode,
    setTool,
    setMotionPathAnchors,
    updateMotionPathAnchor,
    pushHistory,
    setRuntimeError,
  } = useStudio()

  const stageDims = ASPECT_DIMENSIONS[aspect]

  // Load OpenType fonts for all visible text layers
  const fontRequestsKey = layers
    .filter((l) => l.kind === 'text' && l.visible)
    .map((l) => (l.kind === 'text' ? `${l.fontFamily}:${l.fontWeight}` : ''))
    .join('|')

  useEffect(() => {
    let alive = true
    const textLayers = layers.filter((l): l is Extract<typeof l, { kind: 'text' }> => l.kind === 'text' && l.visible)
    Promise.all(
      textLayers.map(async (layer) => {
        const key = `${layer.fontFamily}:${layer.fontWeight}`
        if (fontMapRef.current.has(key)) return
        const font = await loadFontForLayer(layer.fontFamily, layer.fontWeight)
        if (font && alive) {
          fontMapRef.current.set(key, font)
        }
      }),
    ).then(() => {
      if (alive) setFontTick((v) => v + 1)
    })
    return () => {
      alive = false
    }
  }, [fontRequestsKey, layers])

  // Spacebar temporary pan mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName || '')) {
        e.preventDefault()
        setSpaceDown(true)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  // Compile sandboxed renderFrame function when code changes
  const compiled = useMemo(() => compileRenderFrame(code), [code])

  useEffect(() => {
    if (compiled.error) setRuntimeError(compiled.error)
    else setRuntimeError(null)
  }, [compiled.error, setRuntimeError])

  // Cache glyph vector geometry when layers, fonts, or aspect change
  const glyphItems = useMemo(
    () => buildGlyphItems(layers, fontMapRef.current, stageDims.width, stageDims.height),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layers, stageDims.width, stageDims.height, fontTick],
  )

  const sampledPaths = useMemo(() => buildSampledPaths(motionPaths), [motionPaths])

  // Keep canvas sized cleanly to container DPI
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.max(1, Math.floor(rect.width * dpr))
      canvas.height = Math.max(1, Math.floor(rect.height * dpr))
      draw()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    draw()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress, duration, fps, compiled, glyphItems, sampledPaths, params, camera, previewMode, motionPaths, aspect])

  function getArtboardTransform(rectWidth: number, rectHeight: number) {
    const baseFit = Math.min((rectWidth * 0.78) / stageDims.width, (rectHeight * 0.72) / stageDims.height)
    const scale = baseFit * camera.zoom
    const originX = rectWidth / 2 + camera.panX - (stageDims.width * scale) / 2
    const originY = rectHeight / 2 + camera.panY - (stageDims.height * scale) / 2
    return { scale, originX, originY }
  }

  function clientToStage(clientX: number, clientY: number): Point2D {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const { scale, originX, originY } = getArtboardTransform(rect.width, rect.height)
    return {
      x: (clientX - rect.left - originX) / scale,
      y: (clientY - rect.top - originY) / scale,
    }
  }

  function draw() {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const ctx = canvas.getContext('2d')
    if (!ctx || rect.width === 0) return
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, rect.width, rect.height)

    // Infinite background workspace
    ctx.fillStyle = '#0e1015'
    ctx.fillRect(0, 0, rect.width, rect.height)

    const { scale, originX, originY } = getArtboardTransform(rect.width, rect.height)

    // Infinite world alignment grid
    if (!previewMode) {
      const gridStep = Math.max(16, 120 * scale)
      const offsetX = ((originX % gridStep) + gridStep) % gridStep
      const offsetY = ((originY % gridStep) + gridStep) % gridStep
      ctx.strokeStyle = 'rgba(255,255,255,0.03)'
      ctx.lineWidth = 1
      for (let x = offsetX; x < rect.width; x += gridStep) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, rect.height)
        ctx.stroke()
      }
      for (let y = offsetY; y < rect.height; y += gridStep) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(rect.width, y)
        ctx.stroke()
      }
    }

    // Transform into Artboard stage coordinate space
    ctx.save()
    ctx.translate(originX, originY)
    ctx.scale(scale, scale)

    // Artboard surface
    ctx.fillStyle = '#111419'
    ctx.fillRect(0, 0, stageDims.width, stageDims.height)

    // Safe-frame guides
    if (!previewMode) {
      ctx.strokeStyle = 'rgba(255,255,255,0.14)'
      ctx.lineWidth = 1.5 / scale
      ctx.strokeRect(0, 0, stageDims.width, stageDims.height)

      // Action-safe (90%) and Title-safe (80%) guides
      ctx.setLineDash([6 / scale, 8 / scale])
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      ctx.strokeRect(stageDims.width * 0.05, stageDims.height * 0.05, stageDims.width * 0.9, stageDims.height * 0.9)
      ctx.strokeStyle = 'rgba(165,240,91,0.12)'
      ctx.strokeRect(stageDims.width * 0.1, stageDims.height * 0.1, stageDims.width * 0.8, stageDims.height * 0.8)
      ctx.setLineDash([])
    }

    // Clip animated artwork to artboard frame
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, stageDims.width, stageDims.height)
    ctx.clip()

    const paramMap = Object.fromEntries(params.map((p) => [p.key, p.value]))
    const helpers = buildMotionHelpers(duration, fps, stageDims.width, stageDims.height)
    if (compiled.fn) {
      const runtimeErr = executeRenderFrame(compiled.fn, ctx, glyphItems, sampledPaths, progress, paramMap, helpers)
      if (useStudio.getState().runtimeError !== runtimeErr) {
        setRuntimeError(runtimeErr)
      }
    }
    ctx.restore()

    // Interactive Bezier Motion Path overlay
    if (!previewMode) {
      for (const path of motionPaths) {
        if (!path.visible || path.anchors.length === 0) continue
        const { anchors, closed } = path
        if (anchors.length > 1) {
          ctx.beginPath()
          ctx.moveTo(anchors[0].x, anchors[0].y)
          const segs = closed ? anchors.length : anchors.length - 1
          for (let s = 0; s < segs; s++) {
            const a = anchors[s]
            const b = anchors[(s + 1) % anchors.length]
            ctx.bezierCurveTo(a.cpOutX, a.cpOutY, b.cpInX, b.cpInY, b.x, b.y)
          }
          ctx.strokeStyle = '#a5f05b'
          ctx.lineWidth = 2.5 / scale
          ctx.stroke()
        }

        // Draw Bezier handles and anchor nodes
        anchors.forEach((a) => {
          ctx.strokeStyle = 'rgba(165, 240, 91, 0.5)'
          ctx.lineWidth = 1 / scale
          ctx.beginPath()
          ctx.moveTo(a.cpInX, a.cpInY)
          ctx.lineTo(a.x, a.y)
          ctx.lineTo(a.cpOutX, a.cpOutY)
          ctx.stroke()

          // Tangent handle circles
          const hSize = 4 / scale
          ctx.fillStyle = '#0f1115'
          ctx.strokeStyle = '#a5f05b'
          ctx.lineWidth = 1.5 / scale
          ;[
            [a.cpInX, a.cpInY],
            [a.cpOutX, a.cpOutY],
          ].forEach(([hx, hy]) => {
            ctx.beginPath()
            ctx.arc(hx, hy, hSize, 0, Math.PI * 2)
            ctx.fill()
            ctx.stroke()
          })

          // Anchor square
          const aSize = 5 / scale
          ctx.fillStyle = '#a5f05b'
          ctx.fillRect(a.x - aSize, a.y - aSize, aSize * 2, aSize * 2)
        })
      }

      // Active freehand Motion Brush stroke preview
      if (brushPointsRef.current.length > 1) {
        const simplified = simplifyRDP(brushPointsRef.current, 6)
        ctx.beginPath()
        ctx.moveTo(simplified[0].x, simplified[0].y)
        for (let i = 1; i < simplified.length; i++) {
          ctx.lineTo(simplified[i].x, simplified[i].y)
        }
        ctx.strokeStyle = '#a5f05b'
        ctx.lineWidth = 3 / scale
        ctx.lineCap = 'round'
        ctx.stroke()
      }
    }

    ctx.restore()
  }

  function findHitHandle(stagePt: Point2D): DragTarget | null {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const { scale } = getArtboardTransform(rect.width, rect.height)
    const hitRadius = 12 / scale

    for (const path of motionPaths) {
      if (!path.visible) continue
      for (let i = 0; i < path.anchors.length; i++) {
        const a = path.anchors[i]
        if (Math.hypot(stagePt.x - a.cpInX, stagePt.y - a.cpInY) <= hitRadius) {
          return { kind: 'anchor', pathId: path.id, anchorIdx: i, handle: 'cpIn' }
        }
        if (Math.hypot(stagePt.x - a.cpOutX, stagePt.y - a.cpOutY) <= hitRadius) {
          return { kind: 'anchor', pathId: path.id, anchorIdx: i, handle: 'cpOut' }
        }
        if (Math.hypot(stagePt.x - a.x, stagePt.y - a.y) <= hitRadius) {
          return { kind: 'anchor', pathId: path.id, anchorIdx: i, handle: 'anchor' }
        }
      }
    }
    return null
  }

  const isPanMode = tool === 'pan' || spaceDown

  return (
    <canvas
      ref={canvasRef}
      className={`artboard-canvas ${isPanMode ? 'cursor-grab' : tool === 'brush' ? 'cursor-crosshair' : 'cursor-default'}`}
      aria-label="Animated typography artboard"
      onWheel={(e) => {
        e.preventDefault()
        if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
          const factor = e.deltaY < 0 ? 1.08 : 0.92
          const nextZoom = Math.max(0.25, Math.min(4, camera.zoom * factor))
          setCamera({ zoom: Number(nextZoom.toFixed(3)) })
        }
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        if (e.button === 1 || isPanMode) {
          dragRef.current = {
            kind: 'pan',
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPanX: camera.panX,
            startPanY: camera.panY,
          }
          return
        }

        const pt = clientToStage(e.clientX, e.clientY)
        if (tool === 'brush') {
          brushPointsRef.current = [pt]
          draw()
          return
        }

        if (tool === 'select' && !previewMode) {
          const hit = findHitHandle(pt)
          if (hit) {
            pushHistory()
            dragRef.current = hit
          }
        }
      }}
      onPointerMove={(e) => {
        const drag = dragRef.current
        if (drag) {
          if (drag.kind === 'pan') {
            setCamera({
              panX: drag.startPanX + (e.clientX - drag.startClientX),
              panY: drag.startPanY + (e.clientY - drag.startClientY),
            })
            return
          }
          if (drag.kind === 'anchor') {
            const pt = clientToStage(e.clientX, e.clientY)
            const path = motionPaths.find((p) => p.id === drag.pathId)
            const anchor = path?.anchors[drag.anchorIdx]
            if (!anchor) return
            if (drag.handle === 'anchor') {
              const dx = pt.x - anchor.x
              const dy = pt.y - anchor.y
              updateMotionPathAnchor(drag.pathId, drag.anchorIdx, {
                x: pt.x,
                y: pt.y,
                cpInX: anchor.cpInX + dx,
                cpInY: anchor.cpInY + dy,
                cpOutX: anchor.cpOutX + dx,
                cpOutY: anchor.cpOutY + dy,
              })
            } else if (drag.handle === 'cpIn') {
              updateMotionPathAnchor(drag.pathId, drag.anchorIdx, { cpInX: pt.x, cpInY: pt.y })
            } else {
              updateMotionPathAnchor(drag.pathId, drag.anchorIdx, { cpOutX: pt.x, cpOutY: pt.y })
            }
            return
          }
        }

        if (tool === 'brush' && e.currentTarget.hasPointerCapture(e.pointerId)) {
          brushPointsRef.current.push(clientToStage(e.clientX, e.clientY))
          draw()
        }
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId)
        }
        if (dragRef.current) {
          dragRef.current = null
          return
        }
        if (tool === 'brush' && brushPointsRef.current.length > 1) {
          const anchors = fitBezierAnchors(brushPointsRef.current)
          brushPointsRef.current = []
          setMotionPathAnchors(anchors)
          setTool('select')
          draw()
        } else {
          brushPointsRef.current = []
        }
      }}
    />
  )
}
