import type { MarkdownDocument } from '../fixtures/fixtureTypes'

export type PersistedDocument = MarkdownDocument & {
  id: string
  revision: number
  createdAt: string
  updatedAt: string
  preserveImageIdentity: true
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
}
