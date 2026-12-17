import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import { createApp } from '../server/app'
import { openDatabase } from '../server/db/database'
import { exportConfig } from '../server/exports/config'
import { ExportJobService } from '../server/exports/ExportJobService'
import type { Renderer } from '../server/exports/ExportWorker'
import { captureSnapshot } from '../server/pdf/snapshot'
import { BrowserDisconnected, PdfExportService } from '../server/pdf/PdfExportService'
import { AssetService } from '../server/services/AssetService'
import { DocumentService } from '../server/services/DocumentService'
import { ImageEditService } from '../server/services/ImageEditService'
import { seedFixtures } from '../server/services/FixtureSeeder'
import type { ExportJob } from '../shared/exportJobs'

let storage: string
let db: ReturnType<typeof openDatabase>
let app: Awaited<ReturnType<typeof createApp>>
let ids: string[]
const config = exportConfig({})
const bytes = Buffer.from('%PDF-1.7')
beforeEach(() => {
  storage = mkdtempSync(join(tmpdir(), 'markframe-jobs-'))
  db = openDatabase(join(storage, 'db.sqlite'))
  seedFixtures(db, resolve('fixtures/markdown-editor-samples'), storage)
  ids = new DocumentService(db).list().map((row) => String(row.id))
})
afterEach(async () => {
  await app?.close()
  vi.restoreAllMocks()
  db.close()
  rmSync(storage, { recursive: true, force: true })
})

async function start(generate?: Renderer['generate'], overrides: Partial<typeof config> = {}) {
  app = await createApp(db, storage, false, undefined, {
    config: { ...config, ...overrides },
    renderer: generate ? { generate, async close() {} } : undefined,
  })
  await app.ready()
}
const submit = (id = ids[0], expectedRevision = 1) =>
  app.inject({ method: 'POST', url: '/api/documents/' + id + '/exports', payload: { expectedRevision } })
const status = async (id: string) => (await app.inject({ url: '/api/exports/' + id })).json<ExportJob>()
const download = (id: string) => app.inject({ url: '/api/exports/' + id + '/download' })
async function finished(id: string) {
  for (let i = 0; i < 800; i++) {
    const job = await status(id)
    if (job.status === 'completed' || job.status === 'failed') return job
    await delay(40)
  }
  throw new Error('Export did not finish')
}

it('claims once in FIFO order, limits workers, applies backpressure and isolates failure', async () => {
  let active = 0,
    peak = 0
  const calls: string[] = []
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await start(
    async (snapshot) => {
      const index = calls.push(snapshot.id)
      peak = Math.max(peak, ++active)
      await gate
      await delay(5)
      active--
      if (index === 3) throw new Error(storage)
      return bytes
    },
    { capacity: 10 },
  )
  const order = Array.from({ length: 10 }, (_, i) => ids[i % 3])
  const accepted = await Promise.all(order.map((id) => submit(id)))
  const jobs = accepted.map((response) => response.json<ExportJob>())
  try {
    expect(accepted.every((response) => response.statusCode === 202)).toBe(true)
    expect(new Set(jobs.map((job) => job.id)).size).toBe(10)
    expect(jobs.every((job) => job.status === 'pending' && job.queuePosition)).toBe(true)
    expect(JSON.stringify(jobs)).not.toMatch(/snapshot|storage_name|\.part/)
    await vi.waitFor(() => expect(active).toBe(2))
    expect((await status(jobs[0].id)).status).toBe('processing')
    expect((await status(jobs[2].id)).queuePosition).toBe(1)
    expect((await submit()).statusCode).toBe(429)
    expect((await download(jobs[9].id)).statusCode).toBe(409)
    expect((await download('invalid')).statusCode).toBe(400)
  } finally {
    release()
  }
  const results = await Promise.all(jobs.map((job) => finished(job.id)))
  expect(peak).toBe(2)
  expect(calls).toEqual(order)
  expect(results.filter((job) => job.status === 'completed')).toHaveLength(9)
  expect(results[2].status).toBe('failed')
  expect(results[2].errorMessage).not.toContain(storage)
  expect((await download(results[2].id)).statusCode).toBe(409)
  for (const job of results) {
    expect(job.attempts).toBe(1)
    expect(
      job.startedAt && job.completedAt && job.createdAt <= job.startedAt && job.startedAt <= job.completedAt,
    ).toBe(true)
  }
  expect(readdirSync(join(storage, 'exports'))).toHaveLength(9)
})

