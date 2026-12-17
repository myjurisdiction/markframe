import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import type { FastifyInstance } from 'fastify'
import type { ExportJobService } from '../exports/ExportJobService'
import type { ExportQueue } from '../exports/ExportQueue'
import { ApiError } from '../services/DocumentService'
import { idPattern } from './api'

const params = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: idPattern } } }
type WithId = { Params: { id: string } }

export function registerExportRoutes(app: FastifyInstance, jobs: ExportJobService, queue: ExportQueue) {
  app.post<WithId & { Body: { expectedRevision: number } }>(
    '/api/documents/:id/exports',
    {
      schema: {
        params,
        body: {
          type: 'object',
          required: ['expectedRevision'],
          additionalProperties: false,
          properties: { expectedRevision: { type: 'integer', minimum: 1 } },
        },
      },
    },
    async (request, reply) => {
      const job = jobs.create(request.params.id, request.body.expectedRevision)
      queue.wake()
      return reply
        .code(202)
        .header('Location', '/api/exports/' + job.id)
        .send(job)
    },
  )

  app.get<WithId>('/api/documents/:id/exports', { schema: { params } }, async (request, reply) => {
    return reply.header('Cache-Control', 'no-store').send({ jobs: jobs.recent(request.params.id) })
  })

  app.get<WithId>('/api/exports/:id', { schema: { params } }, async (request, reply) => {
    return reply.header('Cache-Control', 'no-store').send(jobs.get(request.params.id))
  })

  app.get<WithId>('/api/exports/:id/download', { schema: { params } }, async (request, reply) => {
    const job = jobs.get(request.params.id)
    if (job.status !== 'completed')
      throw new ApiError(409, 'export_unavailable', job.errorMessage ?? 'The PDF is still being prepared.')
    if (!job.downloadAvailable)
      throw new ApiError(410, 'output_missing', 'The PDF is unavailable. Export the document again.')
    const file = await open(jobs.path(job.id), constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => {
      throw new ApiError(410, 'output_missing', 'The PDF is unavailable. Export the document again.')
    })
    return reply
      .type('application/pdf')
      .header('Cache-Control', 'no-store')
      .header(
        'Content-Disposition',
        `attachment; filename="markframe-${job.documentId.slice(0, 8)}-r${job.documentRevision}-${job.id.slice(0, 8)}.pdf"`,
      )
      .send(file.createReadStream())
  })
}
