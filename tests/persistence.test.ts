import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import type { FastifyInstance } from 'fastify'
import { buildEditorFromExtensions } from '@lexical/extension'
import { $getRoot, $isTextNode } from 'lexical'
import { HeadingNode } from '@lexical/rich-text'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openDatabase } from '../server/db/database'
import { createApp } from '../server/app'
import { seedFixtures } from '../server/services/FixtureSeeder'
import { createEditorExtension } from '../src/editor/editorExtensions'
import { MarkdownService } from '../src/services/MarkdownService'

const fixtureDirectory = resolve('fixtures/markdown-editor-samples')
let testDirectory: string
let storageDirectory: string
let database: Database.Database
let app: FastifyInstance

function fixtureFiles(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const child = join(path, entry.name)
    return entry.isDirectory() ? fixtureFiles(child) : [child]
  })
}

function hashFile(path: string) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

beforeEach(async () => {
  testDirectory = mkdtempSync(join(tmpdir(), 'markframe-test-'))
  storageDirectory = join(testDirectory, 'storage')
  database = openDatabase(join(storageDirectory, 'test.sqlite'))
  seedFixtures(database, fixtureDirectory, storageDirectory)
  app = await createApp(database, storageDirectory, false, 1_000_000)
})

afterEach(async () => {
  await app.close()
  database.close()
  rmSync(testDirectory, { recursive: true, force: true })
})

