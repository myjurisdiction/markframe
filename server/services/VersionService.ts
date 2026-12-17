import type Database from 'better-sqlite3'
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { VersionInfo, VersionList, VersionSnapshot } from '../../shared/versions'
import { renderMarkdown } from '../pdf/markdown'
import { ApiError, DocumentService } from './DocumentService'
import { ImageEditService, validateState } from './ImageEditService'

const fields = `id, number, revision, version_type AS versionType, description,
  restored_from_version_id AS restoredFromVersionId, created_at AS createdAt`
const invalid = () =>
  new ApiError(422, 'invalid_version', 'This version is damaged or uses an unsupported format.')
const conflict = () =>
  new ApiError(409, 'revision_conflict', 'The saved document or screenshots changed. Reload before continuing.')

// Ignore persistence revisions and timestamps. Preserve ordered arrays and stable
// occurrence/annotation identities, sorting object keys for equivalent JSON.
function digest({ document, images }: VersionSnapshot) {
  const content = JSON.stringify({ title: document.title, markdown: document.markdown, images }, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  )
  return createHash('sha256').update(content).digest('hex')
}

export class VersionService {
  private documents: DocumentService
  private edits: ImageEditService
  constructor(
    private db: Database.Database,
    private storage: string,
  ) {
    this.documents = new DocumentService(db)
    this.edits = new ImageEditService(db)
  }

  private capture(id: string, expectedRevision?: number): VersionSnapshot {
    const doc = this.documents.get(id)
    if (expectedRevision !== undefined && expectedRevision !== doc.revision) throw conflict()
    const { title, markdown, revision } = doc
    const images = renderMarkdown(doc).images.map((image) => {
      const { revision: _revision, updatedAt: _time, ...edit } = this.edits.get(id, image.id)
      return { ...image, edit }
    })
    return { schemaVersion: 1, document: { id, title, markdown, revision }, images }
  }

  private validate(snapshot: VersionSnapshot) {
    const asset = this.db.prepare('SELECT storage_name, width, height, byte_size FROM image_assets WHERE id=?')
    for (const image of snapshot.images) {
      const row = asset.get(image.assetId) as
        | { storage_name: string; width: number; height: number; byte_size: number }
        | undefined
      const file =
        row &&
        basename(row.storage_name) === row.storage_name &&
        lstatSync(join(this.storage, 'assets', row.storage_name), { throwIfNoEntry: false })
      if (!row || !file || !file.isFile() || file.size !== row.byte_size)
        throw new ApiError(
          422,
          'version_asset_missing',
          'An original image is missing or incomplete. No changes were made.',
        )
      if (
        image.width !== row.width ||
        image.height !== row.height ||
        image.displayUrl !== '/api/assets/' + image.assetId
      )
        throw invalid()
      validateState(image.edit, image.id, { asset_id: image.assetId, width: row.width, height: row.height })
    }
  }

  private append(
    snapshot: VersionSnapshot,
    versionType: VersionInfo['versionType'],
    description: string | null = null,
    source: string | null = null,
  ) {
    const documentId = snapshot.document.id
    const { number } = this.db
      .prepare('SELECT coalesce(max(number),0)+1 AS number FROM document_versions WHERE document_id=?')
      .get(documentId) as { number: number }
    return this.db
      .prepare(
        `INSERT INTO document_versions
      (id,document_id,number,revision,snapshot_json,content_hash,description,version_type,restored_from_version_id,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING ${fields}`,
      )
      .get(
        randomUUID(),
        documentId,
        number,
        snapshot.document.revision,
        JSON.stringify(snapshot),
        digest(snapshot),
        description,
        versionType,
        source,
        new Date().toISOString(),
      ) as VersionInfo
  }

  save(id: string, description?: string, expectedRevision?: number) {
    return this.db
      .transaction(() => {
        const snapshot = this.capture(id, expectedRevision)
        this.validate(snapshot)
        const last = this.db
          .prepare(
            `SELECT ${fields},content_hash FROM document_versions WHERE document_id=? ORDER BY number DESC LIMIT 1`,
          )
          .get(id) as (VersionInfo & { content_hash: string }) | undefined
        if (last && last.content_hash === digest(snapshot)) {
          const { content_hash: _hash, ...version } = last
          return { created: false, version }
        }
        return { created: true, version: this.append(snapshot, 'manual', description?.trim() || null) }
      })
      .immediate()
  }

