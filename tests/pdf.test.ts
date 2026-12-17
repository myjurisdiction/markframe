import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { createCanvas, DOMMatrix } from '@napi-rs/canvas'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { openDatabase } from '../server/db/database'
import { seedFixtures } from '../server/services/FixtureSeeder'
import { createApp } from '../server/app'
import { DocumentService } from '../server/services/DocumentService'
import { AssetService } from '../server/services/AssetService'
import { ImageEditService } from '../server/services/ImageEditService'
import { captureSnapshot } from '../server/pdf/snapshot'
import { renderMarkdown } from '../server/pdf/markdown'

let storage: string
let db: ReturnType<typeof openDatabase>
let app: Awaited<ReturnType<typeof createApp>>
let docs: DocumentService
let ids: string[]

beforeEach(async () => {
  storage = mkdtempSync(join(tmpdir(), 'markframe-pdf-'))
  db = openDatabase(join(storage, 'test.sqlite'))
  seedFixtures(db, resolve('fixtures/markdown-editor-samples'), storage)
  app = await createApp(db, storage, false)
  docs = new DocumentService(db)
  ids = docs.list().map((row) => String(row.id))
})

afterEach(async () => {
  await app.close()
  db.close()
  rmSync(storage, { recursive: true, force: true })
})

async function request(id: string, expectedRevision = 1) {
  const accepted = await app.inject({ method:'POST', url:'/api/documents/'+id+'/exports', payload:{expectedRevision} })
  if (accepted.statusCode !== 202) return accepted
  const url = '/api/exports/'+accepted.json().id
  for (;;) {
    const status = await app.inject({url})
    if (status.json().status === 'completed') return app.inject({url:url+'/download'})
    if (status.json().status === 'failed') return status
    await new Promise(resolve=>setTimeout(resolve,30))
  }
}

async function inspect(bytes: Buffer, checkImage?: (pixels: Uint8Array, width: number) => void) {
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true })
  try {
    const pdf = await task.promise
    const pages = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const viewport = page.getViewport({ scale: 1 })
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
      await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise
      const text = (await page.getTextContent()).items.map((item) => ('str' in item ? item.str : '')).join('')
      const ops = await page.getOperatorList()
      // Follow the PDF graphics state to check each painted image, including
      // its physical bounds on the page (embedded dimensions alone miss clipping).
      let matrix = new DOMMatrix()
      const stack: DOMMatrix[] = []
      const images: number[][] = []
      for (const [index, op] of ops.fnArray.entries()) {
        const args = ops.argsArray[index]
        if (op === OPS.save) stack.push(matrix)
        if (op === OPS.restore) matrix = stack.pop()!
        if (op === OPS.transform) matrix = matrix.multiply(new DOMMatrix(args))
        if (op !== OPS.paintImageXObject) continue
        const [, width, height] = args
        images.push([width, height])
        expect(Math.abs(matrix.a / matrix.d)).toBeCloseTo(width / height, 2)
        for (const x of [matrix.e, matrix.e + matrix.a]) {
          expect(x).toBeGreaterThan(42)
          expect(x).toBeLessThan(viewport.width - 42)
        }
        for (const y of [matrix.f, matrix.f + matrix.d]) {
          expect(y).toBeGreaterThan(42)
          expect(y).toBeLessThan(viewport.height - 42)
        }
      }
      if (checkImage) {
        const index = ops.fnArray.indexOf(OPS.paintImageXObject)
        if (index >= 0) {
          const image = await new Promise<{ data: Uint8Array; width: number }>((resolve) =>
            page.objs.get(ops.argsArray[index][0], resolve),
          )
          checkImage(image.data, image.width)
        }
      }
      const hash = createHash('sha256').update(canvas.data()).digest('hex')
      pages.push({ text, images, hash })
      page.cleanup()
    }
    return pages
  } finally {
    await task.destroy()
  }
}

