import { describe, expect, it } from 'vitest'
import { fixtureDocuments } from '../src/fixtures/discoverFixtures'

describe('Vite fixture discovery', () => {
  it('recursively discovers the three supplied Markdown documents', () => {
    expect(fixtureDocuments).toHaveLength(3)
    expect(fixtureDocuments.map(({ key }) => key)).toEqual([
      'markdown-editor-samples/01-sso-onboarding-guide/document.md',
      'markdown-editor-samples/02-webhook-delivery-runbook/document.md',
      'markdown-editor-samples/03-checkout-visual-audit/document.md',
    ])
  })

  it('resolves every referenced image while preserving its original Markdown path', () => {
    const images = fixtureDocuments.flatMap(({ images: documentImages }) => documentImages)

    expect(images).toHaveLength(10)
    for (const image of images) {
      expect(image.markdownSrc).toMatch(/^\.\/images\//)
      expect(image.assetId).toContain('/images/')
      expect(image.displayUrl).toMatch(/^\/|^https?:\/\//)
      expect(image.altText.length).toBeGreaterThan(0)
      expect(image.id).toContain('#image-')
    }
  })

  it('keeps each image asset associated with its source document directory', () => {
    for (const document of fixtureDocuments) {
      const directory = document.key.slice(0, document.key.lastIndexOf('/'))
      for (const image of document.images) {
        expect(image.assetId).toMatch(new RegExp(`^${directory}/images/`))
      }
    }
  })
})
