import { create } from 'zustand'
import { PRESET_RECIPES } from './agent'
import type {
  ArtboardAspect,
  BezierAnchor,
  BrainId,
  CameraState,
  MotionAgentOutput,
  MotionPath,
  ParamSchema,
  PresetId,
  StudioLayer,
  SvgShape,
  TextLayer,
  ToolMode,
  VectorLayer,
} from './types'

const STORAGE_KEY = 'motix_studio_v2'

export const ASPECT_DIMENSIONS: Record<ArtboardAspect, { width: number; height: number; label: string }> = {
  '16:9': { width: 1920, height: 1080, label: '1920 × 1080' },
  '1:1': { width: 1080, height: 1080, label: '1080 × 1080' },
  '9:16': { width: 1080, height: 1920, label: '1080 × 1920' },
}

export type ProjectSnapshot = {
  projectName: string
  aspect: ArtboardAspect
  layers: StudioLayer[]
  selectedLayerId: string
  motionPaths: MotionPath[]
  presetId: PresetId
  recipeName: string
  recipeDescription: string
  code: string
  params: ParamSchema[]
}

const DEFAULT_LAYERS: StudioLayer[] = [
  {
    id: 'layer-text-1',
    kind: 'text',
    name: 'Hero Headline',
    visible: true,
    locked: false,
    opacity: 1,
    x: 0,
    y: 0,
    fill: '#f1f2ed',
    text: 'MAKE IT\nMOVE.',
    morphTarget: 'MOTIX\nSTUDIO',
    fontFamily: 'Manrope',
    fontWeight: 800,
    fontSize: 112,
    tracking: -0.02,
  },
]

const DEFAULT_SNAPSHOT: ProjectSnapshot = {
  projectName: 'Untitled motion',
  aspect: '16:9',
  layers: DEFAULT_LAYERS,
  selectedLayerId: 'layer-text-1',
  motionPaths: [],
  presetId: 'spring',
  recipeName: PRESET_RECIPES.spring.name,
  recipeDescription: PRESET_RECIPES.spring.description,
  code: PRESET_RECIPES.spring.code,
  params: structuredClone(PRESET_RECIPES.spring.params),
}

function loadSavedSnapshot(): ProjectSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_SNAPSHOT
    const parsed = JSON.parse(raw) as Partial<ProjectSnapshot>
    if (!Array.isArray(parsed.layers) || parsed.layers.length === 0) return DEFAULT_SNAPSHOT
    return {
      projectName: typeof parsed.projectName === 'string' && parsed.projectName.trim() ? parsed.projectName : 'Untitled motion',
      aspect: parsed.aspect === '1:1' || parsed.aspect === '9:16' ? parsed.aspect : '16:9',
      layers: parsed.layers,
      selectedLayerId: typeof parsed.selectedLayerId === 'string' ? parsed.selectedLayerId : parsed.layers[0].id,
      motionPaths: Array.isArray(parsed.motionPaths) ? parsed.motionPaths : [],
      presetId: parsed.presetId || 'spring',
      recipeName: typeof parsed.recipeName === 'string' ? parsed.recipeName : PRESET_RECIPES.spring.name,
      recipeDescription: typeof parsed.recipeDescription === 'string' ? parsed.recipeDescription : PRESET_RECIPES.spring.description,
      code: typeof parsed.code === 'string' && parsed.code.trim() ? parsed.code : PRESET_RECIPES.spring.code,
      params: Array.isArray(parsed.params) && parsed.params.length ? parsed.params : structuredClone(PRESET_RECIPES.spring.params),
    }
  } catch {
    return DEFAULT_SNAPSHOT
  }
}

let saveTimer: number | undefined
function persistSnapshot(snapshot: ProjectSnapshot) {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
    } catch {
      // Ignore quota errors
    }
  }, 180)
}

