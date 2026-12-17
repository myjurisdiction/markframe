import { rename, unlink, writeFile } from 'node:fs/promises'
import { BrowserDisconnected, type PdfExportService } from '../pdf/PdfExportService'
import { ApiError } from '../services/DocumentService'
import type { Claim, ExportJobService } from './ExportJobService'

export type Renderer = Pick<PdfExportService, 'generate' | 'close'>

export class ExportWorker {
  constructor(
    private jobs: ExportJobService,
    private renderer: Renderer,
  ) {}

  async run(job: Claim) {
    const output = this.jobs.path(job.id)
    const temp = output + '.part'
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.jobs.config.timeoutMs)
    let writing = false
    try {
      const pdf = await this.renderer.generate(JSON.parse(job.snapshot), controller.signal)
      controller.signal.throwIfAborted()
      writing = true
      await writeFile(temp, pdf, { flag: 'wx', mode: 0o600, signal: controller.signal })
      controller.signal.throwIfAborted()
      await rename(temp, output)
    } catch (error) {
      await unlink(temp).catch((cause: NodeJS.ErrnoException) => {
        if (cause.code !== 'ENOENT') console.error('Failed to clean up partial export', cause)
      })
      if (controller.signal.aborted) this.jobs.fail(job, 'timeout', 'PDF rendering timed out. Please try again.')
      else if (writing)
        this.jobs.fail(job, 'output_failed', 'Could not save the PDF. Check available disk space and try again.')
      else if (error instanceof BrowserDisconnected)
        this.jobs.fail(job, 'browser_disconnected', 'The PDF browser stopped unexpectedly. Please retry.', true)
      else if (error instanceof ApiError && error.statusCode < 500) this.jobs.fail(job, error.code, error.message)
      else
        this.jobs.fail(
          job,
          'export_failed',
          'Could not generate the PDF. Check the document images and try again.',
        )
      return
    } finally {
      clearTimeout(timer)
    }
    this.jobs.complete(job.id)
  }
}
