import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowDown,
  ArrowUp,
  AudioWaveform,
  ChevronDown,
  ChevronRight,
  Code2,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FileUp,
  Film,
  Hand,
  Loader2,
  Lock,
  Maximize2,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Shapes,
  Sparkles,
  Square,
  Trash2,
  Type as TypeIcon,
  Unlock,
  WandSparkles,
  Waves,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { BRAIN_CATALOG, invokeMotionBrain, PRESET_RECIPES } from './agent'
import Artboard from './Artboard'
import { parseSvgMarkup } from './bezier'
import ExportModal from './ExportModal'
import { ASPECT_DIMENSIONS, useStudio } from './store'
import type { ArtboardAspect, BrainId, FontCatalogEntry, PresetId } from './types'

const RECIPES: { id: Exclude<PresetId, 'custom'>; label: string; detail: string; icon: typeof Zap }[] = [
  { id: 'spring', label: 'Elastic pop', detail: 'Damped spring + squash', icon: Zap },
  { id: 'liquid', label: 'Liquid melt', detail: 'Vertex sine warp', icon: Waves },
  { id: 'path', label: 'Bezier follow', detail: 'Path tangent flow', icon: AudioWaveform },
  { id: 'morph', label: 'Vertex morph', detail: 'Shatter & outline morph', icon: Shapes },
]

function Header() {
  const {
    projectName,
    setProjectName,
    undo,
    redo,
    past,
    future,
    previewMode,
    setPreviewMode,
    setPlaying,
    setShowExport,
    resetProject,
  } = useStudio()
  const [editingName, setEditingName] = useState(false)

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark">
          <AudioWaveform size={17} strokeWidth={2.2} />
        </div>
        <span>motix</span>
        <span className="beta">STUDIO</span>
      </div>

      <div className="project-name">
        {editingName ? (
          <input
            className="project-name-input"
            value={projectName}
            autoFocus
            onChange={(e) => setProjectName(e.target.value)}
            onBlur={() => setEditingName(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') setEditingName(false)
            }}
            aria-label="Project name"
          />
        ) : (
          <button className="project-name-btn" onClick={() => setEditingName(true)} title="Rename project">
            <span>{projectName}</span>
            <ChevronDown size={13} />
          </button>
        )}
      </div>

      <div className="top-actions">
        <span className="save-status">Saved locally</span>
        <button className="icon-button" title="Undo (Ctrl+Z)" disabled={past.length === 0} onClick={undo}>
          <RotateCcw size={15} />
        </button>
        <button className="icon-button" title="Redo (Ctrl+Shift+Z)" disabled={future.length === 0} onClick={redo}>
          <Redo2 size={15} />
        </button>
        <button className="icon-button" title="Reset project" onClick={resetProject}>
          <Trash2 size={14} />
        </button>
        <span className="top-divider" />
        <button
          className={`button button-quiet ${previewMode ? 'button-active' : ''}`}
          onClick={() => setPreviewMode(!previewMode)}
        >
          <Eye size={14} />
          <span>{previewMode ? 'Edit guides' : 'Preview'}</span>
        </button>
        <button
          className="button button-accent"
          onClick={() => {
            setPlaying(false)
            setShowExport(true)
          }}
        >
          <Download size={14} />
          <span>Export</span>
        </button>
      </div>
    </header>
  )
}

