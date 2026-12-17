import { useEffect, useMemo, useRef, useState } from 'react'
import { LexicalExtensionComposer } from '@lexical/react/LexicalExtensionComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import type { FixtureDocument } from '../fixtures/fixtureTypes'
import { MarkdownService } from '../services/MarkdownService'
import { createEditorExtension } from './editorExtensions'

function MarkdownLoader({
  document,
  markdown,
  onMarkdownChange,
}: {
  document: FixtureDocument
  markdown: string
  onMarkdownChange: (markdown: string) => void
}) {
  const [editor] = useLexicalComposerContext()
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

    void MarkdownService.importDocument(editor, document, initialMarkdown.current)
      .then(() => { loaded = true })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Unable to load Markdown document.'))

    return unregister
  }, [document, editor])

  return error ? <p className="editor-error" role="alert">{error}</p> : null
}

function EditorToolbar({ document, isDirty }: { document: FixtureDocument; isDirty: boolean }) {
  const [editor] = useLexicalComposerContext()

  return (
    <div className="editor-toolbar" aria-label="Markdown editor actions">
      <div className="editor-status" role="status">
        <span>{isDirty ? 'Unsaved changes · retained while switching documents' : 'No unsaved changes'}</span>
        <span>{document.images.length} inline images</span>
      </div>
      <button className="download-button" onClick={() => MarkdownService.downloadDocument(editor, document)} type="button">
        Download Markdown
      </button>
    </div>
  )
}

export function MarkdownEditor({
  document,
  markdown,
  isDirty,
  onMarkdownChange,
}: {
  document: FixtureDocument
  markdown: string
  isDirty: boolean
  onMarkdownChange: (markdown: string) => void
}) {
  const extension = useMemo(() => createEditorExtension(document), [document])

  return (
    <LexicalExtensionComposer extension={extension} contentEditable={null}>
      <div className="editor-frame">
        <EditorToolbar document={document} isDirty={isDirty} />
        <ContentEditable className="editor-content" aria-label={`${document.title} editor`} />
      </div>
      <MarkdownLoader document={document} markdown={markdown} onMarkdownChange={onMarkdownChange} />
    </LexicalExtensionComposer>
  )
}
