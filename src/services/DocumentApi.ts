import type { VersionList, VersionInfo, VersionDetail } from '../../shared/versions'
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

// A modal may close while its save is still on the network. Wait only for
// screenshot writes belonging to the document being checkpointed or restored.
const pendingEdits = new Map<Promise<PersistedImageEdit>, string>()

async function trackEdit(id: string, write: Promise<PersistedImageEdit>) {
  pendingEdits.set(write,id)
  try { return await write } finally { pendingEdits.delete(write) }
}

async function waitForEdits(id: string) {
  await Promise.all(Array.from(pendingEdits, ([write, owner]) => owner === id ? write : undefined))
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

  async saveVersion(id:string,expectedRevision:number,description:string) {
    await waitForEdits(id)
    return request<{created:boolean;version:VersionInfo}>(`/api/documents/${id}/versions`,{
      method:'POST',body:JSON.stringify({expectedRevision,description})
    })
  },

  async versions(id:string) {
    await waitForEdits(id)
    return request<VersionList>(`/api/documents/${id}/versions`)
  },

  version(id:string,versionId:string) {
    return request<VersionDetail>(`/api/documents/${id}/versions/${versionId}`)
  },

  async restoreVersion(id:string,versionId:string,expectedRevision:number,expectedHash:string) {
    await waitForEdits(id)
    return request<{version:VersionInfo;safety:VersionInfo|null;document:Omit<PersistedDocument,'preserveImageIdentity'>}>(
      `/api/documents/${id}/versions/${versionId}/restore`,{
        method:'POST',body:JSON.stringify({expectedRevision,expectedHash})
      })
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
    return trackEdit(documentId,request<PersistedImageEdit>(`/api/documents/${encodeURIComponent(documentId)}/images/${encodeURIComponent(state.occurrenceId)}/edits`, {
      method: 'PUT', body: JSON.stringify({ expectedRevision, state }),
    }))
  },

  resetImageEdit(documentId: string, occurrenceId: string, expectedRevision: number): Promise<PersistedImageEdit> {
    return trackEdit(documentId,request<PersistedImageEdit>(
      `/api/documents/${encodeURIComponent(documentId)}/images/${encodeURIComponent(occurrenceId)}/edits?expectedRevision=${expectedRevision}`,
      { method: 'DELETE' },
    ))
  },
}