function SvgImportModal({ onClose }: { onClose: () => void }) {
  const { addSvgLayer } = useStudio()
  const [name, setName] = useState('Vector mark')
  const [markup, setMarkup] = useState(
    `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">\n  <path d="M60 12 L108 96 L12 96 Z" fill="#a5f05b" />\n</svg>`,
  )
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleImport = () => {
    try {
      const { shapes, viewBox } = parseSvgMarkup(markup)
      addSvgLayer(name.trim() || 'SVG Vector', shapes, viewBox)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse SVG.')
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Import SVG vector">
      <div className="export-modal compact-modal">
        <div className="modal-head">
          <div>
            <span className="eyebrow">VECTOR IMPORT</span>
            <h2>Import SVG Layer</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close SVG modal">
            <X size={16} />
          </button>
        </div>

        <label className="field-block">
          <span>Layer name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>

        <div className="svg-upload-row">
          <input
            ref={fileRef}
            type="file"
            accept=".svg,image/svg+xml"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              setName(file.name.replace(/\.svg$/i, ''))
              setMarkup(await file.text())
              setError(null)
            }}
          />
          <button className="button button-quiet" onClick={() => fileRef.current?.click()}>
            <FileUp size={13} />
            <span>Choose .svg file</span>
          </button>
        </div>

        <label className="field-block">
          <span>Or paste SVG markup</span>
          <textarea rows={6} value={markup} onChange={(e) => setMarkup(e.target.value)} />
        </label>

        {error && <div className="export-error">{error}</div>}

        <div className="modal-actions">
          <button className="button button-quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button button-accent" onClick={handleImport}>
            <Plus size={14} />
            <span>Add Vector Layer</span>
          </button>
        </div>
      </div>
    </div>
  )
}

