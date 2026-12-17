import {
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $insertNodes,
  $setSelection,
  HISTORY_MERGE_TAG,
  type BaseSelection,
  type LexicalEditor,
  type NodeKey,
} from 'lexical'
import { $createImageNode } from '../editor/ImageNode'
import { $createImageUploadPlaceholderNode, $isImageUploadPlaceholderNode, type ImageUploadPlaceholderNode } from '../editor/ImageUploadPlaceholderNode'
import { DocumentApi } from './DocumentApi'

export const MAX_CLIENT_IMAGE_BYTES = 15 * 1024 * 1024

export type ImageIngestionOptions = {
  selection?: BaseSelection | null
  isDocumentActive: () => boolean
  onStarted?: (count: number) => void
  onSettled?: (count: number) => void
  onError?: (message: string) => void
}

type PreparedFile = { file: File; filename: string }

export async function insertImageFiles(
  editor: LexicalEditor,
  documentId: string,
  inputFiles: File[],
  options: ImageIngestionOptions,
): Promise<void> {
  const { files, errors } = prepareFiles(inputFiles)
  errors.forEach((message) => options.onError?.(message))
  if (files.length === 0) return

  const placeholders: ImageUploadPlaceholderNode[] = []
  const keys: NodeKey[] = []
  editor.update(() => {
    if (options.selection) $setSelection(options.selection.clone())
    if (!$getSelection()) $getRoot().selectEnd()
    for (const { filename } of files) {
      const placeholder = $createImageUploadPlaceholderNode(filename)
      placeholders.push(placeholder)
      keys.push(placeholder.getKey())
    }
    $insertNodes(placeholders)
  }, { discrete: true })
  if (options.isDocumentActive()) editor.focus()
  options.onStarted?.(files.length)

  await Promise.all(files.map(async ({ file }, index) => {
    const key = keys[index]!
    try {
      const image = await DocumentApi.uploadImage(documentId, file)
      if (!options.isDocumentActive()) {
        await discardOccurrence(documentId, image.occurrenceId)
        options.onError?.(`${files[index]!.filename}: upload canceled because its document was closed.`)
        return
      }

      let replaced = false
      editor.update(() => {
        const placeholder = $getNodeByKey(key)
        if (!$isImageUploadPlaceholderNode(placeholder)) return
        placeholder.replace($createImageNode({ ...image, documentId }))
        replaced = true
      }, { discrete: true, tag: HISTORY_MERGE_TAG })
      if (!replaced) await discardOccurrence(documentId, image.occurrenceId)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Image upload failed.'
      if (options.isDocumentActive()) {
        editor.update(() => {
          const placeholder = $getNodeByKey(key)
          if ($isImageUploadPlaceholderNode(placeholder)) placeholder.markFailed(message)
        }, { discrete: true })
      }
      options.onError?.(`${files[index]!.filename}: ${message}`)
    }
  }))
  if (options.isDocumentActive()) options.onSettled?.(files.length)
}

function prepareFiles(inputFiles: File[]): { files: PreparedFile[]; errors: string[] } {
  const files: PreparedFile[] = []
  const errors: string[] = []
  inputFiles.forEach((input, index) => {
    const ext = input.name.toLowerCase().split('.').at(-1)
    const mime = input.type.toLowerCase()
    const isPng = mime === 'image/png' || ext === 'png'
    const isJpeg = mime === 'image/jpeg' || mime === 'image/jpg' || ext === 'jpg' || ext === 'jpeg'
    if (!isPng && !isJpeg) {
      errors.push(`${input.name || 'Selected file'}: only PNG and JPEG images are supported.`)
      return
    }
    if (input.size < 1) {
      errors.push(`${input.name || 'Selected image'} is empty.`)
      return
    }
    if (input.size > MAX_CLIENT_IMAGE_BYTES) {
      errors.push(`${input.name || 'Selected image'} exceeds the 15 MB upload limit.`)
      return
    }
    const generatedName = `pasted-image-${index + 1}.${isJpeg ? 'jpg' : 'png'}`
    const filename = !input.name || input.name === 'blob' ? generatedName : input.name
    files.push({
      file: filename === input.name ? input : new File([input], filename, { type: input.type || (isJpeg ? 'image/jpeg' : 'image/png') }),
      filename,
    })
  })
  return { files, errors }
}

async function discardOccurrence(documentId: string, occurrenceId: string): Promise<void> {
  try {
    await DocumentApi.discardUnreferencedOccurrence(documentId, occurrenceId)
  } catch {
    // A concurrent Markdown save may already have removed the unreferenced occurrence.
  }
}
