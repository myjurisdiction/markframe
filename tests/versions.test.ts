import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createApp } from '../server/app'
import { openDatabase } from '../server/db/database'
import { seedFixtures } from '../server/services/FixtureSeeder'
import { DocumentService } from '../server/services/DocumentService'
import { AssetService } from '../server/services/AssetService'
import { VersionService } from '../server/services/VersionService'
import { ImageEditService } from '../server/services/ImageEditService'
import type { VersionSnapshot } from '../shared/versions'
import type { PdfSnapshot } from '../server/pdf/snapshot'

let storage: string
let db: ReturnType<typeof openDatabase>
let app: Awaited<ReturnType<typeof createApp>>
let docs: DocumentService
let versions: VersionService
let edits: ImageEditService
let assets: AssetService
let id: string
async function start() {
  db = openDatabase(join(storage, 'db.sqlite'))
  seedFixtures(db, resolve('fixtures/markdown-editor-samples'), storage)
  app = await createApp(db, storage, false)
  docs = new DocumentService(db)
  versions = new VersionService(db, storage)
  edits = new ImageEditService(db)
  assets = new AssetService(db, storage)
  id = String(docs.list()[0].id)
}
beforeEach(async () => {
  storage = mkdtempSync(join(tmpdir(), 'mf-history-'))
  await start()
})
afterEach(async () => {
  await app.close()
  db.close()
  rmSync(storage, { force: true, recursive: true })
})
const revision = () => docs.get(id).revision
const change = (text: string) => docs.save(id, revision(), text)
const restore = (versionId: string) => versions.restore(id, versionId, revision())
const ref = (image: { id: string; markdownSrc: string }, alt: string) =>
  `![${alt}](${image.markdownSrc} "markframe-occurrence:${image.id}")`
const geometry = { x: 10, y: 20, width: 130, height: 90 }
const style = { strokeColor: '#ff0000', strokeWidth: 5, fillColor: null }
const annotations: VersionSnapshot['images'][number]['edit']['annotations'] = [
  { id: randomUUID(), type: 'rectangle', geometry, style },
  { id: randomUUID(), type: 'ellipse', geometry, style },
  { id: randomUUID(), type: 'arrow', geometry, style, flipX: true, flipY: false },
  {
    id: randomUUID(),
    type: 'text',
    geometry,
    text: 'Review',
    style: { fontFamily: 'Arial', fontWeight: 'bold', fontSize: 22, color: '#111111' },
  },
  { id: randomUUID(), type: 'blur', geometry, intensity: 14 },
]

it('appends V4 from V1, V5 edits, V6 from V3 and V7 from V5 without losing any snapshot', () => {
  const original = docs.get(id)
  const a = versions.save(id, 'Initial document').version
  change('## Second')
  const b = versions.save(id).version
  change('### Third')
  const c = versions.save(id).version
  const fourth = restore(a.id)
  expect(fourth.version).toMatchObject({
    number: 4,
    versionType: 'restoration',
    restoredFromVersionId: a.id,
    revision: 4,
  })
  expect(fourth.document.markdown).toBe(original.markdown)
  const markdown = [
    '# Revised',
    '## Details',
    '- Item',
    '| A | B |\n|---|---|\n| one | two |',
    '```js\nlet foo\n```',
    ref(original.images[1], 'New alt'),
  ].join('\n\n')
  change(markdown)
  const image = original.images[1]
  const { revision: r, updatedAt: _time, ...state } = edits.get(id, image.id)
  edits.save(id, image.id, r, { ...state, crop: geometry, annotations })
  const e = versions.save(id).version
  expect(e.number).toBe(5)
  const sixth = restore(c.id)
  expect(sixth.version).toMatchObject({ number: 6, restoredFromVersionId: c.id, revision: 6 })
  expect(sixth.document.markdown).toBe('### Third')
  expect(versions.list(id).versions.slice(1)).toEqual([e, fourth.version, c, b, a])
  const seventh = restore(e.id)
  expect(seventh.version).toMatchObject({ number: 7, restoredFromVersionId: e.id })
  expect(seventh.document.markdown).toBe(markdown)
  expect(seventh.document.images).toEqual([{ ...image, altText: 'New alt' }])
  expect(edits.get(id, image.id)).toMatchObject({ crop: geometry, annotations })
  expect(versions.get(id, a.id).snapshot.document.markdown).toBe(original.markdown)
  expect(versions.save(id).created).toBe(false)
})

