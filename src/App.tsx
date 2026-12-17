import { useCallback, useState } from 'react'
import { fixtureDocuments } from './fixtures/discoverFixtures'
import { MarkdownEditor } from './editor/MarkdownEditor'
import { DocumentDraftService, type DocumentDrafts } from './services/DocumentDraftService'

export default function App() {
  const [selectedKey, setSelectedKey] = useState(fixtureDocuments[0]?.key ?? '')
  const [drafts, setDrafts] = useState<DocumentDrafts>({})
  const selectedDocument = fixtureDocuments.find(({ key }) => key === selectedKey)
  const updateDraft = useCallback((documentKey: string, markdown: string) => {
    const document = fixtureDocuments.find(({ key }) => key === documentKey)
    if (document) setDrafts((current) => DocumentDraftService.update(current, document, markdown))
  }, [])

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true">M</div>
        <div>
          <p className="eyebrow">MARKFRAME · EDITOR POC</p>
          <h1>Fixture workspace</h1>
        </div>
        <span className="stage-badge">Milestone 3</span>
      </header>

      <section className="workspace-card" aria-labelledby="fixture-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">REFERENCE DOCUMENTS</p>
            <h2 id="fixture-heading">Choose a sample</h2>
          </div>
          <span className="count-pill">{fixtureDocuments.length} discovered</span>
        </div>

        {fixtureDocuments.length === 0 ? (
          <p className="empty-state">No Markdown fixtures were found.</p>
        ) : (
          <div className="document-layout">
            <nav className="document-list" aria-label="Sample documents">
              {fixtureDocuments.map((document) => (
                <button
                  aria-current={document.key === selectedKey ? 'page' : undefined}
                  className={`document-option${document.key === selectedKey ? ' is-selected' : ''}`}
                  key={document.key}
                  onClick={() => setSelectedKey(document.key)}
                  type="button"
                >
                  <span className="document-icon" aria-hidden="true">MD</span>
                  <span className="document-option-copy">
                    <span className="document-title">{document.title}</span>
                  <span className="document-meta">
                    {DocumentDraftService.isDirty(document, drafts) ? 'Unsaved changes · ' : ''}
                    {document.images.length} images
                  </span>
                  </span>
                  <span className="chevron" aria-hidden="true">›</span>
                </button>
              ))}
            </nav>

            {selectedDocument && (
              <section className="detail-panel" aria-label="Selected Markdown document">
                <div className="detail-heading">
                  <div>
                    <p className="eyebrow">SELECTED FIXTURE</p>
                    <h3>{selectedDocument.title}</h3>
                  </div>
                  <span className="resolved-badge">Assets resolved</span>
                </div>
                <p className="file-key">{selectedDocument.key}</p>
                <MarkdownEditor
                  key={selectedDocument.key}
                  document={selectedDocument}
                  markdown={DocumentDraftService.getMarkdown(selectedDocument, drafts)}
                  isDirty={DocumentDraftService.isDirty(selectedDocument, drafts)}
                  onMarkdownChange={(markdown) => updateDraft(selectedDocument.key, markdown)}
                />
              </section>
            )}
          </div>
        )}
      </section>
      <footer className="workspace-footer">
        Original fixtures are read-only. Unsaved edits are kept per document for this session; downloading creates a separate Markdown file.
      </footer>
    </main>
  )
}
