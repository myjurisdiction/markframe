import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildEditorFromExtensions } from '@lexical/extension'
import { HistoryExtension } from '@lexical/history'
import { $getRoot, $getSelection, $isElementNode, $isRangeSelection, $isTextNode, configExtension, REDO_COMMAND, UNDO_COMMAND, type LexicalNode } from 'lexical'
import { randomUUID } from 'node:crypto'
import { createEditorExtension } from '../src/editor/editorExtensions'
import { $isImageNode } from '../src/editor/ImageNode'
import { $isImageUploadPlaceholderNode } from '../src/editor/ImageUploadPlaceholderNode'
import { DocumentApi, type UploadedImage } from '../src/services/DocumentApi'
import { clipboardHasNonImageText, getClipboardImageFiles } from '../src/editor/ImageInsertionPlugin'
import { insertImageFiles } from '../src/services/ImageIngestionService'
import { MarkdownService } from '../src/services/MarkdownService'

function makeDocument() {
  return {
    id: randomUUID(),
    key: 'runtime/example.md',
    title: 'Runtime example',
    markdown: '# Insertion test\n\nalpha omega',
    images: [],
    preserveImageIdentity: true,
  }
}

async function makeEditor(document: ReturnType<typeof makeDocument>, enableHistory = false) {
  const editor = enableHistory
    ? buildEditorFromExtensions(createEditorExtension(document), configExtension(HistoryExtension, { disabled: false }))
    : buildEditorFromExtensions(createEditorExtension(document))
  await MarkdownService.importDocument(editor, document)
  editor.update(() => {
    const paragraph = $getRoot().getChildren()[1]
    const text = $isElementNode(paragraph) ? paragraph.getFirstChild() : null
    if (!$isTextNode(text)) throw new Error('Test paragraph did not import.')
    text.select(6, 6)
  }, { discrete: true })
  const selection = editor.getEditorState().read(() => $getSelection()?.clone() ?? null, { editor })
  return { editor, selection }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function uploadedImage(filename: string): UploadedImage {
  const assetId = randomUUID()
  const id = randomUUID()
  return {
    id,
    occurrenceId: id,
    assetId,
    markdownSrc: `./images/${assetId}.png`,
    displayUrl: `/api/assets/${assetId}`,
    altText: filename.replace(/\.png$/, ''),
    width: 4,
    height: 3,
    mimeType: 'image/png',
  }
}

function descendants(node: LexicalNode): LexicalNode[] {
  return $isElementNode(node) ? [node, ...node.getChildren().flatMap(descendants)] : [node]
}

afterEach(() => vi.restoreAllMocks())

describe('shared image ingestion', () => {
  it('keeps imported Markdown as the undo baseline after the editor is recreated', async () => {
    const baseDocument = makeDocument()
    const image = uploadedImage('persisted.png')
    const document = {
      ...baseDocument,
      markdown: `${baseDocument.markdown}\n\n![persisted](${image.markdownSrc} "markframe-occurrence:${image.id}")`,
      images: [image],
    }
    const editor = buildEditorFromExtensions(
      createEditorExtension(document),
      configExtension(HistoryExtension, { disabled: false }),
    )

    await MarkdownService.importDocument(editor, document)
    const importedMarkdown = MarkdownService.exportDocument(editor)

    editor.dispatchCommand(UNDO_COMMAND, undefined)

    expect(MarkdownService.exportDocument(editor)).toBe(importedMarkdown)
  })

  it('undoes and redoes an uploaded image as one action without losing its reference', async () => {
    const document = makeDocument()
    const { editor, selection } = await makeEditor(document, true)
    const image = uploadedImage('pasted.png')
    vi.spyOn(DocumentApi, 'uploadImage').mockResolvedValue(image)

    await insertImageFiles(editor, document.id!, [new File(['image'], 'pasted.png', { type: 'image/png' })], {
      selection,
      isDocumentActive: () => true,
    })
    expect(MarkdownService.exportDocument(editor)).toContain(`markframe-occurrence:${image.id}`)

    editor.dispatchCommand(UNDO_COMMAND, undefined)
    await vi.waitFor(() => expect(MarkdownService.exportDocument(editor)).not.toContain(image.markdownSrc))
    expect(MarkdownService.exportDocument(editor)).not.toContain(image.markdownSrc)
    expect(editor.getEditorState().read(() => descendants($getRoot()).some($isImageUploadPlaceholderNode), { editor })).toBe(false)
    expect(editor.getEditorState().read(() => $getRoot().getTextContent(), { editor })).toContain('alpha omega')

    editor.dispatchCommand(REDO_COMMAND, undefined)
    await vi.waitFor(() => expect(MarkdownService.exportDocument(editor)).toContain(`markframe-occurrence:${image.id}`))
    const redoneMarkdown = MarkdownService.exportDocument(editor)
    expect(redoneMarkdown).toContain(`markframe-occurrence:${image.id}`)
    const restoredDocument = { ...document, markdown: redoneMarkdown, images: [image] }
    const restored = buildEditorFromExtensions(createEditorExtension(restoredDocument))
    await MarkdownService.importDocument(restored, restoredDocument)
    expect(restored.getEditorState().read(() => descendants($getRoot()).filter($isImageNode), { editor: restored })).toHaveLength(1)
  })

  it('detects clipboard screenshots but preserves ordinary and rich-text paste payloads', () => {
    const screenshot = new File(['image'], 'screen.png', { type: 'image/png' })
    const imageOnlyClipboard = {
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => screenshot }],
      files: [screenshot],
      types: ['Files'],
      getData: (format: string) => format === 'text/html' ? '<html><body><img src="file://screen.png"></body></html>' : '',
    } as unknown as DataTransfer
    expect(getClipboardImageFiles(imageOnlyClipboard)).toEqual([screenshot])
    expect(clipboardHasNonImageText(imageOnlyClipboard, [screenshot])).toBe(false)

    const richTextClipboard = {
      ...imageOnlyClipboard,
      types: ['Files', 'application/x-lexical-editor'],
      getData: (format: string) => format === 'text/plain' ? 'Selected paragraph' : '<p>Selected paragraph<img src="file://screen.png"></p>',
    } as unknown as DataTransfer
    expect(clipboardHasNonImageText(richTextClipboard, [screenshot])).toBe(true)
    const textClipboard = { items: [], files: [], types: ['text/plain'] } as unknown as DataTransfer
    expect(getClipboardImageFiles(textClipboard)).toHaveLength(0)
  })

  it('anchors multiple uploads at the cursor, allows editing during upload, and preserves order', async () => {
    const document = makeDocument()
    const { editor, selection } = await makeEditor(document)
    const first = deferred<UploadedImage>()
    const second = deferred<UploadedImage>()
    vi.spyOn(DocumentApi, 'uploadImage').mockImplementation((_documentId, file) =>
      file.name === 'first.png' ? first.promise : second.promise)
    const files = [
      new File([new Uint8Array([1])], 'first.png', { type: 'image/png' }),
      new File([new Uint8Array([2])], 'second.png', { type: 'image/png' }),
    ]
    const pending = insertImageFiles(editor, document.id!, files, { selection, isDocumentActive: () => true })
    const placeholderCount = editor.getEditorState().read(() => descendants($getRoot())
      .filter($isImageUploadPlaceholderNode).length, { editor })
    expect(placeholderCount).toBe(2)
    expect(MarkdownService.exportDocument(editor)).not.toContain('markframe-occurrence:')

    editor.update(() => {
      const current = $getSelection()
      if ($isRangeSelection(current)) current.insertText(' edited ')
    }, { discrete: true })
    const firstImage = uploadedImage('first.png')
    const secondImage = uploadedImage('second.png')
    second.resolve(secondImage)
    first.resolve(firstImage)
    await pending

    const markdown = MarkdownService.exportDocument(editor)
    expect(markdown.indexOf('![first]')).toBeLessThan(markdown.indexOf('![second]'))
    expect(markdown.indexOf('![second]')).toBeLessThan(markdown.indexOf('edited'))
    expect(markdown).toContain('alpha ')
    const insertedImages = editor.getEditorState().read(() => descendants($getRoot()).filter($isImageNode), { editor })
    expect(insertedImages).toHaveLength(2)

    const restoredDocument = { ...document, markdown, images: [firstImage, secondImage] }
    const restored = buildEditorFromExtensions(createEditorExtension(restoredDocument))
    await MarkdownService.importDocument(restored, restoredDocument)
    const references = restored.getEditorState().read(() => descendants($getRoot())
      .filter($isImageNode).map((node) => node.getImage().id), { editor: restored })
    expect(references).toEqual([firstImage.id, secondImage.id])
  })

  it('does not insert images into another document when the original editor is closed', async () => {
    const document = makeDocument()
    const { editor, selection } = await makeEditor(document)
    const deferredUpload = deferred<UploadedImage>()
    vi.spyOn(DocumentApi, 'uploadImage').mockReturnValue(deferredUpload.promise)
    const discard = vi.spyOn(DocumentApi, 'discardUnreferencedOccurrence').mockResolvedValue()
    let active = true
    const pending = insertImageFiles(editor, document.id!, [new File(['x'], 'late.png', { type: 'image/png' })], {
      selection,
      isDocumentActive: () => active,
    })
    active = false
    const image = uploadedImage('late.png')
    deferredUpload.resolve(image)
    await pending

    expect(discard).toHaveBeenCalledWith(document.id, image.occurrenceId)
    expect(MarkdownService.exportDocument(editor)).not.toContain(image.occurrenceId)
    expect(editor.getEditorState().read(() => descendants($getRoot()).some($isImageNode), { editor })).toBe(false)
  })

  it('does not restore a placeholder that the user deleted during upload', async () => {
    const document = makeDocument()
    const { editor, selection } = await makeEditor(document)
    const deferredUpload = deferred<UploadedImage>()
    vi.spyOn(DocumentApi, 'uploadImage').mockReturnValue(deferredUpload.promise)
    const discard = vi.spyOn(DocumentApi, 'discardUnreferencedOccurrence').mockResolvedValue()
    const pending = insertImageFiles(editor, document.id!, [new File(['x'], 'removed.png', { type: 'image/png' })], {
      selection,
      isDocumentActive: () => true,
    })
    editor.update(() => {
      const placeholder = descendants($getRoot()).find($isImageUploadPlaceholderNode)
      placeholder?.remove()
    }, { discrete: true })
    const image = uploadedImage('removed.png')
    deferredUpload.resolve(image)
    await pending

    expect(discard).toHaveBeenCalledWith(document.id, image.occurrenceId)
    expect(editor.getEditorState().read(() => descendants($getRoot()).some($isImageNode), { editor })).toBe(false)
  })

  it('rejects unsupported files and leaves failed uploads out of Markdown', async () => {
    const document = makeDocument()
    const { editor, selection } = await makeEditor(document)
    const upload = vi.spyOn(DocumentApi, 'uploadImage').mockRejectedValue(new Error('Network unavailable.'))
    const onError = vi.fn()
    const unsupported = new File(['pdf'], 'notes.pdf', { type: 'application/pdf' })
    await insertImageFiles(editor, document.id!, [unsupported], { selection, isDocumentActive: () => true, onError })
    expect(upload).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('only PNG and JPEG'))

    await insertImageFiles(editor, document.id!, [new File(['x'], 'failed.png', { type: 'image/png' })], {
      selection,
      isDocumentActive: () => true,
      onError,
    })
    const markdown = MarkdownService.exportDocument(editor)
    expect(markdown).not.toContain('./images/')
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('Network unavailable.'))
    const placeholderExists = editor.getEditorState().read(() => descendants($getRoot()).some($isImageUploadPlaceholderNode), { editor })
    expect(placeholderExists).toBe(true)
  })
})