it('serializes concurrent requests, rejects stale or foreign versions and lists only metadata', async () => {
  const url = '/api/documents/' + id + '/versions'
  change('Updated')
  expect(versions.list(id).versions).toHaveLength(0)
  const save = () =>
    app.inject({ method: 'POST', url, payload: { description: '  Review  ', expectedRevision: 2 } })
  const results = await Promise.all(Array.from({ length: 6 }, save))
  expect(results.filter((response) => response.statusCode === 201)).toHaveLength(1)
  const version = results[0].json().version
  expect(version.description).toBe('Review')
  const list = (await app.inject({ url })).json()
  expect(list.versions).toEqual([version])
  expect(list.currentVersionId).toBe(version.id)
  const path = url + '/' + version.id
  const before = docs.get(id)
  expect((await app.inject({ url: path })).json().snapshot.document.markdown).toBe('Updated')
  expect(docs.get(id)).toEqual(before)
  const foreign = path.replace(id, String(docs.list()[1].id))
  expect((await app.inject({ url: foreign })).statusCode).toBe(404)
  expect(
    (await app.inject({ url: foreign + '/restore', method: 'POST', payload: { expectedRevision: 1 } })).statusCode,
  ).toBe(404)
  change('New')
  expect((await save()).statusCode).toBe(409)
  expect(
    (await app.inject({ url: path + '/restore', method: 'POST', payload: { expectedRevision: 2 } })).statusCode,
  ).toBe(409)
  expect((await app.inject({ url, method: 'POST', payload: { description: 'X'.repeat(161) } })).statusCode).toBe(
    400,
  )
  expect(docs.get(id).markdown).toBe('New')
})

it('tracks insertion, reordering and deletion and recovers a discarded occurrence after restart', async () => {
  const base = docs.get(id).images[0]
  const path = (await assets.getAssetPath(base.assetId)).path
  const bytes = readFileSync(path)
  const uploaded = await assets.createUploadedImage(id, 'sample.png', bytes)
  change(ref(base, 'Base') + '\n\n' + ref(uploaded, 'Upload'))
  const first = versions.save(id).version
  change(ref(uploaded, 'Upload') + '\n\n' + ref(base, 'Base'))
  const second = versions.save(id).version
  change(ref(base, 'Base'))
  expect(versions.save(id).version.number).toBe(3)
  assets.discardUnreferencedOccurrence(id, uploaded.id)
  await app.close()
  db.close()
  await start()
  const snapshot = versions.get(id, second.id).snapshot
  expect(snapshot.images.map((image) => image.id)).toEqual([uploaded.id, base.id])
  expect(versions.get(id, first.id).snapshot.images.map((image) => image.id)).toEqual([base.id, uploaded.id])
  expect((await app.inject({ url: snapshot.images[0].displayUrl })).rawPayload.equals(bytes)).toBe(true)
  expect(restore(second.id).document.images.map((image) => image.id)).toEqual([uploaded.id, base.id])
  expect(readFileSync((await assets.getAssetPath(uploaded.assetId)).path).equals(bytes)).toBe(true)
})

