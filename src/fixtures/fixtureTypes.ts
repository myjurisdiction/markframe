export interface ImageReference {
  markdownSrc: string
  displayUrl: string
  altText: string
}

export interface FixtureImage extends ImageReference {
  id: string
  assetId: string
}

export type FixtureDocument = {
  key: string
  title: string
  markdown: string
  images: FixtureImage[]
}