function snapshotFromState(s: ProjectSnapshot): ProjectSnapshot {
  return structuredClone({
    projectName: s.projectName,
    aspect: s.aspect,
    layers: s.layers,
    selectedLayerId: s.selectedLayerId,
    motionPaths: s.motionPaths,
    presetId: s.presetId,
    recipeName: s.recipeName,
    recipeDescription: s.recipeDescription,
    code: s.code,
    params: s.params,
  })
}

export type StudioState = ProjectSnapshot & {
  tool: ToolMode
  camera: CameraState
  progress: number
  duration: number
  fps: 30 | 60
  playing: boolean
  loop: boolean
  previewMode: boolean
  showCode: boolean
  showExport: boolean
  brain: BrainId
  localEndpoint: string
  localModel: string
  prompt: string
  generated: boolean
  generating: boolean
  agentNote: string
  runtimeError: string | null
  lastSavedAt: number
  past: ProjectSnapshot[]
  future: ProjectSnapshot[]

  setProjectName: (name: string) => void
  setAspect: (aspect: ArtboardAspect) => void
  setTool: (tool: ToolMode) => void
  setCamera: (partial: Partial<CameraState>) => void
  resetCamera: () => void
  setProgress: (progress: number) => void
  setDuration: (duration: number) => void
  setFps: (fps: 30 | 60) => void
  setPlaying: (playing: boolean) => void
  setLoop: (loop: boolean) => void
  setPreviewMode: (preview: boolean) => void
  setShowCode: (show: boolean) => void
  setShowExport: (show: boolean) => void

  selectLayer: (id: string) => void
  addTextLayer: () => void
  addSvgLayer: (name: string, shapes: SvgShape[], viewBox: { width: number; height: number }) => void
  updateTextLayer: (id: string, patch: Partial<TextLayer>, recordHistory?: boolean) => void
  updateVectorLayer: (id: string, patch: Partial<VectorLayer>, recordHistory?: boolean) => void
  toggleLayerVisible: (id: string) => void
  toggleLayerLock: (id: string) => void
  moveLayer: (id: string, dir: -1 | 1) => void
  removeLayer: (id: string) => void

  setMotionPathAnchors: (anchors: BezierAnchor[]) => void
  updateMotionPathAnchor: (pathId: string, anchorIdx: number, patch: Partial<BezierAnchor>, commit?: boolean) => void
  toggleMotionPathVisible: (pathId: string) => void
  toggleMotionPathClosed: (pathId: string) => void
  clearMotionPaths: () => void

  setPreset: (id: Exclude<PresetId, 'custom'>) => void
  setParam: (key: string, value: number) => void
  setBrain: (brain: BrainId) => void
  setLocalEndpoint: (url: string) => void
  setLocalModel: (model: string) => void
  setPrompt: (prompt: string) => void
  setCode: (code: string) => void
  setGenerating: (generating: boolean) => void
  setAgentNote: (note: string) => void
  setRuntimeError: (err: string | null) => void
  applyGeneratedResult: (output: MotionAgentOutput, note: string) => void

  pushHistory: () => void
  undo: () => void
  redo: () => void
  resetProject: () => void
}

const initial = loadSavedSnapshot()

