import type { ReactNode } from 'react'
import { $applyNodeReplacement, DecoratorNode, type DOMExportOutput, type EditorConfig, type LexicalNode, type NodeKey, type SerializedLexicalNode } from 'lexical'
import type { FixtureImage } from '../fixtures/fixtureTypes'

export type SerializedFixtureImageNode = SerializedLexicalNode & FixtureImage & { type: 'fixture-image'; version: 1 }
type SerializedFixtureImageImport = Omit<SerializedLexicalNode, 'version'> & Partial<FixtureImage> & { version?: number }

export class FixtureImageNode extends DecoratorNode<ReactNode> {
  __image: FixtureImage

  static getType(): string { return 'fixture-image' }
  static clone(node: FixtureImageNode): FixtureImageNode { return new FixtureImageNode(node.__image, node.__key) }
  static importJSON(serialized: SerializedFixtureImageImport): FixtureImageNode {
    return $createFixtureImageNode({
      id: serialized.id ?? '',
      assetId: serialized.assetId ?? '',
      markdownSrc: serialized.markdownSrc ?? '',
      displayUrl: serialized.displayUrl ?? '',
      altText: serialized.altText ?? '',
    })
  }

  constructor(image: FixtureImage, key?: NodeKey) {
    super(key)
    this.__image = image
  }

  exportJSON(): SerializedFixtureImageNode {
    return { ...super.exportJSON(), ...this.__image, type: 'fixture-image', version: 1 }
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
    return <img className="editor-image" src={this.__image.displayUrl} alt={this.__image.altText} data-markdown-src={this.__image.markdownSrc} />
  }
  getImage(): FixtureImage { return this.__image }
}

export function $createFixtureImageNode(image: FixtureImage): FixtureImageNode {
  return $applyNodeReplacement(new FixtureImageNode(image))
}

export function $isFixtureImageNode(node: LexicalNode | null | undefined): node is FixtureImageNode {
  return node instanceof FixtureImageNode
}
