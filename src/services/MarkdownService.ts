import { $getRoot, type LexicalEditor } from 'lexical'
import { $convertFromMarkdownString, $convertToMarkdownString } from '@lexical/mdast'
import type { FixtureDocument } from '../fixtures/fixtureTypes'

export const MarkdownService = {
  importDocument(editor: LexicalEditor, document: FixtureDocument): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        editor.update(() => {
          $convertFromMarkdownString(document.markdown)
          if ($getRoot().getChildrenSize() === 0 && document.markdown.trim()) {
            throw new Error(`Markdown import produced no content for ${document.key}`)
          }
        }, { discrete: true, onUpdate: resolve })
      } catch (error) {
        reject(error)
      }
    })
  },

  exportDocument(editor: LexicalEditor): string {
    return editor.getEditorState().read(() => $convertToMarkdownString(), { editor })
  },
}
