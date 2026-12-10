import { create } from 'zustand'

export type PresetId = 'spring' | 'liquid' | 'path'
export type ParamSchema = { key: string; label: string; min: number; max: number; step: number; value: number; suffix?: string }
export type MotionPreset = { id: PresetId; name: string; description: string; params: ParamSchema[] }

const presets: Record<PresetId, MotionPreset> = {
  spring: { id: 'spring', name: 'Spring stagger', description: 'Letters fall into place with a damped, tactile bounce.', params: [
    { key: 'stiffness', label: 'Stiffness', min: 2, max: 18, step: 0.5, value: 8 },
    { key: 'damping', label: 'Damping', min: 2, max: 14, step: 0.5, value: 7 },
    { key: 'stagger', label: 'Stagger', min: 0, max: 0.18, step: 0.01, value: 0.055, suffix: 's' },
  ] },
  liquid: { id: 'liquid', name: 'Liquid warp', description: 'A flowing wave ripples through every glyph.', params: [
    { key: 'amplitude', label: 'Amplitude', min: 0, max: 32, step: 1, value: 13, suffix: 'px' },
    { key: 'frequency', label: 'Frequency', min: 1, max: 12, step: 0.5, value: 5 },
    { key: 'speed', label: 'Wave speed', min: 0, max: 12, step: 0.5, value: 4, suffix: '×' },
  ] },
  path: { id: 'path', name: 'Bezier follow', description: 'Characters trace a smooth, hand-drawn motion arc.', params: [
    { key: 'distance', label: 'Travel distance', min: 20, max: 220, step: 5, value: 115, suffix: 'px' },
    { key: 'curve', label: 'Curve tension', min: 0, max: 100, step: 1, value: 52, suffix: '%' },
    { key: 'stagger', label: 'Stagger', min: 0, max: 0.2, step: 0.01, value: 0.045, suffix: 's' },
  ] },
}

type StudioState = {
  text: string; progress: number; duration: number; fps: 30 | 60; playing: boolean; loop: boolean
  presetId: PresetId; params: ParamSchema[]; prompt: string; generated: boolean; showCode: boolean; drawing: boolean
  setText: (text: string) => void; setProgress: (progress: number) => void; setDuration: (duration: number) => void
  setFps: (fps: 30 | 60) => void; setPlaying: (playing: boolean) => void; setLoop: (loop: boolean) => void
  setPreset: (id: PresetId) => void; setParam: (key: string, value: number) => void; setPrompt: (prompt: string) => void
  generate: () => void; setShowCode: (show: boolean) => void; setDrawing: (drawing: boolean) => void
}

export const useStudio = create<StudioState>((set, get) => ({
  text: 'MAKE IT\nMOVE.', progress: 0.42, duration: 3, fps: 60, playing: false, loop: true,
  presetId: 'spring', params: presets.spring.params, prompt: 'Make each letter drop in with a soft, bouncy spring.', generated: false, showCode: false, drawing: false,
  setText: (text) => set({ text }), setProgress: (progress) => set({ progress }), setDuration: (duration) => set({ duration }),
  setFps: (fps) => set({ fps }), setPlaying: (playing) => set({ playing }), setLoop: (loop) => set({ loop }),
  setPreset: (id) => set({ presetId: id, params: presets[id].params, generated: true }),
  setParam: (key, value) => set({ params: get().params.map((param) => param.key === key ? { ...param, value } : param) }),
  setPrompt: (prompt) => set({ prompt }),
  generate: () => {
    const prompt = get().prompt.toLowerCase()
    const id: PresetId = /liquid|wave|flow|melt/.test(prompt) ? 'liquid' : /path|trace|follow|arc/.test(prompt) ? 'path' : 'spring'
    set({ presetId: id, params: presets[id].params, generated: true, playing: true, progress: 0 })
  },
  setShowCode: (showCode) => set({ showCode }), setDrawing: (drawing) => set({ drawing }),
}))

export const getPreset = (id: PresetId) => presets[id]
