import { chromium } from 'playwright'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
import { openDatabase } from '../../server/db/database'
import { seedFixtures } from '../../server/services/FixtureSeeder'
import { createApp } from '../../server/app'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import assert from 'node:assert/strict'
const storage = mkdtempSync(join(tmpdir(), 'mf-browser-'))
const db = openDatabase(join(storage, 'test.sqlite'))
seedFixtures(db, resolve('fixtures/markdown-editor-samples'), storage)
const api = await createApp(db, storage, false)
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
  const pdf = page.getByRole('button', { name: 'Download PDF' })
  assert.ok(await pdf.isDisabled())
  const downloaded = page.waitForEvent('download')
  await page.route('**/pdf', async (route) => {
    const response = await route.fetch()
    await new Promise((r) => setTimeout(r, 500))
    await route.fulfill({ response })
  })
  await pdf.click()
  assert.ok(await page.getByText('Preparing PDF…').isDisabled())
  await editor.focus()
  await page.keyboard.insertText('DuringExport ')
  const download = await downloaded
  const task = getDocument({ data: new Uint8Array(readFileSync(await download.path())) })
  const doc = await task.promise
  const text = (await (await doc.getPage(1)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('')
  assert.ok(text.includes('BeforeExport') && !text.includes('DuringExport'))
  assert.ok((await editor.innerText()).includes('DuringExport'))
  await task.destroy()
  await page.unroute('**/pdf')
  await page.route('**/pdf', (route) => route.fulfill({ status: 500, body: 'Failed' }))
  await pdf.click()
  await page.getByText('PDF export failed. Please try again.').waitFor()
  assert.ok(await pdf.isEnabled())
  console.log(
    'Verified autosave gating, download, pending editing and error recovery',
    download.suggestedFilename(),
  )
} finally {
  await browser.close()
  await server.close()
  await api.close()
  db.close()
  rmSync(storage, { recursive: true, force: true })
}