it('detects image-only changes, ignores edit timestamps and preserves uncheckpointed edits once', () => {
  const first = versions.save(id).version
  const image = versions.get(id, first.id).snapshot.images[0]
  const state = { ...image.edit, annotations: annotations.slice(0, 4) }
  edits.save(id, image.id, 0, state)
  expect(versions.save(id).version.number).toBe(2)
  edits.save(id, image.id, 1, { ...state, crop: geometry })
  expect(versions.save(id).version.number).toBe(3)
  const hash = versions.list(id).currentHash
  edits.save(id, image.id, 2, { ...state, crop: geometry, annotations })
  expect(() => versions.restore(id, first.id, 1, hash)).toThrow(/changed/)
  expect(versions.save(id).version.number).toBe(4)
  edits.save(id, image.id, 3, { ...state, crop: geometry, annotations })
  expect(versions.save(id).created).toBe(false)
  change('Latest\n\n' + ref(image, 'Latest alt'))
  const result = restore(first.id)
  expect(result.safety).toMatchObject({ number: 5, versionType: 'safety_checkpoint' })
  expect(result.version.number).toBe(6)
  expect(edits.get(id, image.id)).toMatchObject({ annotations: [], crop: null })
  expect(restore(result.safety!.id).safety).toBeNull()
  expect(edits.get(id, image.id)).toMatchObject({ annotations, crop: geometry })
  expect(docs.get(id).markdown).toContain('Latest alt')
  change(versions.get(id, first.id).snapshot.document.markdown)
  edits.reset(id, image.id, edits.get(id, image.id).revision)
  expect(restore(result.safety!.id).safety).toBeNull()
})

it.each(['safety_checkpoint', 'restoration'])('rolls back the entire operation on failed %s', (type) => {
  const first = versions.save(id).version
  change('Important unsaved checkpoint')
  const before = docs.get(id)
  const image = before.images[0]
  const edit = edits.get(id, image.id)
  db.exec(
    `CREATE TRIGGER reject_version BEFORE INSERT ON document_versions WHEN NEW.version_type='${type}' BEGIN SELECT RAISE(ABORT,'forced failure'); END;`,
  )
  expect(() => restore(first.id)).toThrow(/forced failure/)
  expect(docs.get(id)).toEqual(before)
  expect(edits.get(id, image.id)).toEqual(edit)
  expect(versions.list(id).versions).toEqual([first])
})

it('rejects missing files and unsupported schemas before changing the document', async () => {
  const first = versions.save(id).version
  const image = docs.get(id).images[0]
  change('Current')
  unlinkSync((await assets.getAssetPath(image.assetId)).path)
  expect(() => restore(first.id)).toThrow(/missing/)
  db.prepare("UPDATE document_versions SET snapshot_json=json_set(snapshot_json,'$.schemaVersion',99)").run()
  expect(() => restore(first.id)).toThrow(/unsupported/)
  expect(docs.get(id).markdown).toBe('Current')
  expect(versions.list(id).versions).toHaveLength(1)
})

it('keeps a running PDF snapshot independent and exports restored state next', async () => {
  const original = docs.get(id)
  const first = versions.save(id).version
  change('Before restore')
  await app.close()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const seen: PdfSnapshot[] = []
  app = await createApp(db, storage, false, undefined, {
    renderer: {
      async generate(snapshot) {
        seen.push(snapshot)
        await gate
        return Buffer.from(snapshot.markdown)
      },
      async close() {},
    },
  })
  const submit = async () =>
    (
      await app.inject({
        method: 'POST',
        url: '/api/documents/' + id + '/exports',
        payload: { expectedRevision: revision() },
      })
    ).json().id
  const job = await submit()
  try {
    await vi.waitFor(() => expect(seen).toHaveLength(1))
    restore(first.id)
    await submit()
  } finally {
    release()
  }
  await vi.waitFor(async () =>
    expect((await app.inject({ url: '/api/exports/' + job + '/download' })).body).toBe('Before restore'),
  )
  expect(seen.map((snapshot) => [snapshot.revision, snapshot.markdown])).toEqual([
    [2, 'Before restore'],
    [3, original.markdown],
  ])
})
