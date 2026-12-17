import { useCallback, useEffect, useRef, useState } from 'react'
import type { PersistedDocument } from './services/DocumentApi'
import { DocumentApi } from './services/DocumentApi'
import { MarkdownEditor } from './editor/MarkdownEditor'

type SaveStatus = 'saved' | 'saving' | 'error'

export default function App() {
  const [documents, setDocuments] = useState<PersistedDocument[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [saveStatuses, setSaveStatuses] = useState<Record<string, SaveStatus>>({})
  const [uploadErrors, setUploadErrors] = useState<Record<string, string[]>>({})
  const [selectedId, setSelectedId] = useState('')
  const [restored,setRestored]=useState<{id:string;revision:number;notice:string}>()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const inFlight = useRef(new Set<string>())
  const blocked = useRef(new Set<string>())
  const selectedDocument = documents.find((document) => document.id === selectedId)
  const selectedMarkdown = selectedDocument ? (drafts[selectedId] ?? selectedDocument.markdown) : ''
  const selectedIsDirty = Boolean(selectedDocument && drafts[selectedId] !== undefined)

  useEffect(() => {
    let active = true
    void DocumentApi.list()
      .then(async (summaries) => Promise.all(summaries.map(({ id }) => DocumentApi.get(id))))
      .then((loadedDocuments) => {
        if (!active) return
        setDocuments(loadedDocuments)
        setSelectedId(loadedDocuments[0]?.id ?? '')
        setLoadError(null)
      })
      .catch((error: unknown) => setLoadError(error instanceof Error ? error.message : 'Unable to load documents.'))
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const timers: number[] = []
    for (const document of documents) {
      const markdown = drafts[document.id]
      if (markdown === undefined || markdown === document.markdown || inFlight.current.has(document.id) || blocked.current.has(document.id)) continue
      const timer = window.setTimeout(() => {
        inFlight.current.add(document.id)
        setSaveStatuses((current) => ({ ...current, [document.id]: 'saving' }))
        void DocumentApi.save(document.id, document.revision, markdown)
          .then((saved) => {
            setDocuments((current) => current.map((item) => item.id === saved.id ? saved : item))
            setDrafts((current) => {
              if (current[saved.id] !== markdown) return current
              const next = { ...current }
              delete next[saved.id]
              return next
            })
            setSaveStatuses((current) => ({ ...current, [saved.id]: 'saved' }))
          })
          .catch((error: unknown) => {
            blocked.current.add(document.id)
            setSaveStatuses((current) => ({ ...current, [document.id]: 'error' }))
            console.error('Markdown autosave failed; the local draft is retained.', error)
          })
          .finally(() => { inFlight.current.delete(document.id) })
      }, 650)
      timers.push(timer)
    }
    return () => timers.forEach(window.clearTimeout)
  }, [documents, drafts])

  useEffect(() => {
    const hasUnsavedDraft = () => Object.keys(drafts).length > 0 || inFlight.current.size > 0
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedDraft()) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [drafts])

  const updateMarkdown = useCallback((id: string, markdown: string) => {
    blocked.current.delete(id)
    setDrafts((current) => {
      const document = documents.find((item) => item.id === id)
      if (!document) return current
      if (markdown === document.markdown && !inFlight.current.has(id)) {
        const next = { ...current }
        delete next[id]
        return next
      }
      return { ...current, [id]: markdown }
    })
    setSaveStatuses((current) => ({ ...current, [id]: 'saving' }))
  }, [documents])

  const reportUploadError = useCallback((id: string, message: string) => {
    setUploadErrors((current) => ({ ...current, [id]: [...(current[id] ?? []).slice(-2), message] }))
  }, [])

  const clearUploadErrors = useCallback((id: string) => {
    setUploadErrors((current) => {
      if (!current[id]) return current
      const next = { ...current }
      delete next[id]
      return next
    })
  }, [])

  const statusLabel = selectedIsDirty
    ? saveStatuses[selectedId] === 'error' ? 'Save failed · draft retained' : 'Saving changes…'
    : saveStatuses[selectedId] === 'saved' ? 'All changes saved' : 'Saved'

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true">M</div>
        <h1>Markframe</h1>
        <span className="workspace-name">Local workspace</span>
      </header>

      <section className="workspace-card" aria-label="Document workspace">
        {loading ? <p className="empty-state" role="status">Loading documents…</p> : null}
        {loadError ? <p className="empty-state editor-error" role="alert">Could not load documents. Check that the local server is running. <button type="button" className="insert-image-button" onClick={() => window.location.reload()}>Retry</button></p> : null}
        {!loading && !loadError && documents.length === 0 ? <p className="empty-state">No documents found. Check the sample folder and restart the local server.</p> : null}
        {!loading && !loadError && documents.length > 0 ? (
          <div className="document-layout">
            <nav className="document-list" aria-label="Documents">
              <div className="library-heading"><h2>Documents</h2><span>{documents.length}</span></div>
              {documents.map((document) => {
                const dirty = drafts[document.id] !== undefined
                const status = saveStatuses[document.id]
                return (
                  <button
                    title={document.title}
                    aria-current={document.id === selectedId ? 'page' : undefined}
                    className={`document-option${document.id === selectedId ? ' is-selected' : ''}`}
                    key={document.id}
                    onClick={() => setSelectedId(document.id)}
                    type="button"
                  >
                    <svg className="document-icon" width="18" height="20" viewBox="0 0 20 22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M4 1h8l5 5v15H3V1zM12 1v6h5M6 11h8M6 15h6"/></svg>
                    <span className="document-option-copy">
                      <span className="document-title">{document.title}</span>
                      <span className="document-meta">{dirty ? status === 'error' ? 'Save failed · local draft' : 'Saving…' : `Revision ${document.revision}`}</span>
                    </span>
                    <span className="chevron" aria-hidden="true">›</span>
                  </button>
                )
              })}
            </nav>

            {selectedDocument ? (
              <section className="detail-panel" aria-label="Selected Markdown document">
                <div className="detail-heading">
                  <div>
                    <p className="eyebrow">REVISION {selectedDocument.revision}</p>
                    <h3>{selectedDocument.title}</h3>
                  </div>
                  <span className={`resolved-badge${saveStatuses[selectedId] === 'error' ? ' save-error' : ''}`} role="status">{statusLabel}</span>
                </div>
                {selectedIsDirty && saveStatuses[selectedId] === 'error' &&
                  <p className="editor-error" role="alert">This draft is only in this tab. Check the server and edit to retry, or download Markdown before reloading.</p>}
                {restored?.id===selectedId && restored.revision===selectedDocument.revision && !selectedIsDirty &&
                  <span className="restore-notice" role="status">{restored.notice}</span>}
                <MarkdownEditor
                  key={selectedDocument.id+'-'+(restored?.id===selectedId?restored.revision:0)}
                  onRestored={(updated,notice)=>{
                    setDocuments(current=>current.map(item=>item.id===updated.id?updated:item))
                    setRestored({id:updated.id,revision:updated.revision,notice})
                    clearUploadErrors(updated.id)
                  }}
                  document={selectedDocument}
                  markdown={selectedMarkdown}
                  isDirty={selectedIsDirty}
                  saveStatus={saveStatuses[selectedId] ?? 'saved'}
                  uploadErrors={uploadErrors[selectedId] ?? []}
                  onUploadError={(message) => reportUploadError(selectedId, message)}
                  onUploadStart={() => clearUploadErrors(selectedId)}
                  onMarkdownChange={(markdown) => updateMarkdown(selectedDocument.id, markdown)}
                />
              </section>
            ) : null}
          </div>
        ) : null}
      </section>
      <footer className="workspace-footer">
        Changes autosave locally. Use Save Version for checkpoints. Select any screenshot to edit it.
      </footer>
    </main>
  )
}
