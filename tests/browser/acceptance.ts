import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { openDatabase } from '../../server/db/database'
import { seedFixtures } from '../../server/services/FixtureSeeder'
import { createApp } from '../../server/app'
import { DocumentService } from '../../server/services/DocumentService'
import { ImageEditService } from '../../server/services/ImageEditService'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const storage = mkdtempSync(join(tmpdir(), 'markframe-walkthrough-'))
const db = openDatabase(join(storage, 'workspace.sqlite'))
const samples = resolve('fixtures/markdown-editor-samples')
seedFixtures(db, samples, storage)
const docs = new DocumentService(db)
const edits = new ImageEditService(db)
const id = String(docs.list()[0].id)
const api = await createApp(db, storage, false)
const backend = await api.listen({ host: '127.0.0.1', port: 0 })
const vite = await createServer({
  server: { host: '127.0.0.1', port: 5195, proxy: { '/api': { target: backend } } },
})
await vite.listen()
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 850 } })
const errors: Error[] = []
page.on('pageerror', (e) => errors.push(e))
page.setDefaultTimeout(9000)
const editor = page.locator('.editor-content')
const button = (name: string) => page.getByRole('button', { name, exact: true })
const toolbar = page.locator('.screenshot-toolbar')
const canvas = page.locator('.upper-canvas')
const save = async () => page.locator('.resolved-badge').filter({ hasText: /saved/i }).waitFor()
async function capture(name: string) {
  if (process.env.MARKFRAME_QA_DIR)
    await page.screenshot({ path: join(process.env.MARKFRAME_QA_DIR, name + '.png') })
}
async function drag(x: number, y: number, x2: number, y2: number) {
  const bounds = await canvas.boundingBox()
  assert.ok(bounds)
  await page.mouse.move(bounds.x + x * bounds.width, bounds.y + y * bounds.height)
  await page.mouse.down()
  await page.mouse.move(bounds.x + x2 * bounds.width, bounds.y + y2 * bounds.height, { steps: 8 })
  await page.mouse.up()
}
async function checkpoint(n: number) {
  await button('Save Version').click()
  await button('Save checkpoint').click()
  await page.getByText('Version ' + n + ' saved', { exact: true }).waitFor()
}
try {
  await page.goto(vite.resolvedUrls!.local[0])
  const options = page.locator('.document-option')
  for (const [index, count] of [3, 4, 3].entries()) {
    await options.nth(index).click()
    await editor
      .locator('img')
      .nth(count - 1)
      .waitFor({ state: 'attached' })
    await editor
      .locator('img')
      .evaluateAll((images) => Promise.all(images.map((i) => (i as HTMLImageElement).decode())))
    assert.equal(await editor.locator('img').count(), count)
    if (index === 0) await capture('workspace')
    if (index > 0) {
      const large = editor.locator('img').nth(index === 1 ? 1 : 0)
      await large.click()
      await canvas.waitFor()
      await page.waitForFunction(() => document.querySelector('.upper-canvas')!.clientHeight > 200)
      await capture(index === 1 ? 'logs' : 'checkout')
      await button('Cancel').click()
    }
  }
  await options.first().click()
  await editor.locator('h1').waitFor()
  await editor.focus()
  await editor.locator('p').first().click()
  await editor
    .locator('p')
    .first()
    .evaluate((p) => window.getSelection()!.collapse(p, p.childNodes.length))
  await page.keyboard.press('Enter')
  await page.keyboard.type('## QA walkthrough')
  await editor.locator('h2').filter({ hasText: 'QA walkthrough' }).waitFor()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Insert here')
  await save()
  await page.reload()
  await editor.getByText('Insert here').click()
  await page.keyboard.press('End')
  const sample = join(samples, '02-webhook-delivery-runbook/images/delivery-logs-4k.png')
  const picker = page.waitForEvent('filechooser')
  await button('Insert image').click()
  await (await picker).setFiles(sample)
  const upload = editor.locator('img[alt="delivery-logs-4k"]')
  await upload.waitFor()
  await save()
  const doc = docs.get(id)
  const image = doc.images.find((img) => img.altText === 'delivery-logs-4k')!
  assert.ok(doc.markdown.indexOf(image.id) > doc.markdown.indexOf('Insert here'))
  await upload.click()
  await canvas.waitFor()
  for (const [tool, x] of [
    ['Rectangle', 0.08],
    ['Ellipse', 0.32],
    ['Arrow', 0.55],
    ['Blur', 0.76],
  ] as const) {
    await button(tool).click()
    await drag(x, 0.15, x + 0.15, 0.32)
  }
  await button('Crop').click()
  await drag(0.03, 0.04, 0.97, 0.94)
  await button('Reset crop').waitFor()
  await button('Text').click()
  await canvas.click({ position: { x: 220, y: 260 } })
  const text = page.getByLabel('Selected text')
  await text.fill('QA note')
  await button('Select').click()
  await capture('annotated')
  await page.route('**/edits', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 500, json: { error: { message: 'Save interrupted' } } })
      : route.continue(),
  )
  await button('Save edits').click()
  await page.getByText('Save interrupted').waitFor()
  assert.equal(edits.get(id, image.id).revision, 0)
  await page.unroute('**/edits')
  await button('Save edits').click()
  await page.locator('.screenshot-modal').waitFor({ state: 'hidden' })
  const state = edits.get(id, image.id)
  assert.deepEqual(
    state.annotations.map((a) => a.type),
    ['rectangle', 'ellipse', 'arrow', 'blur', 'text'],
  )
  assert.ok(state.crop)
  assert.equal(state.annotations.find((a) => a.type === 'text')?.text, 'QA note')
  await checkpoint(1)
  const metadata = '**/images/' + image.id + '/edits'
  await page.route(metadata, (route) => route.abort())
  await page.reload()
  await button('Screenshot unavailable · Retry preview').waitFor()
  assert.equal(await upload.count(), 0)
  await page.unroute(metadata)
  await button('Screenshot unavailable · Retry preview').click()
  await page.waitForFunction(() =>
    document.querySelector<HTMLImageElement>('img[alt="delivery-logs-4k"]')?.src.startsWith('blob:'),
  )
  await upload.focus()
  await page.keyboard.press('Enter')
  await canvas.waitFor()
  await drag(0.16, 0.22, 0.2, 0.46)
  await toolbar.getByText('Delete', { exact: true }).click()
  await button('Undo').click()
  await button('Save edits').click()
  await page.locator('.screenshot-modal').waitFor({ state: 'hidden' })
  const moved = edits.get(id, image.id)
  assert.equal(moved.annotations.length, 5)
  assert.ok(moved.annotations[0].geometry.y > state.annotations[0].geometry.y)
  await checkpoint(2)
  await button('Version History').click()
  await page.getByText('Version 1', { exact: true }).click()
  await page.locator('.version-preview img[src^="blob:"]').waitFor()
  page.once('dialog', (dialog) => dialog.accept())
  await button('Restore version').click()
  await page.getByText(/Restored Version 1 as Version 3/).waitFor()
  assert.deepEqual(edits.get(id, image.id).annotations, state.annotations)
  await editor.locator('h1').waitFor()
  await editor.locator('p').first().click()
  await page.keyboard.insertText('AfterRestore ')
  await checkpoint(4)
  assert.ok(docs.get(id).markdown.includes('AfterRestore'))
  console.log(
    'Verified all samples, Markdown typing, upload, annotations, failure recovery, movement, deletion, undo and version restore.',
  )
  for (const kind of ['paste', 'drop']) {
    await editor.locator('h1').click({ position: { x: 40, y: 12 } })
    await editor.evaluate(async (el, kind) => {
      const data = new DataTransfer()
      const img = el.querySelector('img')!
      const blob = await (await fetch(img.src)).blob()
      data.items.add(new File([blob], kind + '.png', { type: 'image/png' }))
      const target = el.querySelector('h1')!
      const { x, y } = target.getBoundingClientRect()
      target.dispatchEvent(
        kind === 'paste'
          ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
          : new DragEvent('drop', {
              dataTransfer: data,
              bubbles: true,
              cancelable: true,
              clientX: x + 12,
              clientY: y + 15,
            }),
      )
    }, kind)
    await editor.locator('img[alt="' + kind + '"]').waitFor()
    await save()
    assert.ok(docs.get(id).images.some((img) => img.altText === kind))
  }
  console.log('Verified synthetic clipboard and file drop events.')
  const revision = docs.get(id).revision
  const jobs = await Promise.all(
    Array.from({ length: 10 }, async () => {
      const response = await page.request.post(backend + '/api/documents/' + id + '/exports', {
        data: { expectedRevision: revision },
      })
      assert.equal(response.status(), 202)
      return (await response.json()).id as string
    }),
  )
  assert.equal(new Set(jobs).size, 10)
  function processing() {
    return (db.prepare("SELECT count(*) n FROM export_jobs WHERE status='processing'").get() as { n: number })
      .n
  }
  let peak = processing()
  await editor.locator('h2').filter({ hasText: 'QA walkthrough' }).click()
  await page.keyboard.type('DuringBatch ')
  await editor
    .getByText(/DuringBatch/)
    .first()
    .waitFor()
  assert.ok(processing() > 0)
  assert.match(await editor.innerText(), /DuringBatch/)
  for (let i = 0; i < 600; i++) {
    peak = Math.max(peak, processing())
    if (!processing() && !db.prepare("SELECT 1 FROM export_jobs WHERE status='pending'").get()) break
    await delay(75)
  }
  assert.equal(peak, 2)
  for (const job of jobs) {
    const url = backend + '/api/exports/' + job
    assert.equal((await (await page.request.get(url)).json()).status, 'completed')
    const response = await page.request.get(url + '/download')
    assert.equal(response.status(), 200)
    if (job === jobs[0]) {
      const task = getDocument({ data: new Uint8Array(await response.body()) })
      const pdf = await task.promise
      assert.ok(pdf.numPages > 1)
      const content = (await (await pdf.getPage(1)).getTextContent()).items
        .map((i) => ('str' in i ? i.str : ''))
        .join('')
      assert.ok(content.includes('AfterRestore'))
      assert.ok(!content.includes('DuringBatch'))
      await task.destroy()
    }
  }
  await save()
  assert.ok(docs.get(id).markdown.includes('DuringBatch'))
  console.log(
    'Ten unique exports completed and downloaded. Peak processing',
    peak,
    'with simultaneous editing and autosave.',
  )
  const path = '**/api/documents/' + id
  await page.route(path, (route) => (route.request().method() === 'PUT' ? route.abort() : route.continue()))
  await editor.locator('h2').filter({ hasText: 'DuringBatch' }).click()
  await page.keyboard.type('LocalDraft')
  await page.getByText('Save failed · draft retained').waitFor()
  assert.ok(!docs.get(id).markdown.includes('LocalDraft'))
  await options.last().click()
  await options.first().click()
  await editor
    .getByText(/LocalDraft/)
    .first()
    .waitFor()
  await page.unroute(path)
  await editor.locator('h2').filter({ hasText: 'LocalDraft' }).click()
  await page.keyboard.type('Retry')
  await save()
  assert.ok(docs.get(id).markdown.includes('Retry'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await editor.locator('h1').waitFor()
  await page.locator('.export-history').waitFor()
  await capture('mobile')
  assert.ok((await editor.boundingBox())!.height > 170)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
} catch (error) {
  await capture('error')
  console.error(await page.locator('[role=alert]').allTextContents())
  throw error
} finally {
  await browser.close()
  await vite.close()
  await api.close()
  db.close()
  rmSync(storage, { recursive: true, force: true })
}
