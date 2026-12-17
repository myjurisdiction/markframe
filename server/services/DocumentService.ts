import type Database from 'better-sqlite3'

export type ImageOccurrence = {
  id: string
  assetId: string
  markdownSrc: string
  altText: string
  displayUrl: string
  width: number | null
  height: number | null
}
export type DocumentRecord = {
  id: string
  key: string
  title: string
  markdown: string
  revision: number
  createdAt: string
  updatedAt: string
  images: ImageOccurrence[]
}

export class ApiError extends Error {
  constructor(readonly statusCode: number, readonly code: string, message: string) {
    super(message)
  }
}

type DocumentRow = { id: string; source_key: string; title: string; markdown: string; revision: number; created_at: string; updated_at: string }
type ImageRow = { id: string; asset_id: string; markdown_src: string; alt_text: string; width: number | null; height: number | null }

export class DocumentService {
  constructor(private readonly db: Database.Database) {}

  list() {
    return (this.db.prepare('SELECT id, source_key AS key, title, revision, created_at AS createdAt, updated_at AS updatedAt FROM documents ORDER BY source_key').all() as Array<Record<string, unknown>>)
  }

  get(id: string): DocumentRecord {
    const row = this.db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as DocumentRow | undefined
    if (!row) throw new ApiError(404, 'document_not_found', 'Document was not found.')
    const imageRows = this.db.prepare(`SELECT o.id, o.asset_id, o.markdown_src, o.alt_text, a.width, a.height
      FROM document_image_occurrences o JOIN image_assets a ON a.id = o.asset_id
      WHERE o.document_id = ? ORDER BY o.rowid`).all(id) as ImageRow[]
    return {
      id: row.id, key: row.source_key, title: row.title, markdown: row.markdown,
      revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at,
      images: imageRows.map((image) => ({
        id: image.id, assetId: image.asset_id, markdownSrc: image.markdown_src,
        altText: image.alt_text, displayUrl: `/api/assets/${image.asset_id}`,
        width: image.width, height: image.height,
      })),
    }
  }

  save(id: string, expectedRevision: number, markdown: string): DocumentRecord {
    const current = this.get(id)
    const references = [...markdown.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g)]
    const seen = new Set<string>()
    const updates: Array<{ id: string; altText: string }> = []
    for (const match of references) {
      const occurrenceId = match[3]?.match(/markframe-occurrence:([0-9a-f-]{36})/i)?.[1]
      if (!occurrenceId || seen.has(occurrenceId)) throw new ApiError(400, 'invalid_image_reference', 'Markdown contains an image without a valid occurrence identity.')
      const existing = current.images.find((image) => image.id === occurrenceId)
      if (!existing || existing.markdownSrc !== match[2]) throw new ApiError(400, 'invalid_image_reference', 'Markdown image reference does not match a document asset.')
      seen.add(occurrenceId)
      updates.push({ id: occurrenceId, altText: match[1] })
    }
    const now = new Date().toISOString()
    const transaction = this.db.transaction(() => {
      const result = this.db.prepare(`UPDATE documents SET markdown = ?, revision = revision + 1, updated_at = ?
        WHERE id = ? AND revision = ?`).run(markdown, now, id, expectedRevision)
      if (result.changes === 0) {
        const latest = this.db.prepare('SELECT revision FROM documents WHERE id = ?').get(id) as { revision: number }
        throw new ApiError(409, 'revision_conflict', `Document revision is now ${latest.revision}.`)
      }
      const updateOccurrence = this.db.prepare('UPDATE document_image_occurrences SET alt_text = ? WHERE id = ? AND document_id = ?')
      for (const occurrence of updates) updateOccurrence.run(occurrence.altText, occurrence.id, id)
      const removed = current.images.filter((image) => !seen.has(image.id))
      const deleteOccurrence = this.db.prepare('DELETE FROM document_image_occurrences WHERE id = ? AND document_id = ?')
      for (const occurrence of removed) deleteOccurrence.run(occurrence.id, id)
    })
    transaction()
    return this.get(id)
  }

  getAsset(id: string) {
    const asset = this.db.prepare('SELECT storage_name, mime_type FROM image_assets WHERE id = ?').get(id) as { storage_name: string; mime_type: string } | undefined
    if (!asset) throw new ApiError(404, 'asset_not_found', 'Image asset was not found.')
    return asset
  }
}
