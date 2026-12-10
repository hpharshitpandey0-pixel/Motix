export type ToolMode = 'select' | 'brush' | 'pan'

export type ArtboardAspect = '16:9' | '1:1' | '9:16'

export type PresetId = 'spring' | 'liquid' | 'path' | 'morph' | 'custom'

export type BrainId =
  | 'gemini'
  | 'antigravity'
  | 'local-ollama'
  | 'claude'
  | 'codex'
  | 'opencode'
  | 'freebuff'
  | 'procedural'

export type ParamSchema = {
  key: string
  label: string
  min: number
  max: number
  step: number
  value: number
  suffix?: string
}

export type TextLayer = {
  id: string
  kind: 'text'
  name: string
  visible: boolean
  locked: boolean
  opacity: number
  x: number
  y: number
  fill: string
  text: string
  morphTarget: string
  fontFamily: string
  fontWeight: number
  fontSize: number
  tracking: number
}

export type SvgShape = {
  d: string
  fill?: string
  stroke?: string
  strokeWidth?: number
}

export type VectorLayer = {
  id: string
  kind: 'svg'
  name: string
  visible: boolean
  locked: boolean
  opacity: number
  x: number
  y: number
  fill: string
  scale: number
  viewBox: { width: number; height: number }
  shapes: SvgShape[]
}

export type StudioLayer = TextLayer | VectorLayer

export type BezierAnchor = {
  x: number
  y: number
  cpInX: number
  cpInY: number
  cpOutX: number
  cpOutY: number
}

export type MotionPath = {
  id: string
  name: string
  visible: boolean
  closed: boolean
  anchors: BezierAnchor[]
}

export type CameraState = {
  zoom: number
  panX: number
  panY: number
}

export type FontCatalogEntry = {
  family: string
  category: string
  weights: number[]
}

export type MotionAgentOutput = {
  name: string
  description: string
  code: string
  params: ParamSchema[]
}

export type GlyphCommand = {
  type: 'M' | 'L' | 'Q' | 'C' | 'Z'
  x?: number
  y?: number
  x1?: number
  y1?: number
  x2?: number
  y2?: number
}

export type GlyphRenderItem = {
  char: string
  index: number
  total: number
  layerId: string
  x: number
  y: number
  width: number
  height: number
  fontSize: number
  fill: string
  opacity: number
  commands: GlyphCommand[]
  morphCommands: GlyphCommand[] | null
  svgPathD: string
  isVectorShape?: boolean
  stroke?: string
  strokeWidth?: number
}

export type SampledPath = {
  id: string
  closed: boolean
  length: number
  getPointAt: (u: number) => { x: number; y: number; angle: number }
}

export type DrawGlyphOptions = {
  x?: number
  y?: number
  rotation?: number
  scaleX?: number
  scaleY?: number
  alpha?: number
  fill?: string
  warpX?: number
  warpY?: number
  warpFreq?: number
  warpPhase?: number
  melt?: number
  morph?: number
  shatter?: number
}

export type MotionHelpers = {
  duration: number
  fps: number
  width: number
  height: number
  spring: (progress: number, stiffness?: number, damping?: number) => number
  easeOutBack: (t: number) => number
  easeInOutCubic: (t: number) => number
  clamp: (v: number, min: number, max: number) => number
  lerp: (a: number, b: number, u: number) => number
  smoothstep: (edge0: number, edge1: number, x: number) => number
  pathPoint: (path: SampledPath | undefined, u: number) => { x: number; y: number; angle: number }
  drawGlyph: (ctx: CanvasRenderingContext2D, glyph: GlyphRenderItem, opts?: DrawGlyphOptions) => void
}
