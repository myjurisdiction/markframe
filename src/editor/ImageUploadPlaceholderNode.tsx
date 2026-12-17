import type { ReactNode } from 'react'
import {
  $applyNodeReplacement,
  $getNodeByKey,
  DecoratorNode,
  type DOMExportOutput,
  type EditorConfig,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
} from 'lexical'

type UploadStatus = 'uploading' | 'failed'
type SerializedPlaceholder = SerializedLexicalNode & {
  type: 'image-upload-placeholder'
  version: 1
  filename: string
  status: UploadStatus
  errorMessage: string | null
}

function PlaceholderView({ editor, nodeKey, filename, status, errorMessage }: {
  editor: LexicalEditor
  nodeKey: NodeKey
  filename: string
  status: UploadStatus
  errorMessage: string | null
}) {
  return (
    <span className={`image-upload-placeholder${status === 'failed' ? ' is-failed' : ''}`} contentEditable={false} role="status">
      {status === 'uploading' ? <span className="upload-spinner" aria-hidden="true" /> : null}
      <span>{status === 'uploading' ? `Uploading ${filename}…` : `${filename}: ${errorMessage ?? 'Upload failed.'}`}</span>
      {status === 'failed' ? (
        <button
          aria-label={`Remove failed upload ${filename}`}
          onClick={() => editor.update(() => $getNodeByKey(nodeKey)?.remove())}
          onMouseDown={(event) => event.preventDefault()}
          type="button"
        >Remove</button>
      ) : null}
    </span>
  )
}

export class ImageUploadPlaceholderNode extends DecoratorNode<ReactNode> {
  __filename: string
  __status: UploadStatus
  __errorMessage: string | null

  static getType(): string { return 'image-upload-placeholder' }
  static clone(node: ImageUploadPlaceholderNode): ImageUploadPlaceholderNode {
    return new ImageUploadPlaceholderNode(node.__filename, node.__status, node.__errorMessage, node.__key)
  }
  static importJSON(serialized: SerializedPlaceholder): ImageUploadPlaceholderNode {
    return $createImageUploadPlaceholderNode(serialized.filename, serialized.status, serialized.errorMessage)
  }

  constructor(filename: string, status: UploadStatus = 'uploading', errorMessage: string | null = null, key?: NodeKey) {
    super(key)
    this.__filename = filename
    this.__status = status
    this.__errorMessage = errorMessage
  }

  exportJSON(): SerializedPlaceholder {
    return { ...super.exportJSON(), type: 'image-upload-placeholder', version: 1, filename: this.__filename, status: this.__status, errorMessage: this.__errorMessage }
  }
  exportDOM(): DOMExportOutput { return { element: document.createElement('span') } }
  createDOM(_config: EditorConfig): HTMLElement { return document.createElement('span') }
  updateDOM(): false { return false }
  isInline(): true { return true }
  getTextContent(): string { return '' }
  decorate(editor: LexicalEditor): ReactNode {
    return <PlaceholderView editor={editor} nodeKey={this.getKey()} filename={this.__filename} status={this.__status} errorMessage={this.__errorMessage} />
  }
  markFailed(message: string): void {
    const writable = this.getWritable()
    writable.__status = 'failed'
    writable.__errorMessage = message
  }
}

export function $createImageUploadPlaceholderNode(filename: string, status: UploadStatus = 'uploading', errorMessage: string | null = null): ImageUploadPlaceholderNode {
  return $applyNodeReplacement(new ImageUploadPlaceholderNode(filename, status, errorMessage))
}

export function $isImageUploadPlaceholderNode(node: LexicalNode | null | undefined): node is ImageUploadPlaceholderNode {
  return node instanceof ImageUploadPlaceholderNode
}