it('exports all fixture occurrences once at source resolution, with reproducible text and pixels', async () => {
  for (const id of ids) {
    const snapshot = captureSnapshot(db, id, 1)
    expect(renderMarkdown(snapshot).images.map((i) => i.id)).toEqual(snapshot.images.map((i) => i.id))
    const response = await request(id)
    expect(response.statusCode, response.statusCode === 200 ? '' : response.body).toBe(200)
    expect(response.headers['content-type']).toContain('application/pdf')
    expect(response.headers['content-disposition']).toContain('attachment')
    const pages = await inspect(response.rawPayload)
    expect(pages).toHaveLength([4, 8, 5][ids.indexOf(id)])
    expect(pages.flatMap((p) => p.images)).toEqual(snapshot.images.map((i) => [i.width, i.height]))
    expect(pages.every((p) => p.text.trim() || p.images.length)).toBe(true)
    expect(await inspect((await request(id)).rawPayload)).toEqual(pages)
  }
}, 90000)

it('rejects missing, malformed and stale documents and takes detached snapshots', async () => {
  expect((await request('bad')).statusCode).toBe(400)
  expect((await request(randomUUID())).statusCode).toBe(404)
  const before = captureSnapshot(db, ids[0], 1)
  docs.save(ids[0], 1, 'New revision')
  expect((await request(ids[0])).statusCode).toBe(409)
  expect(renderMarkdown(before).images.length).toBe(3)
  expect(db.inTransaction).toBe(false)
})

it('prints semantic GFM and excludes scripts and unsafe links', async () => {
  const sample = [
    '# Heading',
    'Paragraph **bold** *italic* `inline` [safe](https://example.org)',
    '> Quote',
    '3. Third\n   - Child',
    '- [x] Done\n- [ ] Later',
    '| Label | Value |\n|---|---|\n| Item | Result |',
    '```ts\nif (ready) {\n  run()\n}\n```',
    '<script>alert(1)</script>',
    '[unsafe](javascript:alert)',
  ].join('\n\n')
  docs.save(ids[0], 1, sample)
  const { body } = renderMarkdown(captureSnapshot(db, ids[0], 2))
  for (const fragment of [
    '<h1>',
    '<strong>',
    '<em>',
    '<code>',
    '<blockquote>',
    '<ol start="3">',
    '<ul>',
    'type="checkbox"',
    'checked',
    '<table>',
    'language-ts',
    'href="https://example.org"',
    '  run()',
  ]) {
    expect(body).toContain(fragment)
  }
  expect(body).not.toMatch(/<script|javascript:/)
  const pages = await inspect((await request(ids[0], 2)).rawPayload)
  expect(pages).toHaveLength(1)
  for (const value of ['Heading', 'Paragraph', 'Result', 'if (ready)', 'run()', 'Quote'])
    expect(pages[0].text).toContain(value)
}, 20000)

