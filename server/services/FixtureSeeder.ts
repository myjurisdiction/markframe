import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import type Database from 'better-sqlite3'

const IMAGE_MARKER = 'markframe-occurrence:'
const imagePattern = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g

type ImageRef = { altText: string; src: string; title: string | null; id: string }

function walk(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return walk(path)
    return entry.isFile() ? [path] : []
  })
}

function imageDimensions(path: string): { width: number | null; height: number | null } {
  const bytes = readFileSync(path)
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  }
  let offset = 2
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) break
    const marker = bytes[offset + 1]
    const length = bytes.readUInt16BE(offset + 2)
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) }
    }
    offset += 2 + length
  }
  return { width: null, height: null }
}

function resolveFixturePath(documentPath: string, src: string, fixtureRoot: string): string {
  if (/^(?:[a-z]+:|\/|\\)/i.test(src)) throw new Error(`Unsupported fixture image reference: ${src}`)
  const candidate = resolve(dirname(documentPath), src)
  const rel = relative(fixtureRoot, candidate)
  if (rel.startsWith(`..${sep}`) || rel === '..' || resolve(candidate) === fixtureRoot) {
    throw new Error(`Image path escapes fixtures: ${src}`)
  }
  return candidate
}

function getTitle(markdown: string, documentPath: string): string {
  return markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? basename(dirname(documentPath)).replace(/^\d+-/, '').replaceAll('-', ' ')
}

export function seedFixtures(database: Database.Database, fixtureDirectory: string, storageDirectory: string): void {
  const fixtureRoot = resolve(fixtureDirectory)
  const assetDirectory = resolve(storageDirectory, 'assets')
  const markdownFiles = walk(fixtureRoot).filter((path) => path.endsWith('.md')).sort()
  const transaction = database.transaction(() => {
    for (const markdownPath of markdownFiles) {
      const sourceKey = relative(resolve(fixtureRoot, '..'), markdownPath).split(sep).join('/')
      if (database.prepare('SELECT id FROM documents WHERE source_key = ?').get(sourceKey)) continue
      let markdown = readFileSync(markdownPath, 'utf8')
      const documentId = randomUUID()
      const now = new Date().toISOString()
      database.prepare('INSERT INTO documents (id, source_key, title, markdown, revision, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)')
        .run(documentId, sourceKey, getTitle(markdown, markdownPath), '', now, now)

      const occurrences: ImageRef[] = []
      for (const match of markdown.matchAll(imagePattern)) {
        const imagePath = resolveFixturePath(markdownPath, match[2], fixtureRoot)
        if (!existsSync(imagePath) || !statSync(imagePath).isFile()) throw new Error(`Missing image ${match[2]} in ${sourceKey}`)
        const occurrenceId = randomUUID()
        const fixtureImageKey = relative(fixtureRoot, imagePath).split(sep).join('/')
        let asset = database.prepare('SELECT id FROM image_assets WHERE fixture_key = ?').get(fixtureImageKey) as { id: string } | undefined
        if (!asset) {
          const assetId = randomUUID()
          const extension = extname(imagePath).toLowerCase()
          const storageName = `${assetId}${extension}`
          mkdirSync(assetDirectory, { recursive: true })
          if (!existsSync(join(assetDirectory, storageName))) copyFileSync(imagePath, join(assetDirectory, storageName))
          const dimensions = imageDimensions(imagePath)
          database.prepare('INSERT INTO image_assets (id, fixture_key, storage_name, original_name, mime_type, byte_size, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(assetId, fixtureImageKey, storageName, basename(imagePath), extension === '.jpg' || extension === '.jpeg' ? 'image/jpeg' : 'image/png', statSync(imagePath).size, dimensions.width, dimensions.height, now)
          asset = { id: assetId }
        }
        occurrences.push({ altText: match[1], src: match[2], title: match[3] ?? null, id: occurrenceId })
        database.prepare('INSERT INTO document_image_occurrences (id, document_id, asset_id, markdown_src, alt_text) VALUES (?, ?, ?, ?, ?)')
          .run(occurrenceId, documentId, asset.id, match[2], match[1])
      }
      let index = 0
      markdown = markdown.replace(imagePattern, (_full, altText: string, src: string, title?: string) => {
        const occurrence = occurrences[index++]
        const titleWithoutMarker = (title ?? '').replace(/\s*markframe-occurrence:[0-9a-f-]{36}/i, '').trim()
        const canonicalTitle = [titleWithoutMarker, `${IMAGE_MARKER}${occurrence.id}`].filter(Boolean).join(' ')
        return `![${altText}](${src} "${canonicalTitle}")`
      })
      database.prepare('UPDATE documents SET markdown = ? WHERE id = ?').run(markdown, documentId)
    }
  })
  transaction()
}

