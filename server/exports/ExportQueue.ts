import { ExportWorker, type Renderer } from './ExportWorker'
import type { ExportJobService } from './ExportJobService'

export class ExportQueue {
  private worker: ExportWorker
  private running = new Set<Promise<void>>()
  private scheduled?: NodeJS.Immediate
  private retry?: NodeJS.Timeout
  private stopping = false
  private cleanup: NodeJS.Timeout

  constructor(
    private jobs: ExportJobService,
    private renderer: Renderer,
  ) {
    this.worker = new ExportWorker(jobs, renderer)
    jobs.recover()
    jobs.prune()
    this.cleanup = setInterval(() => {
      try {
        jobs.prune()
      } catch (error) {
        console.error('Export retention failed', error)
      }
    }, 60000).unref()
    this.wake()
  }

  // SQLite is the FIFO. Keep only active work in memory, and yield to HTTP
  // before starting more renders.
  wake() {
    if (this.stopping || this.scheduled || this.retry) return
    this.scheduled = setImmediate(() => {
      this.scheduled = undefined
      while (this.running.size < this.jobs.config.concurrency) {
        let job
        try {
          job = this.jobs.claim()
        } catch (error) {
          // A busy database should not crash the HTTP server or spin the queue.
          console.error('Could not claim export', error)
          this.retry = setTimeout(() => {
            this.retry = undefined
            this.wake()
          }, 1000)
          return
        }
        if (!job) return
        const task = this.worker
          .run(job)
          .catch((error) => console.error('Export transition failed', error))
          .finally(() => {
            this.running.delete(task)
            this.wake()
          })
        this.running.add(task)
      }
    })
  }

  async close() {
    this.stopping = true
    clearInterval(this.cleanup)
    clearTimeout(this.retry)
    if (this.scheduled) clearImmediate(this.scheduled)
    await Promise.all(this.running)
    await this.renderer.close()
  }
}
