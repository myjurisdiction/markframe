import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Canvas, FabricObject } from 'fabric'
import type { DocumentImage } from '../fixtures/fixtureTypes'
import type { ImageAnnotation, ImageEditState, ImageEditingTool, PersistedImageEdit } from '../../shared/imageEdits'
import { createImageEditHistory, commitImageEdit, redoImageEdit, undoImageEdit } from './imageEditHistory'
import { FabricScreenshotCanvas, deleteCanvasAnnotation } from './FabricScreenshotCanvas'

const tools: Array<{ id: ImageEditingTool; label: string }> = [
  { id: 'select', label: 'Select' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'text', label: 'Text' },
  { id: 'blur', label: 'Blur' },
  { id: 'crop', label: 'Crop' },
]

export function ScreenshotEditorModal({
  image,
  initial,
  onClose,
  onSave,
}: {
  image: DocumentImage
  initial: PersistedImageEdit
  onClose: () => void
  onSave: (state: ImageEditState) => Promise<void>
}) {
  const initialState = useMemo<ImageEditState>(() => ({
    schemaVersion: 1,
    occurrenceId: initial.occurrenceId,
    assetId: initial.assetId,
    originalWidth: initial.originalWidth,
    originalHeight: initial.originalHeight,
    crop: initial.crop,
    annotations: initial.annotations,
  }), [initial])
  const [history, setHistory] = useState(() => createImageEditHistory(initialState))
  const historyRef = useRef(history)
  const [tool, setTool] = useState<ImageEditingTool>('select')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [color, setColor] = useState('#ef4444')
  const [strokeWidth, setStrokeWidth] = useState(4)
  const [zoom, setZoom] = useState(1)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [canvasError, setCanvasError] = useState<string | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  const canvasRef = useRef<Canvas | null>(null)
  const present = history.present
  const selectedAnnotation = present.annotations.find((annotation) => annotation.id === selectedId)
  const setCanvas = useCallback((canvas: Canvas | null) => { canvasRef.current = canvas }, [])

  const applyHistory = useCallback((next: typeof history) => {
    historyRef.current = next
    setHistory(next)
  }, [])
  const commit = useCallback((next: ImageEditState) => {
    applyHistory(commitImageEdit(historyRef.current, next))
    setSaveError(null)
  }, [applyHistory])
  const undo = useCallback(() => applyHistory(undoImageEdit(historyRef.current)), [applyHistory])
  const redo = useCallback(() => applyHistory(redoImageEdit(historyRef.current)), [applyHistory])
  const onTextCommit = useCallback((id: string, text: string) => {
    const current = historyRef.current.present
    const annotations = text.trim()
      ? current.annotations.map((annotation) => annotation.id === id && annotation.type === 'text' ? { ...annotation, text } : annotation)
      : current.annotations.filter((annotation) => annotation.id !== id)
    if (!text.trim()) setSelectedId(null)
    commit({ ...current, annotations })
  }, [commit])
  const updateSelectedStyle = useCallback((nextColor: string, nextWidth: number) => {
    if (!selectedId) return
    const current = historyRef.current.present
    commit({ ...current, annotations: current.annotations.map((annotation) => {
      if (annotation.id !== selectedId) return annotation
      if (annotation.type === 'text') return { ...annotation, style: { ...annotation.style, color: nextColor } }
      if (annotation.type === 'blur') return annotation
      return { ...annotation, style: { ...annotation.style, strokeColor: nextColor, strokeWidth: nextWidth } }
    }) })
  }, [commit, selectedId])
  const updateSelectedTextStyle = useCallback((change: Partial<Extract<ImageAnnotation, { type: 'text' }>['style']>) => {
    if (!selectedId) return
    const current = historyRef.current.present
    commit({ ...current, annotations: current.annotations.map((annotation) =>
      annotation.id === selectedId && annotation.type === 'text'
        ? { ...annotation, style: { ...annotation.style, ...change } }
        : annotation) })
  }, [commit, selectedId])
  const updateBlurIntensity = useCallback((intensity: number) => {
    if (!selectedId) return
    const current = historyRef.current.present
    commit({ ...current, annotations: current.annotations.map((annotation) =>
      annotation.id === selectedId && annotation.type === 'blur' ? { ...annotation, intensity } : annotation) })
  }, [commit, selectedId])
  const save = useCallback(async () => {
    if (saving || canvasError) return
    canvasRef.current?.discardActiveObject()
    setSaving(true)
    setSaveError(null)
    try {
      await onSave(historyRef.current.present)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to save screenshot edits.')
    } finally {
      setSaving(false)
    }
  }, [onSave, saving, canvasError])

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (saving) return
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)) return
      const active = canvasRef.current?.getActiveObject() as (FabricObject & { isEditing?: boolean }) | undefined
      if (active?.isEditing) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        event.stopImmediatePropagation()
        if (event.shiftKey) redo()
        else undo()
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        event.stopImmediatePropagation()
        redo()
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        event.stopImmediatePropagation()
        deleteCanvasAnnotation(canvasRef.current, historyRef.current.present, commit, setSelectedId)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onShortcut, true)
    return () => window.removeEventListener('keydown', onShortcut, true)
  }, [commit, onClose, redo, undo, saving])

  const selectedCanStyle = selectedAnnotation && selectedAnnotation.type !== 'blur'
  return (
    <dialog ref={dialog} className="screenshot-modal" aria-label="Screenshot editor"
      onCancel={event => { event.preventDefault(); if (!saving) onClose() }}>
        <header className="screenshot-modal-header">
          <div>
            <p className="eyebrow">SCREENSHOT EDITOR</p>
            <h2>{image.altText || 'Screenshot'}</h2>
            <span>{initial.originalWidth} × {initial.originalHeight} px · source remains unchanged</span>
          </div>
          <button className="screenshot-close" disabled={saving} onClick={onClose} type="button" aria-label="Close editor">×</button>
        </header>
        <div className="screenshot-toolbar" inert={saving} role="toolbar" aria-label="Screenshot editing tools">
          <div className="screenshot-tool-group">
            {tools.map(({ id, label }) => (
              <button key={id} aria-pressed={tool === id} className={tool === id ? 'is-active' : ''} onClick={() => setTool(id)} type="button">{label}</button>
            ))}
          </div>
          <div className="screenshot-tool-group">
            <button disabled={history.past.length === 0} onClick={undo} type="button" title="Undo (Ctrl/Cmd+Z)">Undo</button>
            <button disabled={history.future.length === 0} onClick={redo} type="button" title="Redo (Ctrl/Cmd+Shift+Z)">Redo</button>
            {selectedCanStyle ? <>
              <label className="screenshot-color-label">Color <input aria-label="Annotation color" onChange={(event) => { setColor(event.target.value); updateSelectedStyle(event.target.value, selectedAnnotation.type === 'text' ? strokeWidth : selectedAnnotation.style.strokeWidth) }} type="color" value={selectedAnnotation.type === 'text' ? selectedAnnotation.style.color : selectedAnnotation.style.strokeColor} /></label>
              {selectedAnnotation.type !== 'text' ? <label className="screenshot-width-label">Width <input aria-label="Stroke width" max={20} min={1} onChange={(event) => { const value = Number(event.target.value); setStrokeWidth(value); updateSelectedStyle(selectedAnnotation.style.strokeColor, value) }} type="number" value={selectedAnnotation.style.strokeWidth} /></label> : null}
              {selectedAnnotation.type === 'text' ? <>
                <label className="screenshot-width-label">Font <input aria-label="Text font size" max={144} min={8} onChange={(event) => updateSelectedTextStyle({ fontSize: Number(event.target.value) })} type="number" value={selectedAnnotation.style.fontSize} /></label>
                <button aria-pressed={selectedAnnotation.style.fontWeight === 'bold'} className={selectedAnnotation.style.fontWeight === 'bold' ? 'is-active' : ''} onClick={() => updateSelectedTextStyle({ fontWeight: selectedAnnotation.style.fontWeight === 'bold' ? 'normal' : 'bold' })} type="button">Bold</button>
              </> : null}
            </> : null}
            {selectedAnnotation?.type === 'blur' ? <label className="screenshot-zoom-label">Blur <input aria-label="Blur intensity" max={40} min={2} onChange={(event) => updateBlurIntensity(Number(event.target.value))} type="range" value={selectedAnnotation.intensity} /><span>{selectedAnnotation.intensity}</span></label> : null}
            {present.crop ? <button onClick={() => commit({ ...historyRef.current.present, crop: null })} type="button">Reset crop</button> : null}
            {selectedAnnotation ? <button onClick={() => commit({ ...historyRef.current.present, annotations: historyRef.current.present.annotations.filter((annotation) => annotation.id !== selectedId) })} type="button">Delete</button> : null}
            <label className="screenshot-zoom-label">Zoom <input aria-label="Screenshot zoom" max={4} min={0.5} onChange={(event) => setZoom(Number(event.target.value))} step={0.1} type="range" value={zoom} /><span>{Math.round(zoom * 100)}%</span></label>
          </div>
        </div>
        {selectedAnnotation?.type === 'text' ? <TextAnnotationEditor annotation={selectedAnnotation} onChange={(text) => onTextCommit(selectedAnnotation.id, text)} /> : null}
        <div inert={saving} className={`screenshot-stage-scroll${tool === 'crop' ? ' is-cropping' : ''}`}>
          {canvasError ? <p className="screenshot-save-error" role="alert">{canvasError}</p> : null}
          <FabricScreenshotCanvas
            sourceUrl={image.displayUrl}
            state={present}
            tool={tool}
            color={color}
            strokeWidth={strokeWidth}
            zoom={zoom}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onCommit={commit}
            onTextCommit={onTextCommit}
            onCanvas={setCanvas}
            onError={setCanvasError}
          />
        </div>
        <div className="screenshot-modal-footer">
          <span>{tool === 'crop' ? 'Drag over the full source image to set a crop. Existing annotations outside it are preserved.' : 'Blur regions are reversible editor effects, not permanent redaction.'}</span>
          {saveError ? <span className="screenshot-save-error" role="alert">{saveError}</span> : null}
          <div>
            <button className="screenshot-cancel" disabled={saving} onClick={onClose} type="button">Cancel</button>
            <button className="screenshot-save" disabled={saving || Boolean(canvasError)} onClick={() => void save()} type="button">{saving ? 'Saving…' : 'Save edits'}</button>
          </div>
        </div>
    </dialog>
  )
}

function TextAnnotationEditor({ annotation, onChange }: { annotation: Extract<ImageAnnotation, { type: 'text' }>; onChange: (text: string) => void }) {
  const [draft, setDraft] = useState(annotation.text)
  useEffect(() => setDraft(annotation.text), [annotation.id, annotation.text])
  return <label className="screenshot-text-editor">Selected text <textarea onBlur={() => onChange(draft)} onChange={(event) => setDraft(event.target.value)} value={draft} /></label>
}
