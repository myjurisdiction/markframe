import { useEffect, useRef, useState } from 'react'
import type { VersionDetail, VersionInfo, VersionList } from '../../shared/versions'
import { DocumentApi, type PersistedDocument } from '../services/DocumentApi'
import { renderScreenshot } from '../screenshot/ScreenshotRenderer'

export type OnRestored = (document: PersistedDocument, notice: string) => void

const message = (error: unknown) => (error instanceof Error ? error.message : 'Could not load version history.')

function Preview({ detail }: { detail: VersionDetail }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = host.current!
    let active = true
    const urls: string[] = []
    // The server emits sanitized semantic HTML without raw Markdown HTML or
    // source URLs. Only attach pixels from this checkpoint, never live edits.
    const preview = new DOMParser().parseFromString(detail.html, 'text/html')
    preview.querySelectorAll('a').forEach((link) => link.removeAttribute('href'))
    preview.querySelectorAll('input').forEach((input) => (input.disabled = true))
    const images = Array.from(preview.images)
    root.replaceChildren(...Array.from(preview.body.childNodes))
    root.scrollTop = 0
    async function paint() {
      for (const [index, element] of images.entries()) {
        if (!active) return
        const image = detail.snapshot.images[index]
        try {
          if (image.edit.crop || image.edit.annotations.length) {
            const blob = await renderScreenshot(image.displayUrl, image.edit, { maxWidth: 900, maxHeight: 1600 })
            if (!active) return
            const url = URL.createObjectURL(blob)
            urls.push(url)
            element.src = url
          } else element.src = image.displayUrl
          await element.decode()
        } catch {
          if (active) element.replaceWith('Unable to preview this image.')
        }
      }
    }
    void paint()
    return () => {
      active = false
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [detail])
  return <div className="version-preview" ref={host} aria-label="Read-only preview" />
}

function label(version: VersionInfo, versions: VersionInfo[]) {
  if (version.versionType === 'manual') return 'Manual'
  if (version.versionType === 'safety_checkpoint') return 'Safety checkpoint'
  return 'Restored from Version ' + versions.find((v) => v.id === version.restoredFromVersionId)?.number
}

type Props = {
  id: string
  revision: number
  dirty: boolean
  failed: boolean
  uploading: boolean
  onRestored: OnRestored
}

