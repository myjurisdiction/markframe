import type Database from 'better-sqlite3'
import { ApiError, DocumentService } from '../services/DocumentService'
import { ImageEditService } from '../services/ImageEditService'

export type PdfSnapshot = ReturnType<typeof captureSnapshot>

export function captureSnapshot(db: Database.Database, id: string, expectedRevision: number) {
  const documents = new DocumentService(db)
  const edits = new ImageEditService(db)
  // All returned objects are detached from SQLite. Asset files are immutable.
  return db.transaction(() => {
    const document = documents.get(id)
    if (document.revision !== expectedRevision) {
      throw new ApiError(409, 'revision_conflict', 'The saved document changed. Reload before exporting.')
    }
    return {
      ...document,
      images: document.images.map((image) => ({
        ...image,
        asset: documents.getAsset(image.assetId),
        edit: edits.get(id, image.id),
      })),
    }
  })()
}
