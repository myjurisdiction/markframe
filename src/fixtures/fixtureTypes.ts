export type FixtureImage = {
  id: string
  assetId: string
  markdownSrc: string
  displayUrl: string
  altText: string
}

export type FixtureDocument = {
  key: string
  title: string
  markdown: string
  images: FixtureImage[]
}