it('uses the immutable document and screenshot state captured before later edits', async () => {
  const docs = new DocumentService(db)
  const edits = new ImageEditService(db)
  const doc = docs.get(ids[0])
  const { revision, updatedAt, ...initial } = edits.get(doc.id, doc.images[0].id)
  expect(updatedAt).toBeNull()
  const crop = { x: 5, y: 10, width: 80, height: 60 }
  edits.save(doc.id, initial.occurrenceId, revision, { ...initial, crop })
  const seen: string[] = []
  await start(
    async (snapshot) => {
      expect(db.inTransaction).toBe(false)
      seen.push(JSON.stringify([snapshot.markdown, snapshot.images[0].edit.crop]))
      return bytes
    },
    { concurrency: 1 },
  )
  const old = (await submit()).json<ExportJob>()
  docs.save(doc.id, 1, 'Revised')
  edits.reset(doc.id, initial.occurrenceId, 1)
  const current = (await submit(doc.id, 2)).json<ExportJob>()
  expect((await finished(old.id)).documentRevision).toBe(1)
  expect((await finished(current.id)).documentRevision).toBe(2)
  expect(seen).toEqual([JSON.stringify([doc.markdown, crop]), JSON.stringify(['Revised', null])])
})

it('retries browser loss once, cancels timed out jobs and continues processing', async () => {
  let calls = 0
  await start(
    async (_, signal) => {
      calls++
      if (calls === 1 || calls === 3 || calls === 4) throw new BrowserDisconnected()
      if (calls === 5)
        await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
      return bytes
    },
    { concurrency: 1, timeoutMs: 60 },
  )
  const next = async () => finished((await submit()).json().id)
  expect(await next()).toMatchObject({ status: 'completed', attempts: 2 })
  expect(await next()).toMatchObject({ status: 'failed', attempts: 2, errorCode: 'browser_disconnected' })
  expect(await next()).toMatchObject({ status: 'failed', attempts: 1, errorCode: 'timeout' })
  expect(await next()).toMatchObject({ status: 'completed', attempts: 1 })
})

it('recovers interrupted writes, skips published files, restores pending jobs and expires only terminal jobs', async () => {
  const store = new ExportJobService(db, storage, config)
  const interrupted = store.create(ids[0], 1)
  const published = store.create(ids[1], 1)
  const pending = store.create(ids[2], 1)
  expect(store.claim()?.id).toBe(interrupted.id)
  expect(store.claim()?.id).toBe(published.id)
  writeFileSync(store.path(interrupted.id) + '.part', 'partial')
  writeFileSync(store.path(published.id), bytes)
  store.prune(Date.now() + 9 * 86400000)
  db.close()
  db = openDatabase(join(storage, 'db.sqlite'))
  const generate = vi.fn(async () => bytes)
  await start(generate)
  expect(await finished(interrupted.id)).toMatchObject({ attempts: 2, status: 'completed' })
  expect((await finished(pending.id)).status).toBe('completed')
  expect(generate).toHaveBeenCalledTimes(2)
  expect(readdirSync(join(storage, 'exports')).some((file) => file.endsWith('.part'))).toBe(false)
  await app.close()
  db.close()
  db = openDatabase(join(storage, 'db.sqlite'))
  await start(generate)
  for (const job of [published, interrupted, pending])
    expect((await download(job.id)).rawPayload.equals(bytes)).toBe(true)
  expect(generate).toHaveBeenCalledTimes(2)
  new ExportJobService(db, storage, config).prune(Date.now() + 9 * 86400000)
  expect((await download(published.id)).statusCode).toBe(404)
  expect(readdirSync(join(storage, 'exports'))).toHaveLength(0)
})

