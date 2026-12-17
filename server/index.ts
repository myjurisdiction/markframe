import { resolve } from 'node:path'
import { openDatabase } from './db/database'
import { createApp } from './app'
import { seedFixtures } from './services/FixtureSeeder'

const storageDirectory = resolve(process.env.MARKFRAME_STORAGE_DIR ?? 'storage')
const maxUploadBytes = Number(process.env.MARKFRAME_MAX_IMAGE_UPLOAD_BYTES ?? 15 * 1024 * 1024)
if (!Number.isSafeInteger(maxUploadBytes) || maxUploadBytes < 1) throw new Error('MARKFRAME_MAX_IMAGE_UPLOAD_BYTES must be a positive safe integer.')
const database = openDatabase(resolve(storageDirectory, 'markframe.sqlite'))
seedFixtures(database, resolve('fixtures/markdown-editor-samples'), storageDirectory)

const app = await createApp(database, storageDirectory, true, maxUploadBytes)

const port = Number(process.env.PORT ?? 3001)
await app.listen({ port, host: process.env.HOST ?? '127.0.0.1' })

let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  try {
    await app.close()
  } finally {
    database.close()
  }
}
process.once('SIGINT', () => { void shutdown().then(() => process.exit(0)) })
process.once('SIGTERM', () => { void shutdown().then(() => process.exit(0)) })