export const useStudio = create<StudioState>((set, get) => {
  const commit = (updater: (state: StudioState) => Partial<StudioState>, recordHistory = true) => {
    const prev = get()
    const past = recordHistory
      ? [...prev.past.slice(-39), snapshotFromState(prev)]
      : prev.past
    const patch = updater(prev)
    const nextState = {
      ...prev,
      ...patch,
      past,
      future: recordHistory ? [] : prev.future,
      lastSavedAt: Date.now(),
    }
    persistSnapshot(snapshotFromState(nextState))
    set(nextState)
  }

  return {
    ...initial,
    tool: 'select',
    camera: { zoom: 1, panX: 0, panY: 0 },
    progress: 0.42,
    duration: 3,
    fps: 60,
    playing: false,
    loop: true,
    previewMode: false,
    showCode: false,
    showExport: false,
    brain: 'procedural',
    localEndpoint: 'http://localhost:11434',
    localModel: 'gemma3:4b',
    prompt: 'Drop each letter with heavy bounce, squash 20% on impact, and morph smoothly.',
    generated: false,
    generating: false,
    agentNote: 'Ready · pick any AI brain or Instant Math Brain',
    runtimeError: null,
    lastSavedAt: Date.now(),
    past: [],
    future: [],

    setProjectName: (projectName) => commit(() => ({ projectName }), true),
    setAspect: (aspect) => commit(() => ({ aspect }), true),
    setTool: (tool) => set({ tool }),
    setCamera: (partial) => set((s) => ({ camera: { ...s.camera, ...partial } })),
    resetCamera: () => set({ camera: { zoom: 1, panX: 0, panY: 0 } }),
    setProgress: (progress) => set({ progress: Math.max(0, Math.min(1, progress)) }),
    setDuration: (duration) => set({ duration }),
    setFps: (fps) => set({ fps }),
    setPlaying: (playing) => set({ playing }),
    setLoop: (loop) => set({ loop }),
    setPreviewMode: (previewMode) => set({ previewMode }),
    setShowCode: (showCode) => set({ showCode }),
    setShowExport: (showExport) => set({ showExport }),

    selectLayer: (selectedLayerId) => set({ selectedLayerId }),

    addTextLayer: () =>
      commit((s) => {
        const idx = s.layers.filter((l) => l.kind === 'text').length + 1
        const newLayer: TextLayer = {
          id: `layer-text-${Date.now()}`,
          kind: 'text',
          name: `Text ${idx}`,
          visible: true,
          locked: false,
          opacity: 1,
          x: 0,
          y: (idx - 1) * 110,
          fill: '#a5f05b',
          text: 'KINETIC',
          morphTarget: 'VECTOR',
          fontFamily: 'Outfit',
          fontWeight: 700,
          fontSize: 82,
          tracking: 0,
        }
        return {
          layers: [...s.layers, newLayer],
          selectedLayerId: newLayer.id,
        }
      }),

    addSvgLayer: (name, shapes, viewBox) =>
      commit((s) => {
        const newLayer: VectorLayer = {
          id: `layer-svg-${Date.now()}`,
          kind: 'svg',
          name,
          visible: true,
          locked: false,
          opacity: 1,
          x: 0,
          y: 0,
          fill: '#a5f05b',
          scale: 1,
          viewBox,
          shapes,
        }
        return {
          layers: [...s.layers, newLayer],
          selectedLayerId: newLayer.id,
        }
      }),

    updateTextLayer: (id, patch, recordHistory = false) =>
      commit(
        (s) => ({
          layers: s.layers.map((l) => (l.id === id && l.kind === 'text' ? { ...l, ...patch } : l)),
        }),
        recordHistory,
      ),

    updateVectorLayer: (id, patch, recordHistory = false) =>
      commit(
        (s) => ({
          layers: s.layers.map((l) => (l.id === id && l.kind === 'svg' ? { ...l, ...patch } : l)),
        }),
        recordHistory,
      ),

    toggleLayerVisible: (id) =>
      commit((s) => ({
        layers: s.layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)),
      })),

    toggleLayerLock: (id) =>
      commit((s) => ({
        layers: s.layers.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l)),
      })),

    moveLayer: (id, dir) =>
      commit((s) => {
        const idx = s.layers.findIndex((l) => l.id === id)
        const target = idx + dir
        if (idx < 0 || target < 0 || target >= s.layers.length) return {}
        const copy = [...s.layers]
        const [item] = copy.splice(idx, 1)
        copy.splice(target, 0, item)
        return { layers: copy }
      }),

    removeLayer: (id) =>
      commit((s) => {
        if (s.layers.length <= 1) return {}
        const layers = s.layers.filter((l) => l.id !== id)
        return {
          layers,
          selectedLayerId: s.selectedLayerId === id ? layers[0].id : s.selectedLayerId,
        }
      }),

    setMotionPathAnchors: (anchors) =>
      commit((s) => {
        const existing = s.motionPaths[0]
        const nextPath: MotionPath = existing
          ? { ...existing, visible: true, anchors }
          : { id: 'path-1', name: 'Motion path', visible: true, closed: false, anchors }
        return { motionPaths: [nextPath] }
      }),

    updateMotionPathAnchor: (pathId, anchorIdx, patch, commitHistory = false) =>
      commit(
        (s) => ({
          motionPaths: s.motionPaths.map((p) =>
            p.id !== pathId
              ? p
              : {
                  ...p,
                  anchors: p.anchors.map((a, idx) => (idx === anchorIdx ? { ...a, ...patch } : a)),
                },
          ),
        }),
        commitHistory,
      ),

    toggleMotionPathVisible: (pathId) =>
      commit((s) => ({
        motionPaths: s.motionPaths.map((p) => (p.id === pathId ? { ...p, visible: !p.visible } : p)),
      })),

    toggleMotionPathClosed: (pathId) =>
      commit((s) => ({
        motionPaths: s.motionPaths.map((p) => (p.id === pathId ? { ...p, closed: !p.closed } : p)),
      })),

    clearMotionPaths: () => commit(() => ({ motionPaths: [] })),

    setPreset: (id) =>
      commit(() => {
        const recipe = PRESET_RECIPES[id]
        return {
          presetId: id,
          recipeName: recipe.name,
          recipeDescription: recipe.description,
          code: recipe.code,
          params: structuredClone(recipe.params),
          generated: false,
          runtimeError: null,
        }
      }),

    setParam: (key, value) =>
      commit(
        (s) => ({
          params: s.params.map((param) => (param.key === key ? { ...param, value } : param)),
        }),
        false,
      ),

    setBrain: (brain) => set({ brain }),
    setLocalEndpoint: (localEndpoint) => set({ localEndpoint }),
    setLocalModel: (localModel) => set({ localModel }),
    setPrompt: (prompt) => set({ prompt }),

    setCode: (code) =>
      commit((s) => ({
        code,
        presetId: 'custom',
        recipeName: s.recipeName.endsWith('(edited)') ? s.recipeName : `${s.recipeName} (edited)`,
      })),

    setGenerating: (generating) => set({ generating }),
    setAgentNote: (agentNote) => set({ agentNote }),
    setRuntimeError: (runtimeError) => set({ runtimeError }),

    applyGeneratedResult: (output, note) =>
      commit(() => ({
        presetId: 'custom',
        recipeName: output.name,
        recipeDescription: output.description,
        code: output.code,
        params: structuredClone(output.params),
        generated: true,
        playing: true,
        progress: 0,
        agentNote: note,
        runtimeError: null,
      })),

    pushHistory: () =>
      set((s) => ({
        past: [...s.past.slice(-39), snapshotFromState(s)],
        future: [],
      })),

    undo: () =>
      set((s) => {
        if (s.past.length === 0) return s
        const previous = s.past[s.past.length - 1]
        const current = snapshotFromState(s)
        persistSnapshot(previous)
        return {
          ...previous,
          past: s.past.slice(0, -1),
          future: [current, ...s.future.slice(0, 39)],
          lastSavedAt: Date.now(),
        }
      }),

    redo: () =>
      set((s) => {
        if (s.future.length === 0) return s
        const next = s.future[0]
        const current = snapshotFromState(s)
        persistSnapshot(next)
        return {
          ...next,
          past: [...s.past.slice(-39), current],
          future: s.future.slice(1),
          lastSavedAt: Date.now(),
        }
      }),

    resetProject: () =>
      commit(() => ({
        ...structuredClone(DEFAULT_SNAPSHOT),
        playing: false,
        progress: 0.42,
        runtimeError: null,
      })),
  }
})
