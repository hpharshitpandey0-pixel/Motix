import { useEffect, useState } from 'react'
import { Activity, AudioWaveform, ChevronDown, ChevronRight, CircleHelp, Code2, Download, Eye, EyeOff, Film, Layers2, MousePointer2, Pause, Play, Plus, Redo2, RotateCcw, Settings2, Sparkles, Square, WandSparkles, Waves, Zap } from 'lucide-react'
import Artboard from './Artboard'
import { getPreset, useStudio, type PresetId } from './store'

const recipes: { id: PresetId; label: string; detail: string; icon: typeof Zap }[] = [
  { id: 'spring', label: 'Elastic pop', detail: 'Damped spring', icon: Zap },
  { id: 'liquid', label: 'Liquid melt', detail: 'Sine-wave warp', icon: Waves },
  { id: 'path', label: 'Kinetic stagger', detail: 'Bezier follow', icon: AudioWaveform },
]

function Header() {
  const { playing, setPlaying } = useStudio()
  return <header className="topbar">
    <div className="brand"><div className="brand-mark"><AudioWaveform size={18} strokeWidth={2.2} /></div><span>kinetix</span><span className="beta">STUDIO</span></div>
    <div className="project-name"><span className="project-dot" />Untitled motion <ChevronDown size={13} /></div>
    <div className="top-actions"><span className="save-status"><span /> All changes saved</span><button className="icon-button" title="Undo"><RotateCcw size={15} /></button><button className="icon-button" title="Redo"><Redo2 size={15} /></button><span className="top-divider" /><button className="button button-quiet"><Eye size={14} /> Preview</button><button className="button button-accent" onClick={() => setPlaying(false)}><Download size={14} /> Export <ChevronDown size={13} /></button></div>
  </header>
}

function LeftPanel() {
  const { text, setText, presetId, setPreset, drawing, setDrawing } = useStudio()
  return <aside className="left-panel panel">
    <div className="panel-heading"><div><span className="eyebrow">PROJECT</span><h2>Composition</h2></div><button className="icon-button small" title="Panel settings"><Settings2 size={15} /></button></div>
    <div className="tool-row"><button className="tool active"><MousePointer2 size={15} /> Select</button><button className={`tool ${drawing ? 'active-draw' : ''}`} onClick={() => setDrawing(!drawing)}><Activity size={15} /> Motion brush</button></div>
    <div className="section-label"><span>LAYERS</span><button className="icon-button tiny" title="Add layer"><Plus size={14} /></button></div>
    <div className="layer selected"><div className="layer-glyph">T</div><div className="layer-copy"><strong>Typography</strong><span>Text · {text.replace('\n', ' ')}</span></div><button className="icon-button tiny" title="Toggle visibility"><Eye size={14} /></button></div>
    <div className="layer"><div className="layer-glyph path-glyph"><Activity size={14} /></div><div className="layer-copy"><strong>Motion path</strong><span>{drawing ? 'Draw on canvas…' : 'Bezier · 1 path'}</span></div><button className="icon-button tiny" title="Toggle path visibility"><EyeOff size={14} /></button></div>
    <div className="section-label glyph-label"><span>GLYPH OUTLINES</span><button className="text-action">Edit text</button></div>
    <div className="text-field-wrap"><textarea className="text-field" value={text} onChange={(event) => setText(event.target.value)} aria-label="Typography text" rows={2} /><span className="field-hint">LIVE TEXT · SPACE GROTESK</span></div>
    <div className="section-label recipes-label"><span>MOTION RECIPES</span><button className="icon-button tiny" title="More recipes"><Plus size={14} /></button></div>
    <div className="recipe-list">{recipes.map(({ id, label, detail, icon: Icon }) => <button key={id} onClick={() => setPreset(id)} className={`recipe ${presetId === id ? 'selected-recipe' : ''}`}><span className="recipe-icon"><Icon size={15} /></span><span className="recipe-copy"><strong>{label}</strong><small>{detail}</small></span><ChevronRight size={14} className="recipe-arrow" /></button>)}</div>
    <div className="left-footer"><div className="avatar">K</div><div><strong>Creative space</strong><span>Free plan</span></div><button className="icon-button tiny"><CircleHelp size={15} /></button></div>
  </aside>
}

