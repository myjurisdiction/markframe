import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { openDatabase } from '../../server/db/database'
import { seedFixtures } from '../../server/services/FixtureSeeder'
import { createApp } from '../../server/app'
import { DocumentService } from '../../server/services/DocumentService'
import { ImageEditService } from '../../server/services/ImageEditService'
import { VersionService } from '../../server/services/VersionService'

const storage = mkdtempSync(join(tmpdir(), 'mf-version-browser-'))
const db = openDatabase(join(storage, 'test.sqlite'))
seedFixtures(db, resolve('fixtures/markdown-editor-samples'), storage)
const docs = new DocumentService(db)
const id = String(docs.list()[0].id)
const image = docs.get(id).images[0]
const edits = new ImageEditService(db)
const versions = new VersionService(db, storage)
const { revision, updatedAt: _time, ...base } = edits.get(id, image.id)
edits.save(id, image.id, revision, {
  ...base,
  crop: { x: 10, y: 10, width: 360, height: 240 },
  annotations: [
    {
      id: randomUUID(),
      type: 'rectangle',
      geometry: { x: 30, y: 30, width: 80, height: 80 },
      style: { strokeColor: '#ff0000', strokeWidth: 8, fillColor: null },
    },
    { id: randomUUID(), type: 'blur', geometry: { x: 150, y: 10, width: 100, height: 100 }, intensity: 18 },
  ],
})
const api = await createApp(db, storage, false)
const backend = await api.listen({ host: '127.0.0.1', port: 0 })
const server = await createServer({
  server: { host: '127.0.0.1', port: 5194, proxy: { '/api': { target: backend } } },
})
await server.listen()
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const errors: Error[] = []
  page.on('pageerror', (e) => errors.push(e))
  await page.goto(server.resolvedUrls!.local[0])
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const editor = page.locator('.editor-content')
  async function type(text: string) {
    await editor.getByRole('heading').first().waitFor()
    await editor.focus()
    await page.keyboard.press('Control+Home')
    await page.keyboard.insertText(text + ' ')
  }
  await page.route('**/api/documents/' + id, async (route) => {
    if (route.request().method() === 'PUT') await new Promise((r) => setTimeout(r, 300))
    await route.continue()
  })
  await type('CheckpointText')
  await button('Save Version').click()
  await page.getByText('Waiting for autosave…').waitFor()
  assert.ok(await button('Save checkpoint').isDisabled())
  await page.getByPlaceholder('What changed?').fill('Annotated')
  await button('Save checkpoint').click()
  await page.getByText('Version 1 saved').waitFor()
  assert.ok(versions.list(id).versions[0].description === 'Annotated')
  await button('Save Version').click()
  await button('Save checkpoint').click()
  await page.getByText('Already saved as Version 1').waitFor()
  edits.reset(id, image.id, 1)
  await type('Uncheckpointed')
  await button('Version History').click()
  await page.getByText('Waiting for autosave…').waitFor()
  const preview = page.locator('.version-preview')
  await preview.waitFor()
  assert.match(await preview.innerText(), /CheckpointText/)
  assert.doesNotMatch(await preview.innerText(), /Uncheckpointed/)
  assert.match(await editor.innerText(), /Uncheckpointed/)
  assert.equal(await preview.locator('[contenteditable=true],a[href],input:enabled').count(), 0)
  await page.waitForFunction(
    () => document.querySelector<HTMLImageElement>('.version-preview img')?.naturalWidth === 360,
  )
  const pixel = await preview
    .locator('img')
    .first()
    .evaluate((img: HTMLImageElement) => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      return Array.from(ctx.getImageData(20, 40, 1, 1).data)
    })
  assert.deepEqual(pixel, [255, 0, 0, 255])
  assert.equal(versions.list(id).versions.length, 1)
  page.once('dialog', (prompt) => prompt.accept())
  await button('Restore version').click()
  await page.getByText(/Restored Version 1 as Version 3/).waitFor()
  await editor.getByRole('heading').first().waitFor()
  assert.doesNotMatch(await editor.innerText(), /Uncheckpointed/)
  assert.equal(versions.list(id).versions[1].versionType, 'safety_checkpoint')
  await page.reload()
  await button('Version History').click()
  await page.getByText('Version 3 · Current').waitFor()
  await page.getByText('Uncheckpointed', { exact: false }).first().waitFor({ state: 'hidden' })
  await page.getByText('Safety checkpoint', { exact: false }).click()
  await preview
    .getByText(/Uncheckpointed/)
    .first()
    .waitFor()
  await button('Close').click()
  await editor.locator('img').first().click()
  await button('Reset crop').click()
  await button('Undo').click()
  await button('Reset crop').waitFor()
  await button('Redo').click()
  await button('Save edits').click()
  await page.locator('.screenshot-modal').waitFor({ state: 'hidden' })
  assert.equal(edits.get(id, image.id).crop, null)
  assert.equal(edits.get(id, image.id).annotations.length, 2)
  await type('EditableAgain')
  await button('Save Version').click()
  await button('Save checkpoint').click()
  await page.getByText('Version 4 saved').waitFor()
  await page.locator('.document-option').nth(1).click()
  await button('Version History').click()
  await page.getByText(/No versions yet/).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Verified autosave waiting, duplicate prevention, historical pixels, read-only preview, safety, restore, reload, screenshot undo/redo and document isolation.',
  )
} finally {
  await browser.close()
  await server.close()
  await api.close()
  db.close()
  rmSync(storage, { recursive: true, force: true })
}
