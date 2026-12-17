import type { FastifyInstance } from 'fastify'
import type { VersionService } from '../services/VersionService'
import { idPattern } from './api'

const uuid = { type: 'string', pattern: idPattern }
const params = { type: 'object', required: ['id'], properties: { id: uuid } }
const detailParams = { type: 'object', required: ['id', 'versionId'], properties: { id: uuid, versionId: uuid } }
const expectedRevision = { type: 'integer', minimum: 1 }
const path = '/api/documents/:id/versions'
type DocumentParams = { Params: { id: string } }
type VersionParams = { Params: { id: string; versionId: string } }

export function registerVersionRoutes(app: FastifyInstance, versions: VersionService) {
  app.post<DocumentParams & { Body: { description?: string; expectedRevision?: number } }>(
    path,
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            description: { type: 'string', maxLength: 160 },
            expectedRevision,
          },
        },
      },
    },
    async (request, reply) => {
      const result = versions.save(request.params.id, request.body.description, request.body.expectedRevision)
      return reply.code(result.created ? 201 : 200).send(result)
    },
  )
  app.get<DocumentParams>(path, { schema: { params } }, async (request, reply) =>
    reply.header('Cache-Control', 'no-store').send(versions.list(request.params.id)),
  )
  app.get<VersionParams>(path + '/:versionId', { schema: { params: detailParams } }, async (request, reply) =>
    reply.header('Cache-Control', 'no-store').send(versions.get(request.params.id, request.params.versionId)),
  )
  app.post<VersionParams & { Body: { expectedRevision: number; expectedHash?: string } }>(
    path + '/:versionId/restore',
    {
      schema: {
        params: detailParams,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['expectedRevision'],
          properties: { expectedRevision, expectedHash: { type: 'string', pattern: '^[0-9a-f]{64}$' } },
        },
      },
    },
    async (request) =>
      versions.restore(
        request.params.id,
        request.params.versionId,
        request.body.expectedRevision,
        request.body.expectedHash,
      ),
  )
}