it('flattens only the edited crop, with real blur and aligned vectors, and leaves the upload intact', async () => {
  const id = ids[0]
  const source = createCanvas(600, 400)
  const ctx = source.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, 600, 400)
  ctx.fillStyle = 'black'
  for (let x = 100; x < 200; x += 4) ctx.fillRect(x, 100, 2, 100)
  const bytes = source.toBuffer('image/png')
  const assets = new AssetService(db, storage)
  const image = await assets.createUploadedImage(id, 'sample.png', bytes)
  const edits = new ImageEditService(db)
  const { revision, updatedAt, ...empty } = edits.get(id, image.id)
  expect(updatedAt).toBeNull()
  const style = { strokeColor: '#ff0000', strokeWidth: 6, fillColor: null }
  const box = (x: number, y: number) => ({ id: randomUUID(), geometry: { x, y, width: 100, height: 100 } })
  edits.save(id, image.id, revision, {
    ...empty,
    crop: { x: 100, y: 100, width: 400, height: 200 },
    annotations: [
      { ...box(100, 100), type: 'blur', intensity: 8 },
      { ...box(220, 120), type: 'rectangle', style },
      { ...box(350, 120), type: 'ellipse', style },
      { ...box(220, 190), type: 'arrow', style, flipX: false, flipY: false },
      {
        ...box(350, 230),
        type: 'text',
        text: 'Test',
        style: { color: '#ff0000', fontSize: 26, fontFamily: 'Arial', fontWeight: 'normal' },
      },
    ],
  })
  docs.save(id, 1, `![sample](${image.markdownSrc} "markframe-occurrence:${image.id}")`)
  let checked = false
  const result = await inspect((await request(id, 2)).rawPayload, (data, width) => {
    const channels = data.length / (width * 200)
    const rgb = (x: number, y: number) =>
      Array.from(data.slice((y * width + x) * channels, (y * width + x) * channels + 3))
    for (let x = 40; x < 60; x++) {
      expect(rgb(x, 50)[0]).toBeGreaterThan(90)
      expect(rgb(x, 50)[0]).toBeLessThan(170)
    }
    for (const [x, y] of [
      [120, 40],
      [300, 20],
      [170, 140],
    ])
      expect(rgb(x, y)).toEqual([255, 0, 0])
    expect(Array.from({ length: 60 }, (_, x) => rgb(250 + x, 145)[1]).some((value) => value < 100)).toBe(true)
    checked = true
  })
  expect(checked).toBe(true)
  expect(result.flatMap((p) => p.images)).toEqual([[400, 200]])
  edits.reset(id, image.id, 1)
  expect((await inspect((await request(id, 2)).rawPayload))[0].images).toEqual([[600, 400]])
  expect(readFileSync((await assets.getAssetPath(image.assetId)).path).equals(bytes)).toBe(true)
}, 30000)

it('keeps headings with content across pages and fits a tall screenshot below its heading', async () => {
  const id = ids[2]
  const image = docs.get(id).images.find((i) => i.height === 3740)!
  const lines = Array.from({ length: 100 }, (_, i) => 'Row' + i)
  const markdown = [
    ...lines.slice(0, 25).map((line) => '## Title' + line + '\n\nBody' + line),
    '## Tall screenshot',
    `![Tall](${image.markdownSrc} "markframe-occurrence:${image.id}")`,
    '## Table',
    '|Key|Value|\n|---|---|\n' + lines.map((line) => '|' + line + '|Value|').join('\n'),
    '## Code',
    '```\n' + lines.map((line) => '  call' + line + '()').join('\n') + '\n```',
  ].join('\n\n')
  docs.save(id, 1, markdown)
  const pages = await inspect((await request(id, 2)).rawPayload)
  for (const line of lines.slice(0, 25)) {
    expect(pages.find((p) => p.text.includes('Title' + line))?.text).toContain('Body' + line)
  }
  expect(pages.filter((p) => p.images.length)).toHaveLength(1)
  expect(pages.find((p) => p.images.length)?.text).toContain('Tall screenshot')
  expect(pages.some((p) => p.text.includes('Row99'))).toBe(true)
  expect(pages.at(-1)?.text).toContain('callRow99()')
}, 30000)

it('closes the context after image decode failure without exposing storage paths', async () => {
  const id = ids[0]
  const assets = new AssetService(db, storage)
  const original = createCanvas(20, 20).toBuffer('image/png')
  const image = await assets.createUploadedImage(id, 'truncated.png', original.subarray(0, 30))
  docs.save(id, 1, `![bad](${image.markdownSrc} "markframe-occurrence:${image.id}")`)
  const launch = vi.spyOn(chromium, 'launch')
  try {
    const response = await request(id, 2)
    expect(response.json().status).toBe('failed')
    expect(response.json().attempts).toBe(1)
    expect(response.body).not.toContain(storage)
    const browser = await launch.mock.results[0].value
    expect(browser.contexts()).toHaveLength(0)
    await app.close()
    expect(browser.isConnected()).toBe(false)
  } finally {
    launch.mockRestore()
  }
}, 20000)
