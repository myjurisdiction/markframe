import { PdfExportService } from './pdf/PdfExportService'
import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import { registerApiRoutes } from './routes/api'
import { ApiError, DocumentService } from './services/DocumentService'
import { AssetService } from './services/AssetService'
import { ImageEditService } from './services/ImageEditService'
import type Database from 'better-sqlite3'

export async function createApp(database: Database.Database, storageDirectory: string, logger = true, maxUploadBytes = 15 * 1024 * 1024) {
  const app = Fastify({ logger })
  app.register(multipart, { limits: { files: 1, fields: 0, parts: 1, fileSize: maxUploadBytes } })
  app.setErrorHandler((error, _request, reply) => {
    const apiError = error instanceof ApiError ? error : null
    const validationError = typeof error === 'object' && error !== null && 'validation' in error && Boolean(error.validation)
    const statusCode = apiError?.statusCode ?? (validationError ? 400 : 500)
    const code = apiError?.code ?? (validationError ? 'invalid_request' : 'internal_error')
    if (statusCode >= 500) app.log.error(error)
    return reply.status(statusCode).send({ error: { code, message: apiError?.message ?? (validationError ? 'Request validation failed.' : 'An internal error occurred.') } })
  })
  const assets = new AssetService(database, storageDirectory)
  await registerApiRoutes(
    app,
    new DocumentService(database),
    assets,
    new PdfExportService(database, assets),
    new ImageEditService(database),
    maxUploadBytes,
  )
  return app
}