it('handles ten concurrent real Chromium exports with two contexts and serves other requests', async () => {
  const launch = vi.spyOn(chromium, 'launch')
  const renderer = new PdfExportService(new AssetService(db, storage))
  let active = 0,
    peak = 0
  const generate = vi.spyOn(renderer, 'generate')
  const render = PdfExportService.prototype.generate.bind(renderer)
  generate.mockImplementation(async (snapshot, signal) => {
    peak = Math.max(peak, ++active)
    try {
      return await render(snapshot, signal)
    } finally {
      active--
    }
  })
  app = await createApp(db, storage, false, undefined, { renderer, config })
  await app.ready()
  const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => submit(ids[i % 3])))
  expect(responses.every((response) => response.statusCode === 202)).toBe(true)
  const jobIds = responses.map((response) => response.json<ExportJob>().id)
  expect(new Set(jobIds).size).toBe(10)
  await vi.waitFor(() => expect(active).toBe(2))
  expect((await app.inject({ url: '/api/documents' })).statusCode).toBe(200)
  const results = await Promise.all(jobIds.map(finished))
  expect(results.every((job) => job.downloadAvailable && job.attempts === 1)).toBe(true)
  expect(peak).toBe(2)
  expect(launch).toHaveBeenCalledTimes(1)
  const browser = await launch.mock.results[0].value
  expect(browser.contexts()).toHaveLength(0)
  for (const id of jobIds) {
    const file = await download(id)
    expect(file.statusCode).toBe(200)
    expect(file.rawPayload.subarray(0, 5).toString()).toBe('%PDF-')
  }
  await browser.close()
  expect((await finished((await submit()).json().id)).status).toBe('completed')
  expect(launch).toHaveBeenCalledTimes(2)
}, 60000)

it('closes a cancelled Chromium context without interrupting its neighbor', async () => {
  const launch = vi.spyOn(chromium, 'launch')
  const renderer = new PdfExportService(new AssetService(db, storage))
  const input = captureSnapshot(db, ids[0], 1)
  const controller = new AbortController()
  const cancelled = renderer.generate(input, controller.signal)
  const rejection = expect(cancelled).rejects.toThrow()
  const neighbor = renderer.generate(input, new AbortController().signal)
  try {
    await vi.waitFor(() => expect(launch).toHaveBeenCalledTimes(1))
    const browser = await launch.mock.results[0].value
    await vi.waitFor(() => expect(browser.contexts()).toHaveLength(2), { interval: 5, timeout: 5000 })
    controller.abort()
    await rejection
    expect((await neighbor).subarray(0, 5).toString()).toBe('%PDF-')
    expect(browser.isConnected()).toBe(true)
    expect(browser.contexts()).toHaveLength(0)
  } finally {
    await renderer.close()
  }
}, 20000)

it('finishes active work on graceful shutdown and leaves waiting work for restart', async () => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const render = vi.fn(async () => {
    await gate
    return bytes
  })
  await start(render, { concurrency: 1 })
  const first = (await submit()).json().id
  const second = (await submit()).json().id
  await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1))
  const closing = app.close()
  await delay(20)
  release()
  await closing
  const store = new ExportJobService(db, storage, config)
  expect(store.get(first).status).toBe('completed')
  expect(store.get(second).status).toBe('pending')
  await start(render, { concurrency: 1 })
  expect((await finished(second)).status).toBe('completed')
  expect(render).toHaveBeenCalledTimes(2)
})

it('reports missing completed output without exposing storage paths', async () => {
  await start(async () => bytes)
  const job = await finished((await submit()).json().id)
  expect(job.downloadAvailable).toBe(true)
  rmSync(join(storage, 'exports', job.id + '.pdf'))
  expect((await status(job.id)).downloadAvailable).toBe(false)
  const response = await download(job.id)
  expect(response.statusCode).toBe(410)
  expect(response.body).not.toContain(storage)
})

it('refuses to stream a symlink substituted for a completed export', async () => {
  await start(async () => bytes)
  const job = await finished((await submit()).json().id)
  const file = join(storage, 'exports', job.id + '.pdf')
  rmSync(file)
  symlinkSync(join(storage, 'db.sqlite'), file)
  expect((await status(job.id)).downloadAvailable).toBe(false)
  expect((await download(job.id)).statusCode).toBe(410)
})