describe('SQLite persistence foundation', () => {
  it('initializes the document, asset, and occurrence schema', () => {
    const tables = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => (row as { name: string }).name)
    expect(tables).toEqual(expect.arrayContaining(['documents', 'image_assets', 'document_image_occurrences']))
  })

  it('seeds three documents and ten immutable asset copies, idempotently', () => {
    const originalHashes = fixtureFiles(fixtureDirectory).map((path) => [path, hashFile(path)] as const)
    expect(database.prepare('SELECT COUNT(*) AS count FROM documents').get()).toEqual({ count: 3 })
    expect(database.prepare('SELECT COUNT(*) AS count FROM image_assets').get()).toEqual({ count: 10 })
    expect(database.prepare('SELECT COUNT(*) AS count FROM document_image_occurrences').get()).toEqual({ count: 10 })
    const assetCopies = database.prepare('SELECT fixture_key, storage_name FROM image_assets').all() as Array<{ fixture_key: string; storage_name: string }>
    for (const asset of assetCopies) {
      expect(hashFile(join(fixtureDirectory, asset.fixture_key))).toBe(hashFile(join(storageDirectory, 'assets', asset.storage_name)))
    }
    const firstDocument = database.prepare('SELECT id FROM documents ORDER BY source_key LIMIT 1').get() as { id: string }
    database.prepare("UPDATE documents SET markdown = markdown || '\n\nUser edit', revision = 2 WHERE id = ?").run(firstDocument.id)
    const originalMarkdown = database.prepare('SELECT markdown FROM documents ORDER BY source_key').all()
    seedFixtures(database, fixtureDirectory, storageDirectory)
    expect(database.prepare('SELECT COUNT(*) AS count FROM documents').get()).toEqual({ count: 3 })
    expect(database.prepare('SELECT COUNT(*) AS count FROM image_assets').get()).toEqual({ count: 10 })
    expect(database.prepare('SELECT markdown FROM documents ORDER BY source_key').all()).toEqual(originalMarkdown)
    for (const [path, hash] of originalHashes) expect(hashFile(path)).toBe(hash)
  })

  it('serves documents and original image bytes through validated APIs', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/health' })).json()).toEqual({ status: 'ok' })
    const list = await app.inject({ method: 'GET', url: '/api/documents' })
    expect(list.statusCode).toBe(200)
    expect(list.json().documents).toHaveLength(3)
    const firstId = list.json().documents[0].id as string
    const document = await app.inject({ method: 'GET', url: `/api/documents/${firstId}` })
    expect(document.statusCode).toBe(200)
    expect(document.json().images).toHaveLength(3)
    expect(document.json().markdown).toContain(`markframe-occurrence:${document.json().images[0].id}`)
    expect(document.json().images[0].displayUrl).toBe(`/api/assets/${document.json().images[0].assetId}`)
    const asset = await app.inject({ method: 'GET', url: document.json().images[0].displayUrl })
    expect(asset.statusCode).toBe(200)
    expect(asset.headers['content-type']).toMatch(/^image\/png/)
    expect(asset.rawPayload.byteLength).toBeGreaterThan(100)
    expect(document.json().images.every((image: { width: number; height: number }) => image.width > 0 && image.height > 0)).toBe(true)
  })

  it('uploads PNG and JPEG content with separate asset and occurrence identities', async () => {
    const document = (await app.inject({ method: 'GET', url: '/api/documents' })).json().documents[0] as { id: string }
    const pngPath = join(fixtureDirectory, '01-sso-onboarding-guide/images/workspace-security-settings.png')
    const jpegPath = join(fixtureDirectory, '02-webhook-delivery-runbook/images/incident-alert-timeline.jpg')
    const png = await upload(document.id, 'security.png', readFileSync(pngPath), 'image/png')
    const sameImage = await upload(document.id, 'renamed.jpg', readFileSync(pngPath), 'image/jpeg')
    const jpeg = await upload(document.id, 'timeline.jpg', readFileSync(jpegPath), 'image/jpeg')

    expect(png.statusCode).toBe(201)
    expect(png.json()).toMatchObject({ mimeType: 'image/png', width: 2560, height: 1560 })
    expect(sameImage.statusCode).toBe(201)
    expect(sameImage.json().assetId).not.toBe(png.json().assetId)
    expect(sameImage.json().occurrenceId).not.toBe(png.json().occurrenceId)
    expect(jpeg.statusCode).toBe(201)
    expect(jpeg.json().mimeType).toBe('image/jpeg')
    expect(jpeg.json().markdownSrc).toBe(`./images/${jpeg.json().assetId}.jpg`)
    expect(jpeg.json().displayUrl).toBe(`/api/assets/${jpeg.json().assetId}`)
    const served = await app.inject({ method: 'GET', url: jpeg.json().displayUrl })
    expect(served.statusCode).toBe(200)
    expect(served.rawPayload).toEqual(readFileSync(jpegPath))
  })

  it('rejects unsupported and invalid image contents without storing them', async () => {
    const document = (await app.inject({ method: 'GET', url: '/api/documents' })).json().documents[0] as { id: string }
    const before = database.prepare('SELECT COUNT(*) AS count FROM image_assets').get()
    const invalid = await upload(document.id, 'fake.png', Buffer.from('not an image'), 'image/png')
    expect(invalid.statusCode).toBe(415)
    expect(invalid.json().error.code).toBe('invalid_image_content')
    const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
    const unsupported = await upload(document.id, 'pixel.gif', gif, 'image/png')
    expect(unsupported.statusCode).toBe(415)
    expect(unsupported.json().error.code).toBe('unsupported_image_type')
    expect(database.prepare('SELECT COUNT(*) AS count FROM image_assets').get()).toEqual(before)
  })

  it('enforces the configured file size and cleans files after database failure', async () => {
    const document = (await app.inject({ method: 'GET', url: '/api/documents' })).json().documents[0] as { id: string }
    const png = readFileSync(join(fixtureDirectory, '01-sso-onboarding-guide/images/workspace-security-settings.png'))
    const oversized = await upload(document.id, 'large.png', Buffer.concat([png, Buffer.alloc(1_000_001)]), 'image/png')
    expect(oversized.statusCode).toBe(413)
    expect(oversized.json().error.code).toBe('image_too_large')

    const beforeFiles = readdirSync(join(storageDirectory, 'assets')).length
    database.exec(`CREATE TRIGGER fail_runtime_asset BEFORE INSERT ON image_assets
      WHEN NEW.fixture_key IS NULL BEGIN SELECT RAISE(ABORT, 'forced test failure'); END`)
    const failed = await upload(document.id, 'cleanup.png', png, 'image/png')
    expect(failed.statusCode).toBe(500)
    expect(failed.json().error.code).toBe('asset_persistence_error')
    expect(readdirSync(join(storageDirectory, 'assets'))).toHaveLength(beforeFiles)
  })

  it('keeps an uploaded image after closing and reopening the backend', async () => {
    const document = (await app.inject({ method: 'GET', url: '/api/documents' })).json().documents[0] as { id: string }
    const png = readFileSync(join(fixtureDirectory, '01-sso-onboarding-guide/images/workspace-security-settings.png'))
    const uploadResult = await upload(document.id, 'persist.png', png, 'image/png')
    const uploaded = uploadResult.json() as { assetId: string; occurrenceId: string; displayUrl: string }
    const current = (await app.inject({ method: 'GET', url: `/api/documents/${document.id}` })).json()
    const markdown = `${current.markdown}\n\n![Persisted image](./images/${uploaded.assetId}.png "markframe-occurrence:${uploaded.occurrenceId}")`
    const saved = await app.inject({ method: 'PUT', url: `/api/documents/${document.id}`, payload: { expectedRevision: 1, markdown } })
    expect(saved.statusCode).toBe(200)
    await app.close()
    database.close()
    database = openDatabase(join(storageDirectory, 'test.sqlite'))
    app = await createApp(database, storageDirectory, false, 1_000_000)

    const restored = await app.inject({ method: 'GET', url: uploaded.displayUrl })
    expect(restored.statusCode).toBe(200)
    expect(restored.rawPayload).toEqual(png)
    const restoredDocument = (await app.inject({ method: 'GET', url: `/api/documents/${document.id}` })).json()
    expect(restoredDocument.markdown).toContain(`markframe-occurrence:${uploaded.occurrenceId}`)
    expect(restoredDocument.images).toEqual(expect.arrayContaining([expect.objectContaining({ id: uploaded.occurrenceId, assetId: uploaded.assetId })]))
    const runtimeDocument = { ...restoredDocument, preserveImageIdentity: true }
    const editor = buildEditorFromExtensions(createEditorExtension(runtimeDocument))
    await MarkdownService.importDocument(editor, runtimeDocument)
    expect(editor.getEditorState().read(() => $getRoot().getChildren().some((node) => node.getTextContent().includes('Persisted image')), { editor })).toBe(true)
  })

  it('retains an image occurrence across undo and redo saves', async () => {
    const document = (await app.inject({ method: 'GET', url: '/api/documents' })).json().documents[0] as { id: string }
    const png = readFileSync(join(fixtureDirectory, '01-sso-onboarding-guide/images/workspace-security-settings.png'))
    const uploaded = (await upload(document.id, 'undo-redo.png', png, 'image/png')).json() as {
      assetId: string; occurrenceId: string; markdownSrc: string
    }
    const initial = (await app.inject({ method: 'GET', url: `/api/documents/${document.id}` })).json()

    const undone = await app.inject({
      method: 'PUT', url: `/api/documents/${document.id}`,
      payload: { expectedRevision: initial.revision, markdown: initial.markdown },
    })
    expect(undone.statusCode).toBe(200)
    expect(undone.json().images).toEqual(expect.arrayContaining([expect.objectContaining({ id: uploaded.occurrenceId })]))

    const redoneMarkdown = `${initial.markdown}\n\n![Pasted image](${uploaded.markdownSrc} "markframe-occurrence:${uploaded.occurrenceId}")`
    const redone = await app.inject({
      method: 'PUT', url: `/api/documents/${document.id}`,
      payload: { expectedRevision: undone.json().revision, markdown: redoneMarkdown },
    })
    expect(redone.statusCode).toBe(200)
    expect(redone.json().markdown).toContain(`markframe-occurrence:${uploaded.occurrenceId}`)
    expect(redone.json().images).toEqual(expect.arrayContaining([expect.objectContaining({ assetId: uploaded.assetId })]))
  })

  it('persists occurrence-scoped screenshot edits and rejects invalid geometry', async () => {
    const document = (await app.inject({ method: 'GET', url: '/api/documents' })).json().documents[0] as { id: string }
    const source = (await app.inject({ method: 'GET', url: `/api/documents/${document.id}` })).json()
    const image = source.images[0] as { id: string; assetId: string; width: number; height: number }
    const state = {
      schemaVersion: 1,
      occurrenceId: image.id,
      assetId: image.assetId,
      originalWidth: image.width,
      originalHeight: image.height,
      crop: { x: 1, y: 2, width: image.width - 2, height: image.height - 4 },
      annotations: [{
        id: randomUUID(), type: 'rectangle', geometry: { x: 12, y: 16, width: 80, height: 40 },
        style: { strokeColor: '#ff0000', strokeWidth: 3, fillColor: null },
      }],
    }
    const url = `/api/documents/${document.id}/images/${image.id}/edits`
    const secondOccurrenceId = randomUUID()
    database.prepare(`INSERT INTO document_image_occurrences (id, document_id, asset_id, markdown_src, alt_text)
      VALUES (?, ?, ?, ?, ?)`).run(secondOccurrenceId, document.id, image.assetId, source.images[0].markdownSrc, 'Independent occurrence')
    const secondUrl = `/api/documents/${document.id}/images/${secondOccurrenceId}/edits`
    const baseline = await app.inject({ method: 'GET', url })
    expect(baseline.statusCode).toBe(200)
    expect(baseline.json()).toMatchObject({ revision: 0, crop: null, annotations: [] })

    const saved = await app.inject({ method: 'PUT', url, payload: { expectedRevision: 0, state } })
    expect(saved.statusCode).toBe(200)
    expect(saved.json()).toMatchObject({ ...state, revision: 1 })
    const secondState = { ...state, occurrenceId: secondOccurrenceId, crop: null, annotations: [] }
    const independent = await app.inject({ method: 'PUT', url: secondUrl, payload: { expectedRevision: 0, state: secondState } })
    expect(independent.statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url: secondUrl })).json()).toMatchObject({ occurrenceId: secondOccurrenceId, revision: 1, crop: null, annotations: [] })
    const conflict = await app.inject({ method: 'PUT', url, payload: { expectedRevision: 0, state } })
    expect(conflict.statusCode).toBe(409)
    const invalid = await app.inject({
      method: 'PUT', url, payload: { expectedRevision: 1, state: { ...state, crop: { x: -1, y: 0, width: 20, height: 20 } } },
    })
    expect(invalid.statusCode).toBe(400)
    const invalidAnnotation = await app.inject({
      method: 'PUT', url, payload: { expectedRevision: 1, state: { ...state, annotations: [{ ...state.annotations[0], type: 'star' }] } },
    })
    expect(invalidAnnotation.statusCode).toBe(400)
    expect((await app.inject({ method: 'GET', url: `/api/documents/${document.id}/images/${randomUUID()}/edits` })).statusCode).toBe(404)

    const originalAsset = (await app.inject({ method: 'GET', url: source.images[0].displayUrl })).rawPayload
    await app.close()
    database.close()
    database = openDatabase(join(storageDirectory, 'test.sqlite'))
    app = await createApp(database, storageDirectory, false, 1_000_000)
    const restored = await app.inject({ method: 'GET', url })
    expect(restored.json()).toMatchObject({ ...state, revision: 1 })
    expect((await app.inject({ method: 'GET', url: source.images[0].displayUrl })).rawPayload).toEqual(originalAsset)
    const reset = await app.inject({ method: 'DELETE', url: `${url}?expectedRevision=1` })
    expect(reset.statusCode).toBe(200)
    expect(reset.json()).toMatchObject({ revision: 2, crop: null, annotations: [] })
    expect((await app.inject({ method: 'PUT', url, payload: { expectedRevision: 1, state } })).statusCode).toBe(409)
  })

  it('persists Markdown per document and rejects stale revisions', async () => {
    const list = (await app.inject({ method: 'GET', url: '/api/documents' })).json().documents
    const [first, second] = list as Array<{ id: string }>
    const original = await app.inject({ method: 'GET', url: `/api/documents/${first.id}` })
    const editedMarkdown = `${original.json().markdown}\n\nPersisted edit.`
    const saved = await app.inject({ method: 'PUT', url: `/api/documents/${first.id}`, payload: { expectedRevision: 1, markdown: editedMarkdown } })
    expect(saved.statusCode).toBe(200)
    expect(saved.json().revision).toBe(2)
    expect(saved.json().markdown).toBe(editedMarkdown)
    const conflict = await app.inject({ method: 'PUT', url: `/api/documents/${first.id}`, payload: { expectedRevision: 1, markdown: 'stale content' } })
    expect(conflict.statusCode).toBe(409)
    expect(conflict.json().error.code).toBe('revision_conflict')
    expect((await app.inject({ method: 'GET', url: `/api/documents/${second.id}` })).json().markdown).not.toContain('Persisted edit.')
  })

  it('accepts a real Lexical heading edit while retaining every image occurrence', async () => {
    const first = (await app.inject({ method: 'GET', url: '/api/documents' })).json().documents[0] as { id: string }
    const apiDocument = (await app.inject({ method: 'GET', url: `/api/documents/${first.id}` })).json()
    const document = { ...apiDocument, preserveImageIdentity: true }
    const editor = buildEditorFromExtensions(createEditorExtension(document))
    await MarkdownService.importDocument(editor, document)
    editor.update(() => {
      const heading = $getRoot().getFirstChild()
      if (!(heading instanceof HeadingNode)) throw new Error('Fixture heading did not import.')
      const text = heading.getFirstChild()
      if (!$isTextNode(text)) throw new Error('Heading text did not import.')
      text.setTextContent('Edited heading saved through API')
    }, { discrete: true })
    const markdown = MarkdownService.exportDocument(editor)
    const response = await app.inject({ method: 'PUT', url: `/api/documents/${first.id}`, payload: { expectedRevision: 1, markdown } })

    expect(response.statusCode).toBe(200)
    expect(response.json().markdown).toContain('# Edited heading saved through API')
    expect(response.json().images).toHaveLength(document.images.length)
    expect([...response.json().markdown.matchAll(/markframe-occurrence:([0-9a-f-]{36})/g)].map((match) => match[1]))
      .toEqual(document.images.map((image: { id: string }) => image.id))
  })

  it('keeps occurrence IDs attached to image references after reordering and reload', async () => {
    const first = (await app.inject({ method: 'GET', url: '/api/documents' })).json().documents[0] as { id: string }
    const document = (await app.inject({ method: 'GET', url: `/api/documents/${first.id}` })).json()
    const lines = document.markdown.match(/^!\[[^\n]+$/gm) as string[]
    const reordered = document.markdown.replace(lines[0], '__IMAGE_A__').replace(lines[1], lines[0]).replace('__IMAGE_A__', lines[1])
    const response = await app.inject({ method: 'PUT', url: `/api/documents/${first.id}`, payload: { expectedRevision: 1, markdown: reordered } })
    expect(response.statusCode).toBe(200)
    const reloaded = (await app.inject({ method: 'GET', url: `/api/documents/${first.id}` })).json()
    const ids = [...reloaded.markdown.matchAll(/markframe-occurrence:([0-9a-f-]{36})/g)].map((match) => match[1])
    const originalIds = [...document.markdown.matchAll(/markframe-occurrence:([0-9a-f-]{36})/g)].map((match) => match[1])
    expect(ids).toEqual([originalIds[1], originalIds[0], originalIds[2]])
  })

  it('rejects malformed IDs, unknown documents, invalid image references, and traversal', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/documents/not-an-id' })).statusCode).toBe(400)
    expect((await app.inject({ method: 'GET', url: `/api/documents/${randomUUID()}` })).statusCode).toBe(404)
    const first = (await app.inject({ method: 'GET', url: '/api/documents' })).json().documents[0] as { id: string }
    const document = (await app.inject({ method: 'GET', url: `/api/documents/${first.id}` })).json()
    const invalidMarkdown = document.markdown.replace(document.images[0].markdownSrc, '../outside.png')
    const invalidSave = await app.inject({ method: 'PUT', url: `/api/documents/${first.id}`, payload: { expectedRevision: 1, markdown: invalidMarkdown } })
    expect(invalidSave.statusCode).toBe(400)
    expect(invalidSave.json().error.code).toBe('invalid_image_reference')

    const assetId = document.images[0].assetId as string
    database.prepare('UPDATE image_assets SET storage_name = ? WHERE id = ?').run('../outside.txt', assetId)
    const traversal = await app.inject({ method: 'GET', url: `/api/assets/${assetId}` })
    expect(traversal.statusCode).toBe(404)
    expect(statSync(fixtureDirectory).isDirectory()).toBe(true)
  })
})

