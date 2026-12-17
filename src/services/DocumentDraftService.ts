import type { FixtureDocument } from '../fixtures/fixtureTypes'

export type DocumentDrafts = Record<string, string>

export const DocumentDraftService = {
  getMarkdown(document: FixtureDocument, drafts: DocumentDrafts): string {
    return drafts[document.key] ?? document.markdown
  },

  isDirty(document: FixtureDocument, drafts: DocumentDrafts): boolean {
    return drafts[document.key] !== undefined && drafts[document.key] !== document.markdown
  },

  update(drafts: DocumentDrafts, document: FixtureDocument, markdown: string): DocumentDrafts {
    if ((drafts[document.key] ?? document.markdown) === markdown) return drafts
    const next = { ...drafts }
    if (markdown === document.markdown) delete next[document.key]
    else next[document.key] = markdown
    return next
  },
}
