import { useEffect, useState } from 'react'
import type { DocumentImage } from '../fixtures/fixtureTypes'
import { DocumentApi } from '../services/DocumentApi'
import { renderScreenshot } from '../screenshot/ScreenshotRenderer'
import { SCREENSHOT_EDITS_SAVED_EVENT, openScreenshotEditor } from '../screenshot/screenshotEvents'

export function ImageNodeView({ image }: { image: DocumentImage }) {
  const [previewUrl, setPreviewUrl] = useState(image.displayUrl)

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    const refreshPreview = async () => {
      if (!image.documentId) return
      try {
        const state = await DocumentApi.getImageEdit(image.documentId, image.id)
        if (!active) return
        if (!state.crop && state.annotations.length === 0) {
          if (objectUrl) URL.revokeObjectURL(objectUrl)
          objectUrl = null
          setPreviewUrl(image.displayUrl)
          return
        }
        const blob = await renderScreenshot(image.displayUrl, state, { maxWidth: 900, maxHeight: 1600 })
        if (!active) return
        const nextUrl = URL.createObjectURL(blob)
        if (objectUrl) URL.revokeObjectURL(objectUrl)
        objectUrl = nextUrl
        setPreviewUrl(nextUrl)
      } catch {
        if (active) setPreviewUrl(image.displayUrl)
      }
    }
    void refreshPreview()
    const handleSaved = (event: Event) => {
      const detail = (event as CustomEvent<{ occurrenceId: string }>).detail
      if (detail.occurrenceId === image.id) void refreshPreview()
    }
    window.addEventListener(SCREENSHOT_EDITS_SAVED_EVENT, handleSaved)
    return () => {
      active = false
      window.removeEventListener(SCREENSHOT_EDITS_SAVED_EVENT, handleSaved)
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [image.displayUrl, image.documentId, image.id])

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
      tabIndex={image.documentId ? 0 : undefined}
      title={image.documentId ? 'Click to edit screenshot' : undefined}
    />
  )
}