async function upload(documentId: string, filename: string, content: Buffer, mimeType: string) {
  const boundary = `markframe-${randomUUID()}`
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])
  return app.inject({
    method: 'POST',
    url: `/api/documents/${documentId}/assets`,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: body,
  })
}

it('accepts image examples in code but checks live Markdown references', async () => {
  const { id } = (await app.inject({ url: '/api/documents' })).json().documents[0]
  const example = '![example](./images/missing.png)'
  const markdown = ['`' + example + '`', '', '~~~md', example, '~~~'].join('\n')
  const url = '/api/documents/' + id
  const save = await app.inject({ method: 'PUT', url, payload: { expectedRevision: 1, markdown } })
  expect(save.statusCode).toBe(200)
  const invalid = await app.inject({ method: 'PUT', url, payload: { expectedRevision: 2, markdown: example } })
  expect(invalid.statusCode).toBe(400)
  expect((await app.inject({ url })).json().markdown).toBe(markdown)
  expect(database.pragma('integrity_check', { simple: true })).toBe('ok')
  expect(database.pragma('foreign_key_check')).toEqual([])
})

it('rejects incomplete and excessively large pixel dimensions before storing uploads', async () => {
  const { id } = (await app.inject({ url: '/api/documents' })).json().documents[0]
  const png = readFileSync(join(fixtureDirectory, '01-sso-onboarding-guide/images/workspace-security-settings.png'))
  expect((await upload(id, 'partial.png', png.subarray(0, -24), 'image/png')).statusCode).toBe(415)
  png.writeUInt32BE(30000, 16)
  expect((await upload(id, 'wide.png', png, 'image/png')).statusCode).toBe(413)
  expect(database.prepare('SELECT count(*) FROM image_assets').pluck().get()).toBe(10)
})

it('reports malformed JSON as a client error without changing the revision', async () => {
  const { id } = (await app.inject({ url: '/api/documents' })).json().documents[0]
  const url = '/api/documents/' + id
  const response = await app.inject({ url, method: 'PUT', headers: { 'content-type': 'application/json' }, payload: '{' })
  expect(response.statusCode).toBe(400)
  expect((await app.inject({ url })).json().revision).toBe(1)
})
