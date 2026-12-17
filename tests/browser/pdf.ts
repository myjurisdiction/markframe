import { chromium } from 'playwright'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
import { openDatabase } from '../../server/db/database'
import { seedFixtures } from '../../server/services/FixtureSeeder'
import { PdfExportService } from '../../server/pdf/PdfExportService'
import { AssetService } from '../../server/services/AssetService'
import { createApp } from '../../server/app'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import assert from 'node:assert/strict'
const storage = mkdtempSync(join(tmpdir(), 'mf-browser-'))
const db = openDatabase(join(storage, 'test.sqlite'))
seedFixtures(db, resolve('fixtures/markdown-editor-samples'), storage)
const renderer = new PdfExportService(new AssetService(db, storage))
let release!: () => void
const gate = new Promise<void>((resolve) => {
  release = resolve
})
let failNext = false
const api = await createApp(db, storage, false, undefined, {
  renderer: {
    async generate(snapshot, signal) {
      await gate
      if (failNext) {
        failNext = false
        throw new Error('Simulated renderer failure')
      }
      return renderer.generate(snapshot, signal)
    },
    close: () => renderer.close(),
  },
})
const backend = await api.listen({ host: '127.0.0.1', port: 0 })
const server = await createServer({
  server: { host: '127.0.0.1', port: 5193, proxy: { '/api': { target: backend } } },
})
await server.listen()
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror', console.error)
  await page.goto(server.resolvedUrls!.local[0])
  const editor = page.locator('.editor-content')
  await editor.getByRole('heading').first().waitFor()
  await editor.focus()
  await page.keyboard.press('Control+Home')
  await page.keyboard.insertText('BeforeExport ')
  const pdf = page.getByRole('button', { name: 'Export PDF' })
  assert.ok(await pdf.isDisabled())
  await pdf.click()
  const processing = page.getByText('Preparing PDF…')
  await processing.waitFor()
  await editor.focus()
  await page.keyboard.insertText('DuringExport ')
  assert.ok((await editor.innerText()).includes('DuringExport'))
  await pdf.click()
  await page.getByText(/Earlier exports/).waitFor()
  await page.reload()
  await processing.first().waitFor()
  await page.getByText(/Earlier exports/).waitFor()
  await editor.getByRole('heading').first().waitFor()
  release()
  await page.locator('.export-history summary').click()
  const links = page.getByRole('link', { name: 'Download PDF' })
  await links.nth(1).waitFor()
  const downloaded = page.waitForEvent('download')
  await links.nth(1).click()
  const download = await downloaded
  const task = getDocument({ data: new Uint8Array(readFileSync(await download.path())) })
  const doc = await task.promise
  const text = (await (await doc.getPage(1)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('')
  assert.ok(text.includes('BeforeExport') && !text.includes('DuringExport'))
  assert.ok((await editor.innerText()).includes('DuringExport'))
  await task.destroy()
  failNext = true
  await pdf.click()
  await page.getByText(/Could not generate the PDF/).waitFor()
  await page.getByRole('button', { name: 'Retry with current revision' }).click()
  await page.locator('.export-history [role=status] a').waitFor()
  await page.route('**/exports', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 429, json: { error: { message: 'Queue full' } } })
      : route.continue(),
  )
  await pdf.click()
  await page.getByText('Queue full').waitFor()
  assert.ok(await pdf.isEnabled())
  console.log(
    'Verified autosave gating, download, pending editing and error recovery',
    download.suggestedFilename(),
  )
} finally {
  release()
  await browser.close()
  await server.close()
  await api.close()
  db.close()
  rmSync(storage, { recursive: true, force: true })
}
