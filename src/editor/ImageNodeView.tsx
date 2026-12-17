import { useEffect, useState } from 'react'
import type { DocumentImage } from '../fixtures/fixtureTypes'
import { DocumentApi } from '../services/DocumentApi'
import { renderScreenshot } from '../screenshot/ScreenshotRenderer'
import { SCREENSHOT_EDITS_SAVED_EVENT, openScreenshotEditor } from '../screenshot/screenshotEvents'

export function ImageNodeView({ image }: { image: DocumentImage }) {
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(image.documentId ? undefined : image.displayUrl)
  const [failed, setFailed] = useState(false)
  const [generation, refresh] = useState(0)

  useEffect(() => {
    function handleSaved(event: Event) {
      if ((event as CustomEvent<{ occurrenceId: string }>).detail.occurrenceId === image.id) {
        setPreviewUrl(undefined)
        refresh(value => value + 1)
      }
    }
    window.addEventListener(SCREENSHOT_EDITS_SAVED_EVENT, handleSaved)
    return () => window.removeEventListener(SCREENSHOT_EDITS_SAVED_EVENT, handleSaved)
  }, [image.id])

  useEffect(() => {
    let active = true
    let objectUrl: string | undefined
    async function load() {
      // Never flash unedited pixels while a crop or blur may be pending.
      const state = image.documentId ? await DocumentApi.getImageEdit(image.documentId, image.id) : null
      if (!active) return
      if (state && (state.crop || state.annotations.length)) {
        const blob = await renderScreenshot(image.displayUrl, state, { maxWidth: 900, maxHeight: 1600 })
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
      }
      setPreviewUrl(objectUrl ?? image.displayUrl)
    }
    void load().catch(() => { if (active) setFailed(true) })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [image.displayUrl, image.documentId, image.id, generation])

  if (failed) return (
    <button type="button" className="preview-retry" onClick={() => {
      setFailed(false)
      setPreviewUrl(undefined)
      refresh(value => value + 1)
    }}>Screenshot unavailable · Retry preview</button>
  )
  if (!previewUrl) return <span role="status" className="preview-loading">Loading screenshot…</span>

  return (
    <img
      alt={image.altText}
      aria-label={`Edit screenshot: ${image.altText || 'image'}`}
      className="editor-image screenshot-editable-image"
      data-markdown-src={image.markdownSrc}
      onClick={() => image.documentId && openScreenshotEditor(image)}
      onKeyDown={(event) => {
        if (image.documentId && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          openScreenshotEditor(image)
        }
      }}
      role="button"
      src={previewUrl}
      onError={() => setFailed(true)}
      tabIndex={image.documentId ? 0 : undefined}
      title={image.documentId ? 'Click to edit screenshot' : undefined}
    />
  )
}
