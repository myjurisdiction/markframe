import type { ImageEditState } from './imageEdits'

export type ImageOccurrence = {
  id: string
  assetId: string
  markdownSrc: string
  altText: string
  displayUrl: string
  width: number | null
  height: number | null
}

export type VersionSnapshot = {
  schemaVersion: 1
  document: { id: string; title: string; markdown: string; revision: number }
  // Array order is the occurrence order in the canonical Markdown.
  images: (ImageOccurrence & { edit: ImageEditState })[]
}

export type VersionInfo = {
  id: string
  number: number
  revision: number
  description: string | null
  versionType: 'manual' | 'safety_checkpoint' | 'restoration'
  restoredFromVersionId: string | null
  createdAt: string
}

export type VersionList = {
  versions: VersionInfo[]
  currentVersionId: string | null
  currentHash: string
  revision: number
}

export type VersionDetail = { version: VersionInfo; snapshot: VersionSnapshot; html: string }
