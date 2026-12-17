import type { OnRestored } from './VersionHistory'
import { useEffect, useMemo, useRef, useState } from 'react'
import { LexicalExtensionComposer } from '@lexical/react/LexicalExtensionComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import type { MarkdownDocument } from '../fixtures/fixtureTypes'
import { MarkdownService } from '../services/MarkdownService'
import { ImageInsertionPlugin } from './ImageInsertionPlugin'
import { createEditorExtension } from './editorExtensions'
import { ScreenshotEditorPlugin } from '../screenshot/ScreenshotEditorPlugin'

function MarkdownLoader({
  document,
  markdown,
  onMarkdownChange,
}: {
  document: MarkdownDocument
  markdown: string
  onMarkdownChange: (markdown: string) => void
}) {
  const [editor] = useLexicalComposerContext()
  const initialDocument = useRef(document)
  const initialMarkdown = useRef(markdown)
  const changeHandler = useRef(onMarkdownChange)
  const [error, setError] = useState<string | null>(null)
  changeHandler.current = onMarkdownChange

  useEffect(() => {
    let loaded = false
    const unregister = editor.registerUpdateListener(({ editorState, dirtyElements, dirtyLeaves }) => {
      if (loaded && (dirtyElements.size > 0 || dirtyLeaves.size > 0)) {
        changeHandler.current(MarkdownService.serializeEditorState(editor, editorState))
      }
    })

    void MarkdownService.importDocument(editor, initialDocument.current, initialMarkdown.current)
      .then(() => { loaded = true })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Unable to load Markdown document.'))

    return unregister
  }, [document.id, editor])

  return error ? <p className="editor-error" role="alert">{error}</p> : null
}

export function MarkdownEditor({
  document,
  markdown,
  isDirty,
  saveStatus,
  uploadErrors,
  onUploadError,
  onUploadStart,
  onRestored,
  onMarkdownChange,
}: {
  document: MarkdownDocument
  markdown: string
  isDirty: boolean
  saveStatus: 'saved' | 'saving' | 'error'
  uploadErrors: string[]
  onUploadError: (message: string) => void
  onUploadStart: () => void
  onRestored: OnRestored
  onMarkdownChange: (markdown: string) => void
}) {
  const documentKey = document.id ?? document.key
  const extension = useMemo(() => createEditorExtension(document), [documentKey])

  return (
    <LexicalExtensionComposer extension={extension} contentEditable={null}>
      <ImageInsertionPlugin
        document={document}
        isDirty={isDirty}
        saveStatus={saveStatus}
        uploadErrors={uploadErrors}
        onUploadError={onUploadError}
        onUploadStart={onUploadStart}
        onRestored={onRestored}
      >
        <ContentEditable className="editor-content" aria-label={`${document.title} editor`} />
      </ImageInsertionPlugin>
      <ScreenshotEditorPlugin document={document} />
      <MarkdownLoader document={document} markdown={markdown} onMarkdownChange={onMarkdownChange} />
    </LexicalExtensionComposer>
  )
}
