import { VersionHistory, type OnRestored } from './VersionHistory'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  $getSelection,
  COMMAND_PRIORITY_HIGH,
  PASTE_COMMAND,
  type BaseSelection,
} from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { DRAG_DROP_PASTE } from '@lexical/rich-text'
import type { MarkdownDocument } from '../fixtures/fixtureTypes'
import { insertImageFiles } from '../services/ImageIngestionService'
import { ExportHistory, usePdfExports } from './PdfExports'
import { SCREENSHOT_EDITS_SAVED_EVENT } from '../screenshot/screenshotEvents'
import { MarkdownService } from '../services/MarkdownService'

type Props = {
  document: MarkdownDocument
  isDirty: boolean
  saveStatus: 'saved' | 'saving' | 'error'
  uploadErrors: string[]
  onUploadError: (message: string) => void
  onUploadStart: () => void
  onRestored: OnRestored
  children: React.ReactNode
}

export function ImageInsertionPlugin({ document, isDirty, saveStatus, uploadErrors, onUploadError, onUploadStart, onRestored, children }: Props) {
  const [editor] = useLexicalComposerContext()
  const [uploadCount, setUploadCount] = useState(0)
  const [imageNotice, setImageNotice] = useState('')
  useEffect(() => {
    let timer: number
    const saved = () => {
      setImageNotice('Screenshot saved')
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setImageNotice(''), 3500)
    }
    window.addEventListener(SCREENSHOT_EDITS_SAVED_EVENT, saved)
    return () => {
      window.removeEventListener(SCREENSHOT_EDITS_SAVED_EVENT, saved)
      window.clearTimeout(timer)
    }
  }, [])
  const fileInput = useRef<HTMLInputElement>(null)
  const pendingSelection = useRef<BaseSelection | null>(null)
  const active = useRef(true)
  const documentId = document.id

  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [documentId])

  const pdf = usePdfExports(documentId, document.revision, isDirty || uploadCount > 0)

  const ingest = useCallback((files: File[], selection: BaseSelection | null) => {
    onUploadStart()
    if (!documentId) {
      onUploadError('Save this document before inserting images.')
      return
    }
    void insertImageFiles(editor, documentId, files, {
      selection,
      isDocumentActive: () => active.current,
      onStarted: (count) => setUploadCount((current) => current + count),
      onSettled: (count) => setUploadCount((current) => Math.max(0, current - count)),
      onError: onUploadError,
    })
  }, [documentId, editor, onUploadError, onUploadStart])

  const openFilePicker = useCallback(() => {
    editor.getEditorState().read(() => {
      const selection = $getSelection()
      pendingSelection.current = selection?.clone() ?? null
    }, { editor })
    fileInput.current?.click()
  }, [editor])

  const onFileChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    const selection = pendingSelection.current
    pendingSelection.current = null
    if (files.length) ingest(files, selection)
  }, [ingest])

  useEffect(() => {
    const unregisterCommands = [
      editor.registerCommand(PASTE_COMMAND, (event) => {
        if (!('clipboardData' in event) || !event.clipboardData) return false
        const clipboard = event.clipboardData
        const imageFiles = getClipboardImageFiles(clipboard)
        if (imageFiles.length === 0 || clipboardHasNonImageText(clipboard, imageFiles)) return false
        event.preventDefault()
        const selection = $getSelection()?.clone() ?? null
        queueMicrotask(() => ingest(imageFiles, selection))
        return true
      }, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(DRAG_DROP_PASTE, (files) => {
        if (files.length === 0) return false
        const selection = $getSelection()?.clone() ?? null
        queueMicrotask(() => ingest(files, selection))
        return true
      }, COMMAND_PRIORITY_HIGH),
    ]

    const unregisterRoot = editor.registerRootListener((root, previousRoot) => {
      previousRoot?.removeEventListener('dragover', handleDragOver)
      previousRoot?.removeEventListener('dragleave', handleDragLeave)
      previousRoot?.removeEventListener('drop', handleDrop)
      root?.addEventListener('dragover', handleDragOver)
      root?.addEventListener('dragleave', handleDragLeave)
      root?.addEventListener('drop', handleDrop)
    })
    const preventImageNavigation = (event: DragEvent) => {
      if (hasImageFile(event.dataTransfer)) event.preventDefault()
    }
    window.addEventListener('dragover', preventImageNavigation, true)
    window.addEventListener('drop', preventImageNavigation, true)
    function handleDragOver(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      editor.getRootElement()?.classList.add('image-drop-target')
    }
    function handleDragLeave(event: DragEvent) {
      const root = editor.getRootElement()
      if (!root || (event.relatedTarget instanceof Node && root.contains(event.relatedTarget))) return
      root.classList.remove('image-drop-target')
    }
    function handleDrop() {
      editor.getRootElement()?.classList.remove('image-drop-target')
    }
    return () => {
      unregisterCommands.forEach((unregister) => unregister())
      unregisterRoot()
      window.removeEventListener('dragover', preventImageNavigation, true)
      window.removeEventListener('drop', preventImageNavigation, true)
      editor.getRootElement()?.classList.remove('image-drop-target')
    }
  }, [editor, ingest])

  return (
    <>
      <div className="editor-frame">
        <div className="editor-toolbar" aria-label="Markdown editor actions">
          <div className="editor-actions">
            <button className="insert-image-button" onMouseDown={(event) => event.preventDefault()} onClick={openFilePicker} type="button">
              Insert image
            </button>
            {documentId && document.revision && <VersionHistory id={documentId} revision={document.revision} dirty={isDirty}
              failed={saveStatus==='error'} uploading={uploadCount>0} onRestored={onRestored} />}
            <button className="insert-image-button markdown-download" onClick={() => MarkdownService.downloadDocument(editor, document)} type="button">
              Download Markdown
            </button>
            <button className="download-button" disabled={pdf.disabled}
              title={pdf.disabled ? 'PDF available after uploads and saving finish' : 'Download saved revision'}
              onClick={pdf.submit} type="button">
              {pdf.submitting ? 'Submitting…' : 'Export PDF'}
            </button>
          </div>
          <input
            ref={fileInput}
            accept="image/png,image/jpeg,.png,.jpg,.jpeg"
            aria-label="Choose images to insert"
            className="visually-hidden-file-input"
            multiple
            onChange={onFileChange}
            tabIndex={-1}
            type="file"
          />
        </div>
        {(uploadCount > 0 || imageNotice) && <div className="image-notice" role="status">
          {uploadCount > 0 ? `Uploading ${uploadCount} image${uploadCount === 1 ? '' : 's'}…` : imageNotice}
        </div>}
        <ExportHistory {...pdf} />
        <div className="editor-surface">{children}</div>
      </div>
      {uploadErrors.length > 0 ? (
        <div className="upload-errors" aria-label="Image upload errors">
          {uploadErrors.map((error, index) => <p key={`${index}-${error}`} role="alert">{error}</p>)}
        </div>
      ) : null}
    </>
  )
}

