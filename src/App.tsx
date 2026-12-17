import { useState } from 'react'
import { fixtureDocuments } from './fixtures/discoverFixtures'

export default function App() {
  const [selectedKey, setSelectedKey] = useState(fixtureDocuments[0]?.key ?? '')
  const selectedDocument = fixtureDocuments.find(({ key }) => key === selectedKey)

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true">M</div>
        <div>
          <p className="eyebrow">MARKFRAME · EDITOR POC</p>
          <h1>Fixture workspace</h1>
        </div>
        <span className="stage-badge">Milestone 1</span>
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
                    <span className="document-meta">{document.images.length} images</span>
                  </span>
                  <span className="chevron" aria-hidden="true">›</span>
                </button>
              ))}
            </nav>

            {selectedDocument && (
              <section className="detail-panel" aria-label="Selected document assets">
                <div className="detail-heading">
                  <div>
                    <p className="eyebrow">SELECTED FIXTURE</p>
                    <h3>{selectedDocument.title}</h3>
                  </div>
                  <span className="resolved-badge">Assets resolved</span>
                </div>
                <p className="file-key">{selectedDocument.key}</p>
                <div className="image-grid">
                  {selectedDocument.images.map((image) => (
                    <figure className="image-card" key={image.id}>
                      <img alt={image.altText} src={image.displayUrl} />
                      <figcaption>
                        <span>{image.markdownSrc}</span>
                        <span className="asset-check" aria-label="Resolved">✓</span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </section>
      <footer className="workspace-footer">Original fixture files are read-only.</footer>
    </main>
  )
}
