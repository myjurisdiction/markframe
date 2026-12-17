import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium, type Browser, type Page } from 'playwright'
import type { ImageEditState } from '../../shared/imageEdits'
import type { AssetService } from '../services/AssetService'
import { renderMarkdown } from './markdown'
import { margin, printCss } from './print'
import type { PdfSnapshot } from './snapshot'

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

export class BrowserDisconnected extends Error {}

export class PdfExportService {
  private client?: Promise<string>

  private browser?: Promise<Browser>

  constructor(private assets: AssetService) {}

  private async launch() {
    try {
      const browser = await chromium.launch({
        headless: true,
        timeout: 20000,
        handleSIGINT: false,
        handleSIGTERM: false,
      })
      browser.once('disconnected', () => {
        this.browser = undefined
      })
      return browser
    } catch (error) {
      this.browser = undefined
      throw error
    }
  }

  async close() {
    const browser = await this.browser
    await browser?.close()
  }

  async generate(snapshot: PdfSnapshot, signal: AbortSignal) {
    const { body, images } = renderMarkdown(snapshot)
    const files = new Map<string, { path: string; mimeType: string }>()
    const origin = 'https://markframe.invalid'
    for (const image of images) {
      signal.throwIfAborted()
      files.set(origin + '/assets/' + image.assetId, await this.assets.resolveStoredAsset(image.asset))
    }
    const script = await (this.client ??= bundlePrintClient())
    signal.throwIfAborted()
    const browser = await (this.browser ??= this.launch())
    signal.throwIfAborted()
    const context = await browser
      .newContext({
        viewport: { width: 794, height: 1123 },
        deviceScaleFactor: 1,
        locale: 'en-US',
        timezoneId: 'UTC',
        serviceWorkers: 'block',
        reducedMotion: 'reduce',
      })
      .catch((error) => {
        if (!browser.isConnected()) throw new BrowserDisconnected()
        throw error
      })
    // Closing a context while newPage() is in flight can leave that promise
    // unresolved. Race the full page operation and always await context cleanup.
    let interrupt!: (reason: Error) => void
    const interrupted = new Promise<never>((_, reject) => {
      interrupt = reject
    })
    const cancel = () => interrupt(signal.reason)
    const disconnected = () => interrupt(new BrowserDisconnected())
    const print = async () => {
      const page = await context.newPage()
      page.once('crash', disconnected)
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
      return await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: false,
        margin: { top: margin, bottom: margin, left: margin, right: margin },
        tagged: true,
      })
    }
    try {
      signal.throwIfAborted()
      signal.addEventListener('abort', cancel, { once: true })
      browser.once('disconnected', disconnected)
      return await Promise.race([print(), interrupted])
    } catch (error) {
      if (!browser.isConnected()) throw new BrowserDisconnected()
      throw error
    } finally {
      browser.off('disconnected', disconnected)
      signal.removeEventListener('abort', cancel)
      await context.close().catch(error => {
        if (browser.isConnected()) console.error('Could not close the export context', error)
      })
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
