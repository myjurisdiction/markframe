import type { ExportJob } from '../../shared/exportJobs'
import type { MarkdownDocument } from '../fixtures/fixtureTypes'
import type { ImageEditState, PersistedImageEdit } from '../../shared/imageEdits'

export type PersistedDocument = MarkdownDocument & {
  id: string
  revision: number
  createdAt: string
  updatedAt: string
  preserveImageIdentity: true
}

export type UploadedImage = MarkdownDocument['images'][number] & {
  occurrenceId: string
  mimeType: 'image/png' | 'image/jpeg'
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new Error(payload?.error?.message ?? `Request failed (${response.status}).`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export const DocumentApi = {
  async list(): Promise<Array<{ id: string; key: string; title: string; revision: number; updatedAt: string }>> {
    const result = await request<{ documents: Array<{ id: string; key: string; title: string; revision: number; updatedAt: string }> }>('/api/documents')
    return result.documents
  },

  get(id: string): Promise<PersistedDocument> {
    return request<Omit<PersistedDocument, 'preserveImageIdentity'>>(`/api/documents/${encodeURIComponent(id)}`)
      .then((document) => ({ ...document, preserveImageIdentity: true }))
  },

  save(id: string, expectedRevision: number, markdown: string): Promise<PersistedDocument> {
    return request<PersistedDocument>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'PUT', body: JSON.stringify({ expectedRevision, markdown }),
    }).then((document) => ({ ...document, preserveImageIdentity: true }))
  },

  createExport(id: string, expectedRevision: number) {
    return request<ExportJob>(`/api/documents/${encodeURIComponent(id)}/exports`, {
      method: 'POST', body: JSON.stringify({ expectedRevision }),
    })
  },

  recentExports(id: string, signal: AbortSignal) {
    return request<{jobs: ExportJob[]}>(`/api/documents/${encodeURIComponent(id)}/exports`, { signal })
  },

  async uploadImage(documentId: string, file: File): Promise<UploadedImage> {
    const form = new FormData()
    form.append('image', file, file.name)
    const response = await fetch(`/api/documents/${encodeURIComponent(documentId)}/assets`, {
      method: 'POST',
      body: form,
    })
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { error?: { message?: string } } | null
      throw new Error(payload?.error?.message ?? `Image upload failed (${response.status}).`)
    }
    return response.json() as Promise<UploadedImage>
  },

  discardUnreferencedOccurrence(documentId: string, occurrenceId: string): Promise<void> {
    return request<void>(`/api/documents/${encodeURIComponent(documentId)}/occurrences/${encodeURIComponent(occurrenceId)}`, {
      method: 'DELETE',
    })
  },

  getImageEdit(documentId: string, occurrenceId: string): Promise<PersistedImageEdit> {
    return request<PersistedImageEdit>(`/api/documents/${encodeURIComponent(documentId)}/images/${encodeURIComponent(occurrenceId)}/edits`)
  },

  saveImageEdit(documentId: string, state: ImageEditState, expectedRevision: number): Promise<PersistedImageEdit> {
    return request<PersistedImageEdit>(`/api/documents/${encodeURIComponent(documentId)}/images/${encodeURIComponent(state.occurrenceId)}/edits`, {
      method: 'PUT', body: JSON.stringify({ expectedRevision, state }),
    })
  },

  resetImageEdit(documentId: string, occurrenceId: string, expectedRevision: number): Promise<PersistedImageEdit> {
    return request<PersistedImageEdit>(
      `/api/documents/${encodeURIComponent(documentId)}/images/${encodeURIComponent(occurrenceId)}/edits?expectedRevision=${expectedRevision}`,
      { method: 'DELETE' },
    )
  },
}
