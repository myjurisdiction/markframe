import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildEditorFromExtensions } from '@lexical/extension'
import { fixtureDocuments } from '../src/fixtures/discoverFixtures'
import { createEditorExtension } from '../src/editor/editorExtensions'
import { DocumentDraftService } from '../src/services/DocumentDraftService'
import { MarkdownService } from '../src/services/MarkdownService'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('per-document Markdown drafts', () => {
  it('keeps edits isolated and available when switching between documents', () => {
    const [first, second, third] = fixtureDocuments
    let drafts = {}
    const firstEdit = `${first.markdown}\n\nSession edit.`
    drafts = DocumentDraftService.update(drafts, first, firstEdit)

    expect(DocumentDraftService.getMarkdown(second, drafts)).toBe(second.markdown)
    expect(DocumentDraftService.getMarkdown(third, drafts)).toBe(third.markdown)
    expect(DocumentDraftService.getMarkdown(first, drafts)).toBe(firstEdit)
    expect(DocumentDraftService.isDirty(first, drafts)).toBe(true)
    expect(DocumentDraftService.isDirty(second, drafts)).toBe(false)

    drafts = DocumentDraftService.update(drafts, first, first.markdown)
    expect(DocumentDraftService.isDirty(first, drafts)).toBe(false)
  })

  it('downloads current Markdown as the original document filename', async () => {
    const document = fixtureDocuments[2]
    const editor = buildEditorFromExtensions(createEditorExtension(document))
    await MarkdownService.importDocument(editor, document)
    const anchor = { href: '', download: '', click: vi.fn() }
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:markdown-download')
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const windowStub = {
      document: { createElement: vi.fn(() => anchor) },
      setTimeout: vi.fn((callback: () => void) => { callback(); return 1 }),
    }
    vi.stubGlobal('window', windowStub)

    const filename = MarkdownService.downloadDocument(editor, document)

    expect(filename).toBe('document.md')
    expect(anchor.download).toBe('document.md')
    expect(anchor.href).toBe('blob:markdown-download')
    expect(anchor.click).toHaveBeenCalledOnce()
    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:markdown-download')
    const downloadedBlob = createObjectURL.mock.calls[0][0] as Blob
    const downloadedMarkdown = await downloadedBlob.text()
    expect(downloadedMarkdown).toContain('./images/checkout-fullpage-tall.png')
    expect(downloadedMarkdown).not.toContain(document.images[0].displayUrl)
  })
})
