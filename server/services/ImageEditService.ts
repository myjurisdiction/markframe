import type Database from 'better-sqlite3'
import type { ImageAnnotation, ImageEditState, PersistedImageEdit } from '../../shared/imageEdits'
import { createEmptyImageEdit } from '../../shared/imageEdits'
import { ApiError } from './DocumentService'

type OccurrenceRow = { asset_id: string; width: number | null; height: number | null }
type EditRow = { state_json: string; revision: number; updated_at: string }
const colorPattern = /^#[0-9a-f]{6}$/i
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export class ImageEditService {
  constructor(private readonly db: Database.Database) {}

  get(documentId: string, occurrenceId: string): PersistedImageEdit {
    const base = this.getOccurrence(documentId, occurrenceId)
    const edit = this.db.prepare(`SELECT state_json, revision, updated_at FROM screenshot_edits
      WHERE occurrence_id = ? AND document_id = ?`).get(occurrenceId, documentId) as EditRow | undefined
    const state = edit ? JSON.parse(edit.state_json) as ImageEditState : createEmptyImageEdit(
      occurrenceId, base.asset_id, base.width!, base.height!,
    )
    return { ...state, revision: edit?.revision ?? 0, updatedAt: edit?.updated_at ?? null }
  }

  save(documentId: string, occurrenceId: string, expectedRevision: number, value: unknown): PersistedImageEdit {
    const base = this.getOccurrence(documentId, occurrenceId)
    const state = validateState(value, occurrenceId, base)
    const current = this.db.prepare('SELECT revision FROM screenshot_edits WHERE occurrence_id = ? AND document_id = ?')
      .get(occurrenceId, documentId) as { revision: number } | undefined
    const revision = current?.revision ?? 0
    if (revision !== expectedRevision) {
      throw new ApiError(409, 'image_edit_revision_conflict', `Image edit revision is now ${revision}.`)
    }
    const nextRevision = revision + 1
    const updatedAt = new Date().toISOString()
    this.db.prepare(`INSERT INTO screenshot_edits
      (occurrence_id, document_id, asset_id, schema_version, revision, state_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(occurrence_id) DO UPDATE SET
        schema_version = excluded.schema_version,
        revision = excluded.revision,
        state_json = excluded.state_json,
        updated_at = excluded.updated_at
      WHERE screenshot_edits.document_id = excluded.document_id
        AND screenshot_edits.asset_id = excluded.asset_id`)
      .run(occurrenceId, documentId, base.asset_id, state.schemaVersion, nextRevision, JSON.stringify(state), updatedAt)
    return { ...state, revision: nextRevision, updatedAt }
  }

  reset(documentId: string, occurrenceId: string, expectedRevision: number): PersistedImageEdit {
    const base = this.getOccurrence(documentId, occurrenceId)
    const current = this.db.prepare('SELECT revision FROM screenshot_edits WHERE occurrence_id = ? AND document_id = ?')
      .get(occurrenceId, documentId) as { revision: number } | undefined
    const revision = current?.revision ?? 0
    if (revision !== expectedRevision) {
      throw new ApiError(409, 'image_edit_revision_conflict', `Image edit revision is now ${revision}.`)
    }
    const state = createEmptyImageEdit(occurrenceId, base.asset_id, base.width!, base.height!)
    const nextRevision = revision + 1
    const updatedAt = new Date().toISOString()
    this.db.prepare(`INSERT INTO screenshot_edits
      (occurrence_id, document_id, asset_id, schema_version, revision, state_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(occurrence_id) DO UPDATE SET
        schema_version = excluded.schema_version,
        revision = excluded.revision,
        state_json = excluded.state_json,
        updated_at = excluded.updated_at`)
      .run(occurrenceId, documentId, base.asset_id, state.schemaVersion, nextRevision, JSON.stringify(state), updatedAt)
    return { ...state, revision: nextRevision, updatedAt }
  }

  private getOccurrence(documentId: string, occurrenceId: string): OccurrenceRow {
    const row = this.db.prepare(`SELECT o.asset_id, a.width, a.height
      FROM document_image_occurrences o JOIN image_assets a ON a.id = o.asset_id
      WHERE o.document_id = ? AND o.id = ?`).get(documentId, occurrenceId) as OccurrenceRow | undefined
    if (!row) throw new ApiError(404, 'image_occurrence_not_found', 'Image occurrence was not found in this document.')
    if (!row.width || !row.height) throw new ApiError(422, 'image_dimensions_unavailable', 'Original image dimensions are unavailable.')
    return row
  }
}

