import type Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { mkdir, open, realpath, unlink } from 'node:fs/promises'
import { basename, extname, relative, resolve, sep } from 'node:path'
import { imageSize } from 'image-size'
import { ApiError } from './DocumentService'

export type UploadedImage = {
  id: string
  occurrenceId: string
  assetId: string
  markdownSrc: string
  displayUrl: string
  altText: string
  width: number
  height: number
  mimeType: 'image/png' | 'image/jpeg'
}

type StoredAsset = { storage_name: string; mime_type: string }

export class AssetService {
  constructor(
    private readonly db: Database.Database,
    private readonly storageDirectory: string,
  ) {}

  async createUploadedImage(documentId: string, filename: string, content: Buffer): Promise<UploadedImage> {
    const doc = this.db.prepare('SELECT id FROM documents WHERE id = ?').get(documentId)
    if (!doc) throw new ApiError(404, 'document_not_found', 'Document was not found.')

    let info: ReturnType<typeof imageSize>
    try {
      info = imageSize(content)
    } catch {
      throw new ApiError(415, 'invalid_image_content', 'The uploaded file is not a readable PNG or JPEG image.')
    }
    if (info.type !== 'png' && info.type !== 'jpg') {
      throw new ApiError(415, 'unsupported_image_type', 'Only PNG and JPEG images are supported.')
    }
    if (!Number.isSafeInteger(info.width) || !Number.isSafeInteger(info.height) || info.width < 1 || info.height < 1) {
      throw new ApiError(415, 'invalid_image_dimensions', 'The uploaded image has invalid dimensions.')
    }

    if (info.width > 16384 || info.height > 16384 || info.width * info.height > 32000000) {
      throw new ApiError(413, 'image_dimensions_exceeded', 'Use an image up to 32 megapixels and 16,384 pixels per side.')
    }

    const mimeType = info.type === 'png' ? 'image/png' : 'image/jpeg'
    const extension = info.type === 'png' ? '.png' : '.jpg'
    const safeOriginalName = sanitizeOriginalName(filename, extension)
    const altText = basename(safeOriginalName, extname(safeOriginalName)).replaceAll(/[\[\]\\]/g, ' ').trim() || 'Uploaded image'
    const assetsDirectory = resolve(this.storageDirectory, 'assets')
    await mkdir(assetsDirectory, { recursive: true })

    let assetId = ''
    let occurrenceId = ''
    let storageName = ''
    let storagePath = ''
    let fileCreated = false
    const now = new Date().toISOString()

    for (let attempt = 0; attempt < 3; attempt += 1) {
      assetId = randomUUID()
      occurrenceId = randomUUID()
      storageName = `${assetId}${extension}`
      storagePath = resolve(assetsDirectory, storageName)
      const rel = relative(assetsDirectory, storagePath)
      if (rel === '..' || rel.startsWith(`..${sep}`)) throw new ApiError(500, 'asset_storage_error', 'Unable to create image storage path.')
      try {
        const handle = await open(storagePath, 'wx', 0o600)
        fileCreated = true
        try {
          await handle.writeFile(content)
          await handle.sync()
        } finally {
          await handle.close()
        }
        break
      } catch (error) {
        if (fileCreated) await unlink(storagePath).catch(() => undefined)
        fileCreated = false
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || attempt === 2) {
          throw new ApiError(500, 'asset_storage_error', 'Unable to store the uploaded image.')
        }
      }
    }

    try {
      const transaction = this.db.transaction(() => {
        this.db.prepare(`INSERT INTO image_assets
          (id, fixture_key, storage_name, original_name, mime_type, byte_size, width, height, created_at)
          VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`)
          .run(assetId, storageName, safeOriginalName, mimeType, content.byteLength, info.width, info.height, now)
        const markdownSrc = `./images/${assetId}${extension}`
        this.db.prepare(`INSERT INTO document_image_occurrences
          (id, document_id, asset_id, markdown_src, alt_text) VALUES (?, ?, ?, ?, ?)`)
          .run(occurrenceId, documentId, assetId, markdownSrc, altText)
      })
      transaction()
    } catch {
      if (fileCreated) await unlink(storagePath).catch(() => undefined)
      throw new ApiError(500, 'asset_persistence_error', 'Unable to register the uploaded image.')
    }

    return {
      id: occurrenceId,
      occurrenceId,
      assetId,
      markdownSrc: `./images/${assetId}${extension}`,
      displayUrl: `/api/assets/${assetId}`,
      altText,
      width: info.width,
      height: info.height,
      mimeType,
    }
  }

  getAsset(id: string): StoredAsset | undefined {
    return this.db.prepare('SELECT storage_name, mime_type FROM image_assets WHERE id = ?').get(id) as StoredAsset | undefined
  }

  async getAssetPath(id: string): Promise<{ path: string; mimeType: string }> {
    const asset = this.getAsset(id)
    if (!asset) throw new ApiError(404, 'asset_not_found', 'Image asset was not found.')
    return this.resolveStoredAsset(asset)
  }

  async resolveStoredAsset(asset: StoredAsset) {
    try {
      const root = await realpath(resolve(this.storageDirectory, 'assets'))
      const path = await realpath(resolve(root, asset.storage_name))
      const rel = relative(root, path)
      if (rel === '..' || rel.startsWith(`..${sep}`) || resolve(path) === root) {
        throw new ApiError(404, 'asset_not_found', 'Image asset was not found.')
      }
      return { path, mimeType: asset.mime_type }
    } catch (error) {
      if (error instanceof ApiError) throw error
      throw new ApiError(404, 'asset_not_found', 'Image asset was not found.')
    }
  }

  discardUnreferencedOccurrence(documentId: string, occurrenceId: string): void {
    const occurrence = this.db.prepare(`SELECT id FROM document_image_occurrences
      WHERE id = ? AND document_id = ?`).get(occurrenceId, documentId)
    if (!occurrence) return
    const document = this.db.prepare('SELECT markdown FROM documents WHERE id = ?').get(documentId) as { markdown: string } | undefined
    if (!document) throw new ApiError(404, 'document_not_found', 'Document was not found.')
    if (document.markdown.includes(`markframe-occurrence:${occurrenceId}`)) {
      throw new ApiError(409, 'image_occurrence_in_use', 'This image occurrence is already part of the saved document.')
    }
    this.db.prepare('DELETE FROM document_image_occurrences WHERE id = ? AND document_id = ?').run(occurrenceId, documentId)
  }
}

function sanitizeOriginalName(filename: string, extension: string): string {
  const leaf = filename.replaceAll('\\', '/').split('/').at(-1) ?? ''
  const safe = leaf.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 180)
  const originalExtension = extname(safe).toLowerCase()
  const stem = (originalExtension ? safe.slice(0, -originalExtension.length) : safe)
    .replace(/[. ]+$/g, '')
    .trim()
  return `${stem || 'pasted-image'}${extension}`
}
