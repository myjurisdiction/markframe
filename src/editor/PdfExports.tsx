import { useEffect, useState } from 'react'
import type { ExportJob } from '../../shared/exportJobs'
import { DocumentApi } from '../services/DocumentApi'

const active = (job: ExportJob) => job.status === 'pending' || job.status === 'processing'

export function usePdfExports(id: string | undefined, revision: number | undefined, unsaved: boolean) {
  const [jobs, setJobs] = useState<ExportJob[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [submissionError, setSubmissionError] = useState('')
  const [offline, setOffline] = useState(false)
  const disabled = !id || !revision || unsaved || submitting

  useEffect(() => {
    if (!id || submitting) return
    const controller = new AbortController()
    let timer: number
    let delay = 800
    async function refresh(documentId: string) {
      try {
        const result = await DocumentApi.recentExports(documentId, controller.signal)
        if (controller.signal.aborted) return
        setOffline(false)
        setJobs(result.jobs)
        if (!result.jobs.some(active)) return
      } catch {
        if (controller.signal.aborted) return
        setOffline(true)
      }
      timer = window.setTimeout(() => void refresh(documentId), delay)
      delay = Math.min(5000, delay * 1.5)
    }
    void refresh(id)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [id, submitting])

  async function submit() {
    if (disabled || !id || !revision) return
    setSubmitting(true)
    setSubmissionError('')
    try {
      const job = await DocumentApi.createExport(id, revision)
      setJobs((current) => [job, ...current])
    } catch (error) {
      setSubmissionError(error instanceof Error ? error.message : 'Unable to submit PDF export.')
    } finally {
      setSubmitting(false)
    }
  }
  return { jobs, submit, disabled, submitting, submissionError, offline }
}

export function ExportHistory({
  jobs,
  submit,
  disabled,
  submissionError,
  offline,
}: ReturnType<typeof usePdfExports>) {
  if (!jobs.length && !submissionError && !offline) return null
  function row(job: ExportJob) {
    return (
      <div key={job.id} className="export-row">
        <span>
          PDF · Revision {job.documentRevision} · {new Date(job.createdAt).toLocaleString()}
        </span>
        {job.status === 'pending' && <span>Queued · #{job.queuePosition}</span>}
        {job.status === 'processing' && <span>Preparing PDF…</span>}
        {job.status === 'completed' &&
          (job.downloadAvailable ? (
            <a href={`/api/exports/${job.id}/download`} download>
              Download PDF
            </a>
          ) : (
            <span>File unavailable. Export again.</span>
          ))}
        {job.status === 'failed' && (
          <>
            <span className="export-error">{job.errorMessage}</span>
            <button disabled={disabled} type="button" onClick={submit}>
              Retry with current revision
            </button>
          </>
        )}
      </div>
    )
  }
  return (
    <section className="export-history" aria-label="PDF exports">
      {submissionError && (
        <div role="alert" className="export-error">
          {submissionError}
        </div>
      )}
      {offline && <div role="status">Unable to refresh exports. Reconnecting…</div>}
      {jobs.length > 0 && <div role="status">{row(jobs[0])}</div>}
      {jobs.length > 1 && (
        <details>
          <summary>
            Earlier exports ({jobs.length - 1}) · {jobs.slice(1).filter(active).length} in progress
          </summary>
          {jobs.slice(1).map(row)}
        </details>
      )}
    </section>
  )
}