function LeftPanel({ fonts }: { fonts: FontCatalogEntry[] }) {
  const {
    tool,
    setTool,
    layers,
    selectedLayerId,
    selectLayer,
    addTextLayer,
    updateTextLayer,
    updateVectorLayer,
    toggleLayerVisible,
    toggleLayerLock,
    moveLayer,
    removeLayer,
    motionPaths,
    toggleMotionPathVisible,
    toggleMotionPathClosed,
    clearMotionPaths,
    presetId,
    setPreset,
    pushHistory,
  } = useStudio()

  const [showSvgModal, setShowSvgModal] = useState(false)
  const [fontFilter, setFontFilter] = useState('')
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? layers[0]
  const activePath = motionPaths[0]
  const filteredFonts = fonts.filter((f) => f.family.toLowerCase().includes(fontFilter.toLowerCase()))

  return (
    <aside className="left-panel panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">PROJECT</span>
          <h2>Composition</h2>
        </div>
      </div>

      <div className="tool-row">
        <button className={`tool ${tool === 'select' ? 'active' : ''}`} onClick={() => setTool('select')}>
          <MousePointer2 size={14} />
          <span>Select</span>
        </button>
        <button className={`tool ${tool === 'brush' ? 'active-draw' : ''}`} onClick={() => setTool('brush')}>
          <Activity size={14} />
          <span>Brush</span>
        </button>
        <button className={`tool ${tool === 'pan' ? 'active' : ''}`} onClick={() => setTool('pan')}>
          <Hand size={14} />
          <span>Pan</span>
        </button>
      </div>

      <div className="section-label">
        <span>LAYERS ({layers.length})</span>
        <div className="inline-actions">
          <button className="icon-button tiny" title="Add text layer" onClick={addTextLayer}>
            <TypeIcon size={13} />
          </button>
          <button className="icon-button tiny" title="Import SVG layer" onClick={() => setShowSvgModal(true)}>
            <FileUp size={13} />
          </button>
        </div>
      </div>

      <div className="layers-list">
        {layers.map((layer, idx) => (
          <div
            key={layer.id}
            className={`layer ${selectedLayerId === layer.id ? 'selected' : ''}`}
            onClick={() => selectLayer(layer.id)}
          >
            <div className={`layer-glyph ${layer.kind === 'svg' ? 'path-glyph' : ''}`}>
              {layer.kind === 'text' ? 'T' : <Shapes size={13} />}
            </div>
            <div className="layer-copy">
              <strong>{layer.name}</strong>
              <span>
                {layer.kind === 'text'
                  ? `${layer.fontFamily} · ${layer.text.replace(/\n/g, ' ')}`
                  : `SVG · ${layer.shapes.length} shape${layer.shapes.length > 1 ? 's' : ''}`}
              </span>
            </div>
            <div className="layer-btns" onClick={(e) => e.stopPropagation()}>
              <button
                className="icon-button tiny"
                title="Move up"
                disabled={idx === 0}
                onClick={() => moveLayer(layer.id, -1)}
              >
                <ArrowUp size={12} />
              </button>
              <button
                className="icon-button tiny"
                title="Move down"
                disabled={idx === layers.length - 1}
                onClick={() => moveLayer(layer.id, 1)}
              >
                <ArrowDown size={12} />
              </button>
              <button className="icon-button tiny" title="Toggle lock" onClick={() => toggleLayerLock(layer.id)}>
                {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
              </button>
              <button className="icon-button tiny" title="Toggle visibility" onClick={() => toggleLayerVisible(layer.id)}>
                {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>
              {layers.length > 1 && (
                <button className="icon-button tiny" title="Delete layer" onClick={() => removeLayer(layer.id)}>
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </div>
        ))}

        {activePath && (
          <div className="layer">
            <div className="layer-glyph path-glyph">
              <Activity size={13} />
            </div>
            <div className="layer-copy">
              <strong>Bezier path</strong>
              <span>{activePath.anchors.length} anchors · {activePath.closed ? 'Closed' : 'Open'}</span>
            </div>
            <div className="layer-btns">
              <button
                className="icon-button tiny"
                title="Toggle closed loop"
                onClick={() => toggleMotionPathClosed(activePath.id)}
              >
                <Shapes size={12} />
              </button>
              <button
                className="icon-button tiny"
                title="Toggle path visibility"
                onClick={() => toggleMotionPathVisible(activePath.id)}
              >
                {activePath.visible ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>
              <button className="icon-button tiny" title="Clear path" onClick={clearMotionPaths}>
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        )}
      </div>

      {selectedLayer && selectedLayer.kind === 'text' && (
        <div className="layer-inspector">
          <div className="section-label glyph-label">
            <span>GLYPH OUTLINES</span>
            <span className="field-hint">{selectedLayer.fontFamily}</span>
          </div>
          <div className="text-field-wrap">
            <textarea
              className="text-field"
              value={selectedLayer.text}
              disabled={selectedLayer.locked}
              onFocus={pushHistory}
              onChange={(e) => updateTextLayer(selectedLayer.id, { text: e.target.value })}
              aria-label="Typography text"
              rows={2}
            />
          </div>

          <div className="compact-grid">
            <label className="mini-field">
              <span>Morph target</span>
              <input
                value={selectedLayer.morphTarget}
                disabled={selectedLayer.locked}
                onFocus={pushHistory}
                onChange={(e) => updateTextLayer(selectedLayer.id, { morphTarget: e.target.value })}
                placeholder="Target word"
              />
            </label>
            <label className="mini-field">
              <span>Fill</span>
              <input
                type="color"
                value={selectedLayer.fill}
                disabled={selectedLayer.locked}
                onChange={(e) => updateTextLayer(selectedLayer.id, { fill: e.target.value })}
              />
            </label>
          </div>

          <div className="compact-grid">
            <label className="mini-field">
              <span>Font search</span>
              <input
                value={fontFilter}
                onChange={(e) => setFontFilter(e.target.value)}
                placeholder="Filter Google Fonts…"
              />
            </label>
            <label className="mini-field">
              <span>Size ({selectedLayer.fontSize}px)</span>
              <input
                type="range"
                min={36}
                max={220}
                step={2}
                value={selectedLayer.fontSize}
                disabled={selectedLayer.locked}
                onChange={(e) => updateTextLayer(selectedLayer.id, { fontSize: Number(e.target.value) })}
              />
            </label>
          </div>

          <label className="mini-field">
            <span>Google Font ({filteredFonts.length})</span>
            <select
              value={selectedLayer.fontFamily}
              disabled={selectedLayer.locked}
              onChange={(e) => {
                const entry = fonts.find((f) => f.family === e.target.value)
                const bestWeight = entry?.weights.includes(selectedLayer.fontWeight)
                  ? selectedLayer.fontWeight
                  : entry?.weights[entry.weights.length - 1] ?? 700
                updateTextLayer(selectedLayer.id, { fontFamily: e.target.value, fontWeight: bestWeight }, true)
              }}
            >
              {filteredFonts.map((f) => (
                <option key={f.family} value={f.family}>
                  {f.family} ({f.category})
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {selectedLayer && selectedLayer.kind === 'svg' && (
        <div className="layer-inspector">
          <div className="section-label glyph-label">
            <span>VECTOR PROPERTIES</span>
          </div>
          <div className="compact-grid">
            <label className="mini-field">
              <span>Scale ({selectedLayer.scale.toFixed(2)}×)</span>
              <input
                type="range"
                min={0.3}
                max={3}
                step={0.05}
                value={selectedLayer.scale}
                disabled={selectedLayer.locked}
                onChange={(e) => updateVectorLayer(selectedLayer.id, { scale: Number(e.target.value) })}
              />
            </label>
            <label className="mini-field">
              <span>Fill</span>
              <input
                type="color"
                value={selectedLayer.fill}
                disabled={selectedLayer.locked}
                onChange={(e) => updateVectorLayer(selectedLayer.id, { fill: e.target.value })}
              />
            </label>
          </div>
        </div>
      )}

      <div className="section-label recipes-label">
        <span>MOTION RECIPES</span>
      </div>
      <div className="recipe-list">
        {RECIPES.map(({ id, label, detail, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setPreset(id)}
            className={`recipe ${presetId === id ? 'selected-recipe' : ''}`}
          >
            <span className="recipe-icon">
              <Icon size={14} />
            </span>
            <span className="recipe-copy">
              <strong>{label}</strong>
              <small>{detail}</small>
            </span>
            <ChevronRight size={13} className="recipe-arrow" />
          </button>
        ))}
      </div>

      {showSvgModal && <SvgImportModal onClose={() => setShowSvgModal(false)} />}
    </aside>
  )
}

function Slider({ item }: { item: ReturnType<typeof useStudio.getState>['params'][number] }) {
  const setParam = useStudio((state) => state.setParam)
  const span = item.max - item.min || 1
  const percent = Math.max(0, Math.min(100, ((item.value - item.min) / span) * 100))
  return (
    <label className="slider-control">
      <span className="slider-label">
        {item.label}
        <span className="slider-value">
          {Number(item.value.toFixed(2))}
          {item.suffix ?? ''}
        </span>
      </span>
      <input
        type="range"
        min={item.min}
        max={item.max}
        step={item.step}
        value={item.value}
        style={{ '--range-progress': `${percent}%` } as React.CSSProperties}
        onChange={(event) => setParam(item.key, Number(event.target.value))}
      />
    </label>
  )
}

function RightPanel() {
  const {
    brain,
    setBrain,
    localEndpoint,
    setLocalEndpoint,
    localModel,
    setLocalModel,
    params,
    prompt,
    setPrompt,
    generating,
    setGenerating,
    agentNote,
    setAgentNote,
    applyGeneratedResult,
    recipeName,
    recipeDescription,
    generated,
    showCode,
    setShowCode,
    code,
    setCode,
    runtimeError,
    layers,
    motionPaths,
    duration,
    presetId,
    setPreset,
  } = useStudio()

  const [brainStatus, setBrainStatus] = useState<Record<string, boolean>>({})

  useEffect(() => {
    fetch('/api/agent/brains')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.configured) setBrainStatus(data.configured)
      })
      .catch(() => {})
  }, [])

  const selectedBrain = BRAIN_CATALOG.find((b) => b.id === brain) ?? BRAIN_CATALOG[0]
  const currentText = layers
    .filter((l) => l.kind === 'text' && l.visible)
    .map((l) => (l.kind === 'text' ? l.text : ''))
    .join(' / ')

  const onGenerate = async () => {
    if (!prompt.trim() || generating) return
    setGenerating(true)
    setAgentNote(`Synthesizing via ${selectedBrain.label}…`)
    try {
      const { output, note } = await invokeMotionBrain({
        brain,
        prompt,
        currentText,
        hasPath: motionPaths.some((p) => p.visible && p.anchors.length >= 2),
        layerCount: layers.length,
        duration,
        localEndpoint,
        localModel,
      })
      applyGeneratedResult(output, note)
    } catch (err) {
      setAgentNote(err instanceof Error ? err.message : 'Generation failed.')
    } finally {
      setGenerating(false)
    }
  }

  const copyCode = async () => {
    await navigator.clipboard?.writeText(code)
    setAgentNote('Animation function copied to clipboard.')
  }

  return (
    <aside className="right-panel panel">
      <div className="panel-heading ai-heading">
        <div>
          <span className="eyebrow">MOTION AGENT</span>
          <h2>Make it move</h2>
        </div>
        <span className="agent-badge">
          <Cpu size={12} />
          <span>{selectedBrain.group}</span>
        </span>
      </div>

      <label className="brain-select-wrap">
        <span className="eyebrow">AI BRAIN</span>
        <select value={brain} onChange={(e) => setBrain(e.target.value as BrainId)}>
          {BRAIN_CATALOG.map((b) => {
            const envReady =
              b.id === 'gemini' || b.id === 'antigravity'
                ? brainStatus.gemini
                : b.id === 'claude'
                  ? brainStatus.claude
                  : b.id === 'codex'
                    ? brainStatus.codex
                    : b.id === 'freebuff' || b.id === 'opencode'
                      ? brainStatus.freebuff
                      : true
            return (
              <option key={b.id} value={b.id}>
                {b.label} — {b.detail}
                {b.group === 'Cloud' && envReady === false ? ' (server key unset)' : ''}
              </option>
            )
          })}
        </select>
      </label>

      {brain === 'local-ollama' && (
        <>
          <div className="local-model-box">
            <label className="mini-field">
              <span>Localhost URL (Ollama / LM Studio)</span>
              <input
                value={localEndpoint}
                onChange={(e) => setLocalEndpoint(e.target.value)}
                placeholder="http://localhost:11434"
              />
            </label>
            <label className="mini-field">
              <span>Model tag</span>
              <input
                value={localModel}
                onChange={(e) => setLocalModel(e.target.value)}
                placeholder="gemma3:4b"
              />
            </label>
          </div>
          {!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(localEndpoint.trim()) && (
            <div className="sandbox-error">Local model endpoint must use http://localhost or http://127.0.0.1.</div>
          )}
        </>
      )}

      <div className="prompt-wrap">
        <textarea
          aria-label="Describe your animation"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Describe the motion you imagine…"
          rows={3}
        />
        <div className="prompt-footer">
          <span>
            <WandSparkles size={12} /> Try “squash 20% and morph”
          </span>
          <span>{prompt.length}/240</span>
        </div>
      </div>

      <button className="generate-button" disabled={generating} onClick={onGenerate}>
        {generating ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
        <span>{generating ? 'Synthesizing math…' : 'Generate motion'}</span>
      </button>

      <div className="agent-note">{agentNote}</div>

      <div className="inspector-heading">
        <div>
          <span className="eyebrow">LIVE INSPECTOR</span>
          <h3>Physics controls</h3>
        </div>
        <span className="param-count">{params.length} PARAMS</span>
      </div>

      <div className="active-preset">
        <span className="preset-status">ACTIVE RECIPE</span>
        <strong>{recipeName}</strong>
        <p>{recipeDescription}</p>
      </div>

      {generated && (
        <div className="generated-tag">
          <Sparkles size={12} /> Synthesized from your prompt
        </div>
      )}

      <div className="sliders">
        {params.map((item) => (
          <Slider key={item.key} item={item} />
        ))}
      </div>

      <button className="code-toggle" onClick={() => setShowCode(!showCode)}>
        {showCode ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Code2 size={14} />
        <span>Generated math (sandboxed)</span>
        <span>JS</span>
      </button>

      {runtimeError && <div className="sandbox-error">Sandbox blocked/error: {runtimeError}</div>}

      {showCode && (
        <div className="code-drawer">
          <div className="code-drawer-bar">
            <button
              onClick={() => setPreset(presetId === 'custom' ? 'spring' : presetId)}
              title="Reset code to recipe"
            >
              Reset
            </button>
            <button onClick={copyCode} title="Copy code">
              <Code2 size={12} /> Copy
            </button>
          </div>
          <textarea
            className="code-editor"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            spellCheck={false}
            rows={12}
            aria-label="Editable renderFrame sandbox code"
          />
          <button
            className="button button-quiet format-btn"
            onClick={() => setCode(PRESET_RECIPES.spring.code)}
          >
            Load default spring template
          </button>
        </div>
      )}
    </aside>
  )
}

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
      accumulator += now - last
      last = now
      if (accumulator >= interval) {
        accumulator %= interval
        const next = useStudio.getState().progress + interval / 1000 / duration
        if (next >= 1) {
          if (loop) setProgress(next % 1)
          else {
            setProgress(1)
            setPlaying(false)
            return
          }
        } else {
          setProgress(next)
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, duration, fps, loop, setPlaying, setProgress])

  const time = progress * duration
  const frameNumber = Math.round(progress * duration * fps)

  return (
    <div className="playback">
      <div className="timeline-top">
        <div className="timeline-title">
          <Film size={14} />
          <span>Timeline</span>
          <span className="timeline-sep">/</span>
          <span className="timeline-muted">{duration.toFixed(1)} sec</span>
        </div>
        <div className="timeline-controls">
          <button
            className={`transport-button ${loop ? 'enabled' : ''}`}
            onClick={() => setLoop(!loop)}
            title="Toggle loop"
          >
            <RotateCcw size={14} />
          </button>
          <button
            className="main-play"
            onClick={() => {
              if (progress >= 1) setProgress(0)
              setPlaying(!playing)
            }}
            title={playing ? 'Pause' : 'Play'}
          >
            {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
          </button>
          <button
            className="transport-button"
            onClick={() => {
              setProgress(0)
              setPlaying(false)
            }}
            title="Stop"
          >
            <Square size={12} fill="currentColor" />
          </button>
          <span className="control-divider" />
          <label className="duration-control">
            DURATION
            <select value={duration} onChange={(event) => setDuration(Number(event.target.value))}>
              <option value={2}>2s</option>
              <option value={3}>3s</option>
              <option value={4}>4s</option>
              <option value={5}>5s</option>
              <option value={8}>8s</option>
              <option value={10}>10s</option>
            </select>
          </label>
          <div className="fps-toggle">
            <button className={fps === 30 ? 'selected' : ''} onClick={() => setFps(30)}>
              30
            </button>
            <button className={fps === 60 ? 'selected' : ''} onClick={() => setFps(60)}>
              60
            </button>
          </div>
        </div>
      </div>

      <div className="scrub-row">
        <span className="time-readout">
          {time.toFixed(2)}
          <i>s</i>
        </span>
        <div className="scrub-area">
          <div className="ruler">
            <span>00:00</span>
            <span>00:{String(Math.round(duration * 15)).padStart(2, '0')}</span>
            <span>00:{String(Math.round(duration * 30)).padStart(2, '0')}</span>
            <span>00:{String(Math.round(duration * 60)).padStart(2, '0')}</span>
          </div>
          <input
            className="scrubber"
            type="range"
            min={0}
            max={1}
            step={1 / (duration * fps)}
            value={progress}
            onChange={(event) => setProgress(Number(event.target.value))}
            aria-label="Animation progress"
          />
          <div className="playhead" style={{ left: `${progress * 100}%` }} />
        </div>
        <span className="frame-readout">F {String(frameNumber).padStart(3, '0')}</span>
      </div>
    </div>
  )
}

function Workspace() {
  const { projectName, aspect, setAspect, camera, setCamera, resetCamera, progress, fps: targetFps, previewMode } =
    useStudio()
  const [measuredFps, setMeasuredFps] = useState(60)

  useEffect(() => {
    let frame = 0
    let count = 0
    let last = performance.now()
    const measure = (now: number) => {
      count++
      if (now - last >= 500) {
        setMeasuredFps(Math.round((count * 1000) / (now - last)))
        count = 0
        last = now
      }
      frame = requestAnimationFrame(measure)
    }
    frame = requestAnimationFrame(measure)
    return () => cancelAnimationFrame(frame)
  }, [])

  const dims = ASPECT_DIMENSIONS[aspect]

  return (
    <main className="workspace">
      <div className="canvas-toolbar">
        <div className="breadcrumb">
          <span>{projectName}</span>
          <ChevronRight size={13} />
          <strong>Artboard 01</strong>
        </div>

        <div className="canvas-tools">
          <select
            className="aspect-select"
            value={aspect}
            onChange={(e) => setAspect(e.target.value as ArtboardAspect)}
            aria-label="Artboard aspect ratio"
          >
            <option value="16:9">16:9 (1920×1080)</option>
            <option value="1:1">1:1 (1080×1080)</option>
            <option value="9:16">9:16 (1080×1920)</option>
          </select>
          <span className="tool-separator" />
          <button
            className="canvas-tool"
            title="Zoom out"
            onClick={() => setCamera({ zoom: Math.max(0.25, Number((camera.zoom * 0.85).toFixed(2))) })}
          >
            <ZoomOut size={14} />
          </button>
          <span className="zoom-label">{Math.round(camera.zoom * 100)}%</span>
          <button
            className="canvas-tool"
            title="Zoom in"
            onClick={() => setCamera({ zoom: Math.min(4, Number((camera.zoom * 1.15).toFixed(2))) })}
          >
            <ZoomIn size={14} />
          </button>
          <button className="canvas-tool" title="Reset view (Fit)" onClick={resetCamera}>
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      <div className="canvas-stage">
        {!previewMode && (
          <div className="canvas-info">
            <span>SANDBOX 60FPS STAGE</span>
            <span>
              {targetFps} FPS target · {measuredFps} measured
            </span>
          </div>
        )}
        <Artboard />
        {!previewMode && (
          <div className="canvas-coords">
            <span>ARTBOARD 01 · SPACE + DRAG TO PAN</span>
            <span>{dims.label}</span>
          </div>
        )}
        <div className="canvas-progress" style={{ width: `${progress * 100}%` }} />
      </div>

      <Playback />
    </main>
  )
}

export default function App() {
  const { undo, redo } = useStudio()
  const [fonts, setFonts] = useState<FontCatalogEntry[]>([
    { family: 'Manrope', category: 'Sans', weights: [400, 600, 700, 800] },
    { family: 'Outfit', category: 'Display', weights: [400, 600, 700, 800] },
    { family: 'Syne', category: 'Display', weights: [500, 700, 800] },
    { family: 'Oswald', category: 'Condensed', weights: [400, 600, 700] },
    { family: 'Fraunces', category: 'Serif', weights: [400, 600, 700, 800] },
  ])

  useEffect(() => {
    fetch('/api/fonts/catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.fonts) && data.fonts.length > 0) setFonts(data.fonts)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (/INPUT|TEXTAREA/.test((e.target as HTMLElement)?.tagName || '')) return
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  return (
    <div className="app-shell">
      <Header />
      <div className="studio-grid">
        <LeftPanel fonts={fonts} />
        <Workspace />
        <RightPanel />
      </div>
      <ExportModal />
    </div>
  )
}
