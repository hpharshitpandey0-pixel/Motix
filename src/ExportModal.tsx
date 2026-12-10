import { useState } from 'react'
import { Check, Code2, Copy, Download, FileCode2, FileVideo, Film, Loader2, Sparkles, X } from 'lucide-react'
import {
  exportAnimatedSvg,
  exportCodeBundle,
  exportLottieJson,
  exportMp4Video,
  exportWebMVideo,
} from './exporters'
import { ASPECT_DIMENSIONS, useStudio } from './store'

type ExportTab = 'react' | 'vanilla' | 'lottie' | 'svg' | 'webm' | 'mp4'

const TABS: { id: ExportTab; label: string; icon: typeof Code2 }[] = [
  { id: 'react', label: 'React', icon: Code2 },
  { id: 'vanilla', label: 'Vanilla JS', icon: FileCode2 },
  { id: 'lottie', label: 'Lottie JSON', icon: Sparkles },
  { id: 'svg', label: 'SVG / CSS', icon: FileCode2 },
  { id: 'webm', label: 'WebM', icon: Film },
  { id: 'mp4', label: 'MP4', icon: FileVideo },
]

export default function ExportModal() {
  const {
    showExport,
    setShowExport,
    projectName,
    aspect,
    duration,
    fps,
    layers,
    motionPaths,
    code,
    params,
  } = useStudio()

  const [tab, setTab] = useState<ExportTab>('react')
  const [transparentBg, setTransparentBg] = useState(true)
  const [previewText, setPreviewText] = useState('')
  const [busy, setBusy] = useState(false)
  const [progressPct, setProgressPct] = useState(0)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!showExport) return null

  const dims = ASPECT_DIMENSIONS[aspect]
  const snapshot = {
    projectName,
    width: dims.width,
    height: dims.height,
    duration,
    fps,
    layers,
    motionPaths,
    code,
    params,
    transparentBg,
  }

  const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'motix-export'

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  const generateOutput = async (download: boolean) => {
    setBusy(true)
    setError(null)
    setProgressPct(0)
    try {
      if (tab === 'react' || tab === 'vanilla') {
        const out = await exportCodeBundle(snapshot, tab)
        setPreviewText(out)
        if (download) {
          triggerDownload(
            new Blob([out], { type: 'text/plain;charset=utf-8' }),
            `${slug}.${tab === 'react' ? 'tsx' : 'html'}`,
          )
        }
      } else if (tab === 'lottie') {
        const json = await exportLottieJson(snapshot)
        setPreviewText(json)
        if (download) {
          triggerDownload(new Blob([json], { type: 'application/json' }), `${slug}.lottie.json`)
        }
      } else if (tab === 'svg') {
        const svg = await exportAnimatedSvg(snapshot)
        setPreviewText(svg)
        if (download) {
          triggerDownload(new Blob([svg], { type: 'image/svg+xml' }), `${slug}.svg`)
        }
      } else if (tab === 'webm') {
        const blob = await exportWebMVideo(snapshot, setProgressPct)
        setPreviewText(`WebM video ready (${(blob.size / 1024).toFixed(1)} KB · ${dims.label} · ${fps}fps)`)
        if (download) triggerDownload(blob, `${slug}.webm`)
      } else if (tab === 'mp4') {
        const blob = await exportMp4Video(snapshot, setProgressPct)
        setPreviewText(`MP4 video ready (${(blob.size / 1024).toFixed(1)} KB · ${dims.label} · ${fps}fps)`)
        if (download) triggerDownload(blob, `${slug}.mp4`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.')
    } finally {
      setBusy(false)
    }
  }

  const copyPreview = async () => {
    if (!previewText) return
    await navigator.clipboard?.writeText(previewText)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Export motion composition">
      <div className="export-modal">
        <div className="modal-head">
          <div>
            <span className="eyebrow">MULTI-FORMAT EXPORTER</span>
            <h2>Export {projectName}</h2>
          </div>
          <button className="icon-button" onClick={() => setShowExport(false)} aria-label="Close export modal">
            <X size={16} />
          </button>
        </div>

        <div className="export-tabs">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`export-tab ${tab === id ? 'active' : ''}`}
              onClick={() => {
                setTab(id)
                setPreviewText('')
                setError(null)
              }}
            >
              <Icon size={13} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="export-meta">
          <span>
            {dims.label} · {duration}s · {fps} FPS
          </span>
          {tab !== 'mp4' && (
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={transparentBg}
                onChange={(e) => setTransparentBg(e.target.checked)}
              />
              <span>Transparent background</span>
            </label>
          )}
        </div>

        {error && <div className="export-error">{error}</div>}

        <div className="export-preview-box">
          {busy ? (
            <div className="export-busy">
              <Loader2 size={18} className="spin" />
              <span>
                {tab === 'webm' || tab === 'mp4'
                  ? `Rendering frames… ${progressPct}%`
                  : 'Baking vector keyframes…'}
              </span>
            </div>
          ) : previewText ? (
            <pre>{previewText.slice(0, 6000)}</pre>
          ) : (
            <div className="export-empty">
              Click <strong>Build Preview</strong> or <strong>Download</strong> to bake deterministic frames for{' '}
              {TABS.find((t) => t.id === tab)?.label}.
            </div>
          )}
        </div>

        <div className="modal-actions">
          <button className="button button-quiet" disabled={busy} onClick={() => generateOutput(false)}>
            Build Preview
          </button>
          {previewText && tab !== 'webm' && tab !== 'mp4' && (
            <button className="button button-quiet" onClick={copyPreview}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
          <button className="button button-accent" disabled={busy} onClick={() => generateOutput(true)}>
            <Download size={14} />
            Download {tab.toUpperCase()}
          </button>
        </div>
      </div>
    </div>
  )
}