export function VersionHistory({ id, revision, dirty, failed, uploading, onRestored }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState<'save' | 'history' | null>(null)
  const [description, setDescription] = useState('')
  const [history, setHistory] = useState<VersionList>()
  const [selected, setSelected] = useState('')
  const [detail, setDetail] = useState<VersionDetail>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  function open(next: 'save' | 'history') {
    setNotice('')
    setError('')
    setDescription('')
    setHistory(undefined)
    setDetail(undefined)
    setSelected('')
    setMode(next)
    dialog.current?.showModal()
  }
  function close() {
    dialog.current?.close()
    setMode(null)
    setDetail(undefined)
  }

  useEffect(() => {
    if (mode !== 'history' || dirty) return
    let active = true
    void DocumentApi.versions(id)
      .then((result) => {
        if (!active) return
        if (result.revision !== revision) throw new Error('The saved revision changed. Reload before restoring.')
        setHistory(result)
        setSelected(result.versions[0]?.id ?? '')
      })
      .catch((cause) => {
        if (active) setError(message(cause))
      })
    return () => {
      active = false
    }
  }, [mode, id, revision, dirty])

  useEffect(() => {
    if (!selected || mode !== 'history') return
    let active = true
    void DocumentApi.version(id, selected)
      .then((data) => {
        if (active) setDetail(data)
      })
      .catch((cause) => {
        if (active) setError(message(cause))
      })
    return () => {
      active = false
    }
  }, [mode, id, selected])

  async function save() {
    if (busy || dirty) return
    setBusy(true)
    setError('')
    try {
      const result = await DocumentApi.saveVersion(id, revision, description)
      setNotice(
        result.created
          ? `Version ${result.version.number} saved`
          : `Already saved as Version ${result.version.number}`,
      )
      close()
    } catch (cause) {
      setError(message(cause))
    } finally {
      setBusy(false)
    }
  }

  async function restore() {
    if (busy || dirty || !history || !detail || detail.version.id !== selected) return
    if (
      !window.confirm(
        `Replace the current text and screenshots with Version ${detail.version.number}? All versions will remain available. If your latest changes are not in history, a safety checkpoint will be saved first.`,
      )
    )
      return
    setBusy(true)
    setError('')
    try {
      const result = await DocumentApi.restoreVersion(id, selected, revision, history.currentHash)
      close()
      onRestored(
        { ...result.document, preserveImageIdentity: true },
        `Restored Version ${detail.version.number} as Version ${result.version.number}.` +
          (result.safety ? ` Safety checkpoint saved as Version ${result.safety.number}.` : ''),
      )
    } catch (cause) {
      setError(message(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="insert-image-button" disabled={uploading} onClick={() => open('save')}>
        Save Version
      </button>
      <button type="button" className="insert-image-button" disabled={uploading} onClick={() => open('history')}>
        Version History
      </button>
      {notice && <span role="status">{notice}</span>}
      <dialog
        ref={dialog}
        className={'version-dialog ' + (mode === 'history' ? 'wide' : '')}
        aria-label={mode === 'save' ? 'Save Version' : 'Version History'}
        onCancel={(event) => {
          event.preventDefault()
          if (!busy) close()
        }}
      >
        <header>
          <h2>{mode === 'save' ? 'Save Version' : 'Version History'}</h2>
          <button type="button" className="screenshot-close" aria-label="Close" disabled={busy} onClick={close}>
            ×
          </button>
        </header>
        {dirty && (
          <p role="status">
            {failed
              ? 'Autosave failed. Your draft is still in the editor. Resolve the save error before continuing.'
              : 'Waiting for autosave…'}
          </p>
        )}
        {error && (
          <p className="editor-error" role="alert">
            {error}
          </p>
        )}
        {mode === 'save' && (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <label>
              Description (optional)
              <input
                autoFocus
                value={description}
                maxLength={160}
                placeholder="What changed?"
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <p>Save the current text, images and screenshot edits together.</p>
            <button type="submit" className="download-button" disabled={busy || dirty}>
              {busy ? 'Saving…' : 'Save checkpoint'}
            </button>
          </form>
        )}
        {mode === 'history' &&
          !dirty &&
          (!history ? (
            !error && <p>Loading versions…</p>
          ) : !history.versions.length ? (
            <p>No versions yet. Use Save Version to create a checkpoint.</p>
          ) : (
            <>
              <div className="version-body">
                <nav aria-label="Saved versions">
                  {history.versions.map((version) => (
                    <button
                      key={version.id}
                      type="button"
                      disabled={busy}
                      aria-pressed={version.id === selected}
                      onClick={() => {
                        if (version.id !== selected) {
                          setError('')
                          setDetail(undefined)
                          setSelected(version.id)
                        }
                      }}
                    >
                      <strong>
                        Version {version.number}
                        {history.currentVersionId === version.id ? ' · Current' : ''}
                      </strong>
                      {version.description && <span>{version.description}</span>}
                      <span>
                        {label(version, history.versions)} · Revision {version.revision}
                      </span>
                      <time dateTime={version.createdAt}>{new Date(version.createdAt).toLocaleString()}</time>
                    </button>
                  ))}
                </nav>
                {detail ? <Preview detail={detail} /> : !error && <p>Loading preview…</p>}
              </div>
              <footer>
                <span>
                  {detail && `Version ${detail.version.number} · Read only`}
                  {!history.currentVersionId && ' · Current changes will be preserved.'}
                </span>
                <button
                  type="button"
                  className="download-button"
                  disabled={!detail || busy || history.currentVersionId === selected}
                  onClick={restore}
                >
                  {busy ? 'Restoring…' : 'Restore version'}
                </button>
              </footer>
            </>
          ))}
      </dialog>
    </>
  )
}