export function validateState(value: unknown, occurrenceId: string, original: OccurrenceRow): ImageEditState {
  if (!isRecord(value) || !hasExactKeys(value, ['schemaVersion', 'occurrenceId', 'assetId', 'originalWidth', 'originalHeight', 'crop', 'annotations']) ||
      value.schemaVersion !== 1 || value.occurrenceId !== occurrenceId ||
      value.assetId !== original.asset_id || value.originalWidth !== original.width ||
      value.originalHeight !== original.height || !Array.isArray(value.annotations) || value.annotations.length > 500) {
    throw invalidEdit('Image edit state does not match the source image.')
  }
  const crop = value.crop
  if (crop !== null && !isGeometry(crop, original.width!, original.height!)) throw invalidEdit('Crop coordinates are outside the original image.')
  const annotationIds = new Set<string>()
  for (const annotation of value.annotations) {
    if (!isAnnotation(annotation, original.width!, original.height!) || annotationIds.has(annotation.id)) {
      throw invalidEdit('An annotation is invalid, duplicated or outside the original image.')
    }
    annotationIds.add(annotation.id)
  }
  return value as ImageEditState
}

function isAnnotation(value: unknown, imageWidth: number, imageHeight: number): value is ImageAnnotation {
  if (!isRecord(value) || typeof value.id !== 'string' || !uuidPattern.test(value.id) ||
      !isGeometry(value.geometry, imageWidth, imageHeight)) return false
  switch (value.type) {
    case 'rectangle':
    case 'ellipse':
      return hasExactKeys(value, ['id', 'type', 'geometry', 'style']) && isStyle(value.style)
    case 'arrow':
      return hasExactKeys(value, ['id', 'type', 'geometry', 'style', 'flipX', 'flipY']) &&
        isStyle(value.style) && typeof value.flipX === 'boolean' && typeof value.flipY === 'boolean'
    case 'text':
      return typeof value.text === 'string' && value.text.length > 0 && value.text.length <= 2000 &&
        hasExactKeys(value, ['id', 'type', 'geometry', 'text', 'style']) && isRecord(value.style) &&
        hasExactKeys(value.style, ['color', 'fontSize', 'fontFamily', 'fontWeight']) && colorPattern.test(String(value.style.color)) &&
        isFiniteBetween(value.style.fontSize, 8, 144) && value.style.fontFamily === 'Arial' &&
        (value.style.fontWeight === 'normal' || value.style.fontWeight === 'bold')
    case 'blur':
      return hasExactKeys(value, ['id', 'type', 'geometry', 'intensity']) && isFiniteBetween(value.intensity, 2, 40)
    default:
      return false
  }
}

function isGeometry(value: unknown, imageWidth: number, imageHeight: number): boolean {
  if (!isRecord(value) || !hasExactKeys(value, ['x', 'y', 'width', 'height']) ||
      !isFiniteBetween(value.x, 0, imageWidth) || !isFiniteBetween(value.y, 0, imageHeight) ||
      !isFiniteBetween(value.width, 1, imageWidth) || !isFiniteBetween(value.height, 1, imageHeight)) return false
  return (value.x as number) + (value.width as number) <= imageWidth &&
    (value.y as number) + (value.height as number) <= imageHeight
}

function isStyle(value: unknown): boolean {
  return isRecord(value) && hasExactKeys(value, ['strokeColor', 'strokeWidth', 'fillColor']) && colorPattern.test(String(value.strokeColor)) &&
    isFiniteBetween(value.strokeWidth, 1, 20) &&
    (value.fillColor === null || (typeof value.fillColor === 'string' && colorPattern.test(value.fillColor)))
}

function isFiniteBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(value: Record<string, unknown>, expected: string[]): boolean {
  return Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key))
}

function invalidEdit(message: string): ApiError {
  return new ApiError(400, 'invalid_image_edit', message)
}
