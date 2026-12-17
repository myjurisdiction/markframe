import type Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type { ExportJob } from '../../shared/exportJobs'
import { captureSnapshot } from '../pdf/snapshot'
import { ApiError } from '../services/DocumentService'
import type { ExportConfig } from './config'

export type Claim = { id: string; attempts: number; snapshot: string }
const projection = `SELECT id, document_id AS documentId, document_revision AS documentRevision,
 status, attempts, created_at AS createdAt, started_at AS startedAt, completed_at AS completedAt,
 updated_at AS updatedAt, error_code AS errorCode, error_message AS errorMessage,
 CASE WHEN status='pending' THEN (SELECT count(*) FROM export_jobs p
 WHERE p.status='pending' AND p.sequence<=j.sequence) END AS queuePosition FROM export_jobs j`

export class ExportJobService {
  readonly directory: string
  constructor(
    private db: Database.Database,
    storage: string,
    readonly config: ExportConfig,
  ) {
    this.directory = join(storage, 'exports')
    mkdirSync(this.directory, { recursive: true })
  }

  create(documentId: string, revision: number) {
    return this.db
      .transaction(() => {
        const { count } = this.db
          .prepare("SELECT count(*) AS count FROM export_jobs WHERE status IN ('pending','processing')")
          .get() as { count: number }
        if (count >= this.config.capacity)
          throw new ApiError(429, 'queue_full', 'Export queue is full. Try again shortly.')
        const snapshot = captureSnapshot(this.db, documentId, revision)
        const id = randomUUID()
        const now = new Date().toISOString()
        this.db
          .prepare(
            `INSERT INTO export_jobs (id,document_id,document_revision,snapshot,status,created_at,updated_at)
        VALUES (?,?,?,?,'pending',?,?)`,
          )
          .run(id, documentId, revision, JSON.stringify(snapshot), now, now)
        return this.get(id)
      })
      .immediate()
  }

  claim() {
    const now = new Date().toISOString()
    return this.db
      .prepare(
        `UPDATE export_jobs SET status='processing', attempts=attempts+1,
      started_at=coalesce(started_at,?), updated_at=?
      WHERE sequence=(SELECT sequence FROM export_jobs WHERE status='pending' ORDER BY sequence LIMIT 1)
      AND status='pending' RETURNING id,attempts,snapshot`,
      )
      .get(now, now) as Claim | undefined
  }

  path(id: string) {
    return join(this.directory, id + '.pdf')
  }

  complete(id: string) {
    const now = new Date().toISOString()
    this.db
      .prepare(
        `UPDATE export_jobs SET status='completed', output_name=?, completed_at=?, updated_at=?
      WHERE id=? AND status='processing'`,
      )
      .run(id + '.pdf', now, now, id)
  }

  fail(job: Pick<Claim, 'id' | 'attempts'>, code: string, message: string, transient = false) {
    const now = new Date().toISOString()
    if (transient && job.attempts <= this.config.retries) {
      this.db
        .prepare("UPDATE export_jobs SET status='pending',updated_at=? WHERE id=? AND status='processing'")
        .run(now, job.id)
      return
    }
    this.db
      .prepare(
        `UPDATE export_jobs SET status='failed', error_code=?,error_message=?,completed_at=?,updated_at=?
      WHERE id=? AND status='processing'`,
      )
      .run(code, message, now, now, job.id)
  }

  private published(id: string) {
    const file = lstatSync(this.path(id), { throwIfNoEntry: false })
    return Boolean(file?.isFile() && file.size > 0)
  }

  private describe(row: Omit<ExportJob, 'downloadAvailable'>): ExportJob {
    return { ...row, downloadAvailable: row.status === 'completed' && this.published(row.id) }
  }

  get(id: string) {
    const row = this.db.prepare(projection + ' WHERE id=?').get(id) as ExportJob | undefined
    if (!row) throw new ApiError(404, 'export_not_found', 'Export was not found or has expired.')
    return this.describe(row)
  }

  recent(documentId: string) {
    if (!this.db.prepare('SELECT 1 FROM documents WHERE id=?').get(documentId))
      throw new ApiError(404, 'document_not_found', 'Document was not found.')
    const rows = this.db
      .prepare(
        projection +
          ` WHERE document_id=? AND (status IN ('processing','pending')
      OR sequence IN (SELECT sequence FROM export_jobs WHERE document_id=? AND status IN ('completed','failed')
      ORDER BY sequence DESC LIMIT 10)) ORDER BY sequence DESC`,
      )
      .all(documentId, documentId) as ExportJob[]
    return rows.map((row) => this.describe(row))
  }

  recover() {
    // A final name exists only after an atomic rename. A crash between rename
    // and the SQLite update must not cause another render.
    const rows = this.db.prepare("SELECT id,attempts FROM export_jobs WHERE status='processing'").all() as Pick<
      Claim,
      'id' | 'attempts'
    >[]
    for (const job of rows) {
      const file = this.path(job.id)
      if (existsSync(file + '.part')) unlinkSync(file + '.part')
      if (this.published(job.id)) this.complete(job.id)
      else this.fail(job, 'interrupted', 'The server stopped during export. Please try again.', true)
    }
  }

  prune(now = Date.now()) {
    const cutoff = new Date(now - this.config.retentionDays * 86400000).toISOString()
    const rows = this.db.prepare('SELECT id FROM export_jobs WHERE completed_at < ? LIMIT 100').all(cutoff) as {
      id: string
    }[]
    for (const { id } of rows) {
      const file = this.path(id)
      if (existsSync(file)) unlinkSync(file)
      this.db.prepare('DELETE FROM export_jobs WHERE id=? AND completed_at < ?').run(id, cutoff)
    }
  }
}
