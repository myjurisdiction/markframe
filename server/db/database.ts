import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { schema } from './schema'

export function openDatabase(databasePath: string): Database.Database {
  const absolutePath = resolve(databasePath)
  mkdirSync(dirname(absolutePath), { recursive: true })
  const database = new Database(absolutePath)
  database.pragma('journal_mode = WAL')
  database.exec(schema)
  return database
}
