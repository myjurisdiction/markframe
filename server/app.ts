import Fastify from 'fastify'
import { registerApiRoutes } from './routes/api'
import { ApiError, DocumentService } from './services/DocumentService'
import type Database from 'better-sqlite3'

export async function createApp(database: Database.Database, storageDirectory: string, logger = true) {
  const app = Fastify({ logger })
  app.setErrorHandler((error, _request, reply) => {
    const apiError = error instanceof ApiError ? error : null
    const validationError = typeof error === 'object' && error !== null && 'validation' in error && Boolean(error.validation)
    const statusCode = apiError?.statusCode ?? (validationError ? 400 : 500)
    const code = apiError?.code ?? (validationError ? 'invalid_request' : 'internal_error')
    if (statusCode >= 500) app.log.error(error)
    return reply.status(statusCode).send({ error: { code, message: apiError?.message ?? (validationError ? 'Request validation failed.' : 'An internal error occurred.') } })
  })
  await registerApiRoutes(app, new DocumentService(database), storageDirectory)
  return app
}
