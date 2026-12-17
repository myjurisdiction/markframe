import type { FixtureDocument, FixtureImage } from './fixtureTypes'

const FIXTURE_ROOT = 'markdown-editor-samples/'
const MARKDOWN_MODULES = import.meta.glob<string>(
  '../../fixtures/markdown-editor-samples/**/*.md',
  { eager: true, import: 'default', query: '?raw' },
)
const IMAGE_MODULES = import.meta.glob<string>(
  '../../fixtures/markdown-editor-samples/**/*.{png,jpg,jpeg}',
  { eager: true, import: 'default', query: '?url' },
)

function toFixtureKey(moduleKey: string): string {
  const normalized = moduleKey.replaceAll('\\', '/')
  const marker = `${FIXTURE_ROOT}`
  const rootIndex = normalized.indexOf(marker)

  if (rootIndex < 0) {
    throw new Error(`Fixture module is outside ${FIXTURE_ROOT}: ${moduleKey}`)
  }

  return normalized.slice(rootIndex)
}

function resolveRelativeAsset(documentKey: string, markdownSrc: string): string {
  const segments = documentKey.slice(0, documentKey.lastIndexOf('/')).split('/')

  for (const segment of markdownSrc.replaceAll('\\', '/').split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (segments.length <= 1) {
        throw new Error(`Image path escapes fixture root: ${markdownSrc}`)
      }
      segments.pop()
      continue
    }
    segments.push(segment)
  }

  const assetKey = segments.join('/')
  if (!assetKey.startsWith(FIXTURE_ROOT)) {
    throw new Error(`Image path escapes fixture root: ${markdownSrc}`)
  }
  return assetKey
}

function getDocumentTitle(key: string, markdown: string): string {
  const heading = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim()
  if (heading) return heading

  const directory = key.split('/').at(-2) ?? key
  return directory.replace(/^\d+-/, '').replaceAll('-', ' ')
}

function readImageReferences(markdown: string): Array<{ altText: string; markdownSrc: string }> {
  const images: Array<{ altText: string; markdownSrc: string }> = []
  const imagePattern = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g

  for (const match of markdown.matchAll(imagePattern)) {
    images.push({ altText: match[1], markdownSrc: match[2] })
  }

  return images
}

export function createFixtureCatalog(
  markdownModules: Record<string, string>,
  imageModules: Record<string, string>,
): FixtureDocument[] {
  const imageUrls = new Map(
    Object.entries(imageModules).map(([key, url]) => [toFixtureKey(key), url]),
  )

  return Object.entries(markdownModules)
    .map(([moduleKey, markdown]) => {
      const key = toFixtureKey(moduleKey)
      const images: FixtureImage[] = readImageReferences(markdown).map(
        ({ altText, markdownSrc }, index) => {
          const assetId = resolveRelativeAsset(key, markdownSrc)
          const displayUrl = imageUrls.get(assetId)
          if (!displayUrl) {
            throw new Error(`Missing fixture image ${markdownSrc} referenced by ${key}`)
          }

          return {
            id: `${key}#image-${index + 1}`,
            assetId,
            markdownSrc,
            displayUrl,
            altText,
          }
        },
      )

      return { key, title: getDocumentTitle(key, markdown), markdown, images }
    })
    .sort((left, right) => left.key.localeCompare(right.key))
}

export const fixtureDocuments = createFixtureCatalog(MARKDOWN_MODULES, IMAGE_MODULES)
