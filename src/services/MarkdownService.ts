import { $convertFromMarkdownString, $convertToMarkdownString, MdastExtension, type MdastExportRule, type MdastImportRule } from '@lexical/mdast'
import { $getRoot, configExtension, HISTORY_MERGE_TAG, type EditorState, type LexicalEditor } from 'lexical'
import { $isListItemNode } from '@lexical/list'
import type { MarkdownDocument } from '../fixtures/fixtureTypes'
import { ImageNode, $isImageNode } from '../editor/ImageNode'
import { $isImageUploadPlaceholderNode } from '../editor/ImageUploadPlaceholderNode'
import { $createTaskCheckboxNode } from '../editor/TaskCheckboxNode'

const importedImageIds = new WeakMap<MarkdownDocument, Set<string>>()
const OCCURRENCE_MARKER = 'markframe-occurrence:'

function createMarkdownExtension(document: MarkdownDocument) {
  let usedImageIds = importedImageIds.get(document)
  if (!usedImageIds) {
    usedImageIds = new Set<string>()
    importedImageIds.set(document, usedImageIds)
  }
  const imageImportRule: MdastImportRule = {
    type: 'image',
    $import(node) {
      const occurrenceId = node.title?.match(/markframe-occurrence:([0-9a-f-]{36})/i)?.[1]
      const image = document.images.find((candidate) => occurrenceId
        ? candidate.id === occurrenceId && candidate.markdownSrc === node.url
        : candidate.markdownSrc === node.url && candidate.altText === (node.alt ?? '') && !usedImageIds.has(candidate.id))
      if (!image) {
        throw new Error(`Unresolved Markdown image reference "${node.url}" in ${document.key}`)
      }
      usedImageIds.add(image.id)
      return new ImageNode({ ...image, documentId: document.id })
    },
  }
  const taskItemImportRule: MdastImportRule = {
    type: 'listItem',
    $import(node, context) {
      const imported = context.next()
      if (node.checked == null) return imported
      const item = imported.find($isListItemNode)
      if (item) item.splice(0, 0, [$createTaskCheckboxNode()])
      return imported
    },
  }
  const taskCheckboxExportRule: MdastExportRule = {
    type: 'task-checkbox',
    $export: () => [],
  }
  const imageExportRule: MdastExportRule = {
    type: 'image',
    $export(node) {
      if (!$isImageNode(node)) return null
      const image = node.getImage()
      return {
        type: 'image', url: image.markdownSrc, alt: image.altText,
        title: document.preserveImageIdentity ? `${OCCURRENCE_MARKER}${image.id}` : null,
      }
    },
  }
  const placeholderExportRule: MdastExportRule = {
    type: 'image-upload-placeholder',
    $export: (node) => $isImageUploadPlaceholderNode(node) ? [] : null,
  }

  return configExtension(MdastExtension, {
    importRules: [imageImportRule, taskItemImportRule],
    exportRules: [taskCheckboxExportRule, imageExportRule, placeholderExportRule],
  })
}

function getDownloadFilename(documentKey: string): string {
  return documentKey.replaceAll('\\', '/').split('/').at(-1) || 'document.md'
}

export const MarkdownService = {
  createExtension: createMarkdownExtension,

  importDocument(editor: LexicalEditor, document: MarkdownDocument, markdown = document.markdown): Promise<void> {
    importedImageIds.get(document)?.clear()
    return new Promise((resolve, reject) => {
      try {
        editor.update(() => {
          $convertFromMarkdownString(markdown)
          if ($getRoot().getChildrenSize() === 0 && markdown.trim()) {
            throw new Error(`Markdown import produced no content for ${document.key}`)
          }
        }, { discrete: true, tag: HISTORY_MERGE_TAG, onUpdate: resolve })
      } catch (error) {
        reject(error)
      }
    })
  },

  serializeEditorState(editor: LexicalEditor, editorState: EditorState = editor.getEditorState()): string {
    return editorState.read(() => $convertToMarkdownString(), { editor })
  },

  exportDocument(editor: LexicalEditor): string {
    return this.serializeEditorState(editor)
  },

  downloadDocument(editor: LexicalEditor, document: MarkdownDocument): string {
    const markdown = this.exportDocument(editor)
    const filename = getDownloadFilename(document.key)
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
    const link = window.document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    return filename
  },

  getDownloadFilename,
}
