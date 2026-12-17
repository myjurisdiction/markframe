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
  app = await createApp(database, storageDirectory, false)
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