function Slider({ item }: { item: ReturnType<typeof useStudio.getState>['params'][number] }) {
  const setParam = useStudio((state) => state.setParam)
  const percent = ((item.value - item.min) / (item.max - item.min)) * 100
  return <label className="slider-control"><span className="slider-label">{item.label}<span className="slider-value">{Number(item.value.toFixed(2))}{item.suffix ?? ''}</span></span><input type="range" min={item.min} max={item.max} step={item.step} value={item.value} style={{ '--range-progress': `${percent}%` } as React.CSSProperties} onChange={(event) => setParam(item.key, Number(event.target.value))} /></label>
}

function RightPanel() {
  const { presetId, params, prompt, setPrompt, generate, generated, showCode, setShowCode } = useStudio()
  const preset = getPreset(presetId)
  const [notice, setNotice] = useState('')
  const onGenerate = () => { generate(); setNotice('Motion recipe generated · adjust the controls below.') }
  const copyCode = async () => { await navigator.clipboard?.writeText(code); setNotice('Animation function copied to clipboard.') }
  return <aside className="right-panel panel">
    <div className="panel-heading ai-heading"><div><span className="eyebrow"><span className="online-dot" /> MOTION AGENT</span><h2>Make it move</h2></div><span className="agent-badge"><Sparkles size={12} /> MOCK AI</span></div>
    <p className="panel-description">Describe a feeling. Get editable motion math.</p>
    <div className="prompt-wrap"><textarea aria-label="Describe your animation" value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Describe the motion you imagine…" rows={4} /><div className="prompt-footer"><span><WandSparkles size={13} /> Try “liquid wave”</span><span>{prompt.length}/240</span></div></div>
    <button className="generate-button" onClick={onGenerate}><Sparkles size={15} /> Generate motion <span>↗</span></button>
    <div className="agent-note">{notice || 'Local demo · no API key needed'}</div>
    <div className="inspector-heading"><div><span className="eyebrow">LIVE INSPECTOR</span><h3>Physics controls</h3></div><span className="param-count">{params.length} PARAMS</span></div>
    <div className="active-preset"><span className="preset-status"><i /> ACTIVE RECIPE</span><strong>{preset.name}</strong><p>{preset.description}</p></div>
    {generated && <div className="generated-tag"><Sparkles size={12} /> Generated from your prompt</div>}
    <div className="sliders">{params.map((item) => <Slider key={item.key} item={item} />)}</div>
    <button className="code-toggle" onClick={() => setShowCode(!showCode)}>{showCode ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<Code2 size={14} /> Generated math <span>TS</span></button>
    {showCode && <div className="code-drawer"><button onClick={copyCode} title="Copy code"><Code2 size={13} /> Copy</button><pre>{codeFor(presetId)}</pre></div>}
    <div className="right-bottom"><div className="tip-icon"><Sparkles size={14} /></div><p><strong>Make it yours.</strong><br />Every control updates the animation instantly. No keyframes required.</p></div>
  </aside>
}

const codeFor = (id: PresetId) => id === 'spring'
  ? `function renderFrame(ctx, glyphs, paths, t, params) {\n  const { stiffness, damping, stagger } = params;\n  glyphs.forEach((glyph, i) => {\n    const p = Math.max(0, t - i * stagger);\n    const y = -120 * Math.exp(-damping * p)\n      * Math.cos(stiffness * p);\n    ctx.translate(glyph.x, glyph.y + y);\n    glyph.path.draw(ctx);\n  });\n}`
  : id === 'liquid'
    ? `function renderFrame(ctx, glyphs, paths, t, params) {\n  const { amplitude, frequency, speed } = params;\n  glyphs.forEach((glyph, i) => {\n    const wave = Math.sin(i * frequency\n      - t * speed);\n    ctx.translate(glyph.x,\n      glyph.y + wave * amplitude);\n    glyph.path.draw(ctx);\n  });\n}`
    : `function renderFrame(ctx, glyphs, paths, t, params) {\n  const { distance, curve, stagger } = params;\n  glyphs.forEach((glyph, i) => {\n    const p = Math.max(0, t - i * stagger);\n    const point = paths[0].getPointAt(p);\n    ctx.translate(point.x * distance,\n      point.y * distance * curve);\n    glyph.path.draw(ctx);\n  });\n}`

function Playback() {
  const { progress, setProgress, playing, setPlaying, duration, setDuration, fps, setFps, loop, setLoop } = useStudio()
  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = performance.now()
    let accumulator = 0
    const interval = 1000 / fps
    const tick = (now: number) => {
      if (now - last > 250) last = now
      accumulator += now - last; last = now
      if (accumulator >= interval) {
        accumulator %= interval
        const next = useStudio.getState().progress + interval / 1000 / duration
        if (next >= 1) { if (loop) setProgress(next % 1); else { setProgress(1); setPlaying(false); return } }
        else setProgress(next)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, duration, fps, loop, setPlaying, setProgress])
  const time = progress * duration
  const frameNumber = Math.round(progress * duration * fps)
  return <div className="playback">
    <div className="timeline-top"><div className="timeline-title"><Film size={14} /><span>Timeline</span><span className="timeline-sep">/</span><span className="timeline-muted">{duration.toFixed(1)} sec</span></div><div className="timeline-controls"><button className={`transport-button ${loop ? 'enabled' : ''}`} onClick={() => setLoop(!loop)} title="Toggle loop"><RotateCcw size={14} /></button><button className="main-play" onClick={() => { if (progress >= 1) setProgress(0); setPlaying(!playing) }} title={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button><button className="transport-button" onClick={() => { setProgress(0); setPlaying(false) }} title="Stop"><Square size={12} fill="currentColor" /></button><span className="control-divider" /><label className="duration-control">DURATION <select value={duration} onChange={(event) => setDuration(Number(event.target.value))}><option value={2}>2s</option><option value={3}>3s</option><option value={4}>4s</option><option value={5}>5s</option></select></label><div className="fps-toggle"><button className={fps === 30 ? 'selected' : ''} onClick={() => setFps(30)}>30</button><button className={fps === 60 ? 'selected' : ''} onClick={() => setFps(60)}>60</button></div></div></div>
    <div className="scrub-row"><span className="time-readout">{time.toFixed(2)}<i>s</i></span><div className="scrub-area"><div className="ruler"><span>00:00</span><span>00:{String(Math.round(duration * 15)).padStart(2, '0')}</span><span>00:{String(Math.round(duration * 30)).padStart(2, '0')}</span><span>00:{String(Math.round(duration * 60)).padStart(2, '0')}</span></div><input className="scrubber" type="range" min={0} max={1} step={1 / (duration * fps)} value={progress} onChange={(event) => setProgress(Number(event.target.value))} aria-label="Animation progress" /><div className="playhead" style={{ left: `${progress * 100}%` }} /></div><span className="frame-readout">F {String(frameNumber).padStart(3, '0')}</span></div>
  </div>
}

function Workspace() {
  const { progress } = useStudio()
  const [fps, setFps] = useState(60)
  useEffect(() => { let frame = 0, count = 0, last = performance.now(); const measure = (now: number) => { count++; if (now - last >= 500) { setFps(Math.round(count * 1000 / (now - last))); count = 0; last = now } frame = requestAnimationFrame(measure) }; frame = requestAnimationFrame(measure); return () => cancelAnimationFrame(frame) }, [])
  return <main className="workspace">
    <div className="canvas-toolbar"><div className="breadcrumb"><span>Untitled motion</span><ChevronRight size={13} /><strong>Artboard 01</strong><span className="unsaved-dot" /></div><div className="canvas-tools"><button className="canvas-tool active" title="Select"><MousePointer2 size={14} /></button><button className="canvas-tool" title="Add layer"><Plus size={15} /></button><span className="tool-separator" /><span className="zoom-label">100%</span><ChevronDown size={13} /></div></div>
    <div className="canvas-stage"><div className="canvas-info"><span><span className="live-dot" /> LIVE PREVIEW</span><span>60 FPS · {fps} measured</span></div><Artboard /><div className="canvas-coords"><span>ARTBOARD 01</span><span>1920 × 1080</span></div><div className="canvas-progress" style={{ width: `${progress * 100}%` }} /></div>
    <Playback />
  </main>
}

export default function App() {
  return <div className="app-shell"><Header /><div className="studio-grid"><LeftPanel /><Workspace /><RightPanel /></div></div>
}