export function getClipboardImageFiles(clipboard: Pick<DataTransfer, 'items' | 'files'>): File[] {
  const itemFiles = Array.from(clipboard.items)
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null)
  if (itemFiles.length > 0) return itemFiles
  return Array.from(clipboard.files).filter((file) => file.type.startsWith('image/'))
}

export function clipboardHasNonImageText(
  clipboard: Pick<DataTransfer, 'getData' | 'types'>,
  files: File[],
): boolean {
  if (clipboard.types.includes('application/x-lexical-editor')) return true
  const plain = clipboard.getData('text/plain').trim()
  const onlyFilename = files.some((file) => plain === file.name || plain === file.name.replace(/\.[^.]+$/, ''))
  if (plain && !onlyFilename) return true
  const html = clipboard.getData('text/html')
  const readableHtml = html
    .replace(/<img\b[^>]*>/gi, '')
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ')
    .trim()
  return Boolean(readableHtml)
}

function hasImageFile(transfer: DataTransfer | null): boolean {
  if (!transfer) return false
  const isImage = (type: string, filename: string) =>
    type.toLowerCase().startsWith('image/') || /\.(png|jpe?g)$/i.test(filename)
  return Array.from(transfer.files).some((file) => isImage(file.type, file.name)) ||
    Array.from(transfer.items).some((item) => item.kind === 'file' && isImage(item.type, ''))
}