  list(id: string): VersionList {
    return this.db.transaction(() => {
      const current = this.capture(id)
      const currentHash = digest(current)
      const versions = this.db
        .prepare(`SELECT ${fields} FROM document_versions WHERE document_id=? ORDER BY number DESC`)
        .all(id) as VersionInfo[]
      const match = this.db
        .prepare(
          'SELECT id FROM document_versions WHERE document_id=? AND content_hash=? ORDER BY number DESC LIMIT 1',
        )
        .get(id, currentHash) as { id: string } | undefined
      return { versions, currentHash, currentVersionId: match?.id ?? null, revision: current.document.revision }
    })()
  }

  get(id: string, versionId: string) {
    const row = this.db
      .prepare(`SELECT ${fields}, snapshot_json,content_hash FROM document_versions WHERE document_id=? AND id=?`)
      .get(id, versionId) as (VersionInfo & { snapshot_json: string; content_hash: string }) | undefined
    if (!row) throw new ApiError(404, 'version_not_found', 'Version not found for this document.')
    const { snapshot_json, content_hash, ...version } = row
    const snapshot = JSON.parse(snapshot_json) as VersionSnapshot
    if (
      snapshot?.schemaVersion !== 1 ||
      snapshot.document?.id !== id ||
      snapshot.document.revision !== version.revision ||
      typeof snapshot.document.markdown !== 'string' ||
      typeof snapshot.document.title !== 'string' ||
      !Array.isArray(snapshot.images) ||
      digest(snapshot) !== content_hash
    )
      throw invalid()
    this.validate(snapshot)
    const { body, images } = renderMarkdown({ markdown: snapshot.document.markdown, images: snapshot.images })
    if (
      images.length !== snapshot.images.length ||
      images.some((image, index) => image !== snapshot.images[index])
    )
      throw invalid()
    return { version, snapshot, html: body }
  }

  restore(id: string, versionId: string, expectedRevision: number, expectedHash?: string) {
    return this.db
      .transaction(() => {
        const { snapshot: target } = this.get(id, versionId)
        const current = this.capture(id, expectedRevision)
        const hash = digest(current)
        if (expectedHash && hash !== expectedHash) throw conflict()
        this.validate(current)
        const represented = this.db
          .prepare('SELECT 1 FROM document_versions WHERE document_id=? AND content_hash=? LIMIT 1')
          .get(id, hash)
        const safety = represented ? null : this.append(current, 'safety_checkpoint')

        // Markdown determines placement. Keep inactive occurrences for existing
        // undo and in-flight uploads. Recreate discarded identities as needed.
        const upsert = this.db.prepare(`INSERT INTO document_image_occurrences
        (id,document_id,asset_id,markdown_src,alt_text) VALUES(?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET alt_text=excluded.alt_text,markdown_src=excluded.markdown_src
        WHERE document_id=excluded.document_id AND asset_id=excluded.asset_id`)
        for (const image of target.images) {
          if (!upsert.run(image.id, id, image.assetId, image.markdownSrc, image.altText).changes) throw invalid()
          const edit = this.edits.get(id, image.id)
          this.edits.save(id, image.id, edit.revision, image.edit)
        }
        const result = this.db
          .prepare(
            `UPDATE documents SET title=?,markdown=?,revision=revision+1,updated_at=?
        WHERE id=? AND revision=?`,
          )
          .run(target.document.title, target.document.markdown, new Date().toISOString(), id, expectedRevision)
        if (result.changes !== 1) throw conflict()
        const restored = this.capture(id, expectedRevision + 1)
        if (digest(restored) !== digest(target)) throw invalid()
        const version = this.append(restored, 'restoration', null, versionId)
        const document = this.documents.get(id)
        document.images = renderMarkdown(document).images
        return { version, safety, document }
      })
      .immediate()
  }
}
