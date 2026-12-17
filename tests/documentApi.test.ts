import { afterEach, describe, expect, it, vi } from 'vitest'
import { DocumentApi } from '../src/services/DocumentApi'

afterEach(() => vi.unstubAllGlobals())

describe('Document API save failures', () => {
  it('surfaces failed and conflicting saves so the editor can retain its local draft', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'revision_conflict', message: 'Revision changed.' } }), {
      status: 409,
      headers: { 'content-type': 'application/json' },
    }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(DocumentApi.save('document-id', 1, '# Local draft')).rejects.toThrow('Revision changed.')
    expect(fetchMock).toHaveBeenCalledWith('/api/documents/document-id', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ expectedRevision: 1, markdown: '# Local draft' }),
    }))
  })

  it('restores the client image identity mode from successful save responses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      id: 'document-id', key: 'document.md', title: 'Guide', markdown: '# Updated', revision: 2,
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:01.000Z', images: [],
    }), { status: 200, headers: { 'content-type': 'application/json' } })))

    const saved = await DocumentApi.save('document-id', 1, '# Updated')
    expect(saved.preserveImageIdentity).toBe(true)
  })
})
