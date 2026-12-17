import { useEffect, useMemo } from 'react'
import { LexicalExtensionComposer } from '@lexical/react/LexicalExtensionComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import type { FixtureDocument } from '../fixtures/fixtureTypes'
import { MarkdownService } from '../services/MarkdownService'
import { createEditorExtension } from './editorExtensions'

function MarkdownLoader({ document }: { document: FixtureDocument }) {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    void MarkdownService.importDocument(editor, document)
  }, [document, editor])
  return null
}

export function MarkdownEditor({ document }: { document: FixtureDocument }) {
  const extension = useMemo(() => createEditorExtension(document), [document])

  return (
    <LexicalExtensionComposer extension={extension} contentEditable={null}>
      <div className="editor-frame">
        <div className="editor-toolbar" aria-label="Markdown editor">
          <span>WYSIWYG editor</span>
          <span>{document.images.length} inline images</span>
        </div>
        <ContentEditable className="editor-content" aria-label={`${document.title} editor`} />
      </div>
      <MarkdownLoader document={document} />
    </LexicalExtensionComposer>
  )
}
