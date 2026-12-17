import type Database from 'better-sqlite3'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium, type Page } from 'playwright'
import type { ImageEditState } from '../../shared/imageEdits'
import type { AssetService } from '../services/AssetService'
import { renderMarkdown } from './markdown'
import { margin, printCss } from './print'
import { captureSnapshot } from './snapshot'

async function bundlePrintClient() {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('../../src/pdfPrint.ts', import.meta.url))],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'markframePrint',
  })
  return bundle.outputFiles[0].text
}

export class PdfExportService {
  private client?: Promise<string>

  constructor(
    private db: Database.Database,
    private assets: AssetService,
  ) {}

  async generate(id: string, expectedRevision: number) {
    const snapshot = captureSnapshot(this.db, id, expectedRevision)
    const { body, images } = renderMarkdown(snapshot)
    const files = new Map<string, { path: string; mimeType: string }>()
    const origin = 'https://markframe.invalid'
    for (const image of images) {
      files.set(origin + '/assets/' + image.assetId, await this.assets.resolveStoredAsset(image.asset))
    }
    const script = await (this.client ??= bundlePrintClient())
    const browser = await chromium.launch({ headless: true, timeout: 20000 })
    const timer = setTimeout(() => void browser.close().catch(() => {}), 60000)
    try {
      const page = await browser.newPage({
        viewport: { width: 794, height: 1123 },
        deviceScaleFactor: 1,
        locale: 'en-US',
        timezoneId: 'UTC',
        serviceWorkers: 'block',
        reducedMotion: 'reduce',
      })
      await page.emulateMedia({ media: 'print' })
      await page.route('**/*', (route) => {
        const url = route.request().url()
        if (url === origin + '/')
          return route.fulfill({
            contentType: 'text/html; charset=utf-8',
            body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${printCss}</style></head><body>${body}</body></html>`,
          })
        const file = files.get(url)
        if (!file) return route.abort()
        return route.fulfill({ path: file.path, contentType: file.mimeType }).catch(() => route.abort())
      })
      await page.goto(origin)
      await page.addScriptTag({ content: script })
      await preparePage(
        page,
        images.map((image) => image.edit),
      )
      const pdf = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: false,
        margin: { top: margin, bottom: margin, left: margin, right: margin },
        tagged: true,
      })
      return { pdf, revision: snapshot.revision }
    } finally {
      clearTimeout(timer)
      await browser.close()
    }
  }
}

async function preparePage(page: Page, images: ImageEditState[]) {
  await page.evaluate(
    ({ images, margin }) => {
      const client = globalThis as unknown as {
        markframePrint: { prepare(states: typeof images, margin: string): Promise<void> }
      }
      return client.markframePrint.prepare(images, margin)
    },
    { images, margin },
  )
}
