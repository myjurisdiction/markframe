import { useCallback, useEffect, useState } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import type { DocumentImage, MarkdownDocument } from '../fixtures/fixtureTypes'
import type { ImageEditState, PersistedImageEdit } from '../../shared/imageEdits'
import { DocumentApi } from '../services/DocumentApi'
import { OPEN_SCREENSHOT_EDITOR_EVENT, SCREENSHOT_EDITS_SAVED_EVENT } from './screenshotEvents'
import { ScreenshotEditorModal } from './ScreenshotEditorModal'

export function ScreenshotEditorPlugin({ document }: { document: MarkdownDocument }) {
  const [editor] = useLexicalComposerContext()
  const [image, setImage] = useState<DocumentImage | null>(null)
  const [edit, setEdit] = useState<PersistedImageEdit | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const open = (event: Event) => {
      const target = (event as CustomEvent<DocumentImage>).detail
      if (!target.documentId || target.documentId !== document.id) return
      setImage(target)
      setEdit(null)
      setLoading(true)
      setError(null)
      void DocumentApi.getImageEdit(target.documentId, target.id)
        .then((state) => setEdit(state))
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Unable to load screenshot edits.'))
        .finally(() => setLoading(false))
    }
    window.addEventListener(OPEN_SCREENSHOT_EDITOR_EVENT, open)
    return () => window.removeEventListener(OPEN_SCREENSHOT_EDITOR_EVENT, open)
  }, [document.id])

  const close = useCallback(() => {
    setImage(null)
    setEdit(null)
    setError(null)
    editor.focus()
  }, [editor])

  const save = useCallback(async (state: ImageEditState) => {
    if (!document.id || !edit) throw new Error('The screenshot editing session is no longer available.')
    const saved = await DocumentApi.saveImageEdit(document.id, state, edit.revision)
    setEdit(saved)
    window.dispatchEvent(new CustomEvent(SCREENSHOT_EDITS_SAVED_EVENT, { detail: { occurrenceId: state.occurrenceId } }))
    close()
  }, [close, document.id, edit])

  if (!image) return null
  if (loading) return <div className="screenshot-modal-backdrop"><div className="screenshot-loading" role="status">Loading screenshot editor…</div></div>
  if (error) return <div className="screenshot-modal-backdrop"><div className="screenshot-loading" role="alert"><p>{error}</p><button onClick={close} type="button">Close</button></div></div>
  if (!edit) return null
  return <ScreenshotEditorModal image={image} initial={edit} onClose={close} onSave={save} />
}
