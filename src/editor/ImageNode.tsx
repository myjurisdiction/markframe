import type { ReactNode } from 'react'
import { $applyNodeReplacement, DecoratorNode, type DOMExportOutput, type EditorConfig, type LexicalNode, type NodeKey, type SerializedLexicalNode } from 'lexical'
import type { DocumentImage } from '../fixtures/fixtureTypes'

export type SerializedImageNode = SerializedLexicalNode & DocumentImage & { type: 'image'; version: 1 }
type SerializedImageImport = Omit<SerializedLexicalNode, 'version'> & Partial<DocumentImage> & { version?: number }

export class ImageNode extends DecoratorNode<ReactNode> {
  __image: DocumentImage

  static getType(): string { return 'image' }
  static clone(node: ImageNode): ImageNode { return new ImageNode(node.__image, node.__key) }
  static importJSON(serialized: SerializedImageImport): ImageNode {
    return $createImageNode({
      id: serialized.id ?? '',
      assetId: serialized.assetId ?? '',
      markdownSrc: serialized.markdownSrc ?? '',
      displayUrl: serialized.displayUrl ?? '',
      altText: serialized.altText ?? '',
      width: serialized.width ?? null,
      height: serialized.height ?? null,
    })
  }

  constructor(image: DocumentImage, key?: NodeKey) {
    super(key)
    this.__image = image
  }

  exportJSON(): SerializedImageNode {
    return { ...super.exportJSON(), ...this.__image, type: 'image', version: 1 }
  }
  exportDOM(): DOMExportOutput {
    const img = document.createElement('img')
    img.src = this.__image.displayUrl
    img.alt = this.__image.altText
    img.dataset.markdownSrc = this.__image.markdownSrc
    return { element: img }
  }
  createDOM(_config: EditorConfig): HTMLElement { return document.createElement('span') }
  updateDOM(): false { return false }
  isInline(): true { return true }
  getTextContent(): string { return this.__image.altText }
  decorate(): ReactNode {
    return <img className="editor-image" src={this.__image.displayUrl} alt={this.__image.altText} data-markdown-src={this.__image.markdownSrc} width={this.__image.width ?? undefined} height={this.__image.height ?? undefined} />
  }
  getImage(): DocumentImage { return this.__image }
}

export function $createImageNode(image: DocumentImage): ImageNode {
  return $applyNodeReplacement(new ImageNode(image))
}

export function $isImageNode(node: LexicalNode | null | undefined): node is ImageNode {
  return node instanceof ImageNode
}

// Compatibility exports keep POC fixture tests and callers source-compatible.
export { ImageNode as FixtureImageNode }
export const $createFixtureImageNode = $createImageNode
export const $isFixtureImageNode = $isImageNode
