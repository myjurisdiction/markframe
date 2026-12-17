import { resolve } from 'node:path'
import { openDatabase } from './db/database'
import { createApp } from './app'
import { seedFixtures } from './services/FixtureSeeder'

const storageDirectory = resolve(process.env.MARKFRAME_STORAGE_DIR ?? 'storage')
const database = openDatabase(resolve(storageDirectory, 'markframe.sqlite'))
seedFixtures(database, resolve('fixtures/markdown-editor-samples'), storageDirectory)

const app = await createApp(database, storageDirectory)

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
