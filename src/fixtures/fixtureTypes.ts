export interface ImageReference {
  markdownSrc: string
  displayUrl: string
  altText: string
  width?: number | null
  height?: number | null
}

export interface DocumentImage extends ImageReference {
  id: string
  assetId: string
  documentId?: string
}

export type MarkdownDocument = {
  id?: string
  key: string
  title: string
  markdown: string
  images: DocumentImage[]
  revision?: number
  updatedAt?: string
  preserveImageIdentity?: boolean
}

export type FixtureImage = DocumentImage
export type FixtureDocument = MarkdownDocument
