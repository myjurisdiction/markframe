import { useEffect, useState, type ReactNode } from 'react'
import {
  $getNodeByKey,
  DecoratorNode,
  type DOMExportOutput,
  type EditorConfig,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
} from 'lexical'
import { $getTaskListItemChecked, $isListItemNode, $setTaskListItemChecked } from '@lexical/list'

type SerializedTaskCheckboxNode = SerializedLexicalNode & { type: 'task-checkbox'; version: 1 }
type SerializedTaskCheckboxImport = Omit<SerializedLexicalNode, 'version'> & { version?: number }

function readParentChecked(editor: LexicalEditor, nodeKey: NodeKey): boolean {
  return editor.getEditorState().read(() => {
    const node = $getNodeByKey(nodeKey)
    const parent = node?.getParent()
    return $isListItemNode(parent) ? $getTaskListItemChecked(parent) ?? false : false
  }, { editor })
}

export function setTaskCheckboxChecked(editor: LexicalEditor, nodeKey: NodeKey, checked: boolean): void {
  editor.update(() => {
    const node = $getNodeByKey(nodeKey)
    const parent = node?.getParent()
    if ($isListItemNode(parent)) $setTaskListItemChecked(parent, checked)
  }, { discrete: true })
}

function TaskCheckboxControl({ editor, nodeKey }: { editor: LexicalEditor; nodeKey: NodeKey }) {
  const [checked, setChecked] = useState(() => readParentChecked(editor, nodeKey))

  useEffect(() => editor.registerUpdateListener(({ editorState }) => {
    setChecked(editorState.read(() => {
      const node = $getNodeByKey(nodeKey)
      const parent = node?.getParent()
      return $isListItemNode(parent) ? $getTaskListItemChecked(parent) ?? false : false
    }, { editor }))
  }), [editor, nodeKey])

  return (
    <input
      aria-hidden="true"
      checked={checked}
      contentEditable={false}
      onChange={(event) => {
        setTaskCheckboxChecked(editor, nodeKey, event.currentTarget.checked)
      }}
      onClick={(event) => event.stopPropagation()}
      tabIndex={-1}
      type="checkbox"
    />
  )
}

export class TaskCheckboxNode extends DecoratorNode<ReactNode> {
  static getType(): string { return 'task-checkbox' }
  static clone(node: TaskCheckboxNode): TaskCheckboxNode { return new TaskCheckboxNode(node.__key) }
  static importJSON(_serialized: SerializedTaskCheckboxImport): TaskCheckboxNode { return $createTaskCheckboxNode() }

  exportJSON(): SerializedTaskCheckboxNode {
    return { ...super.exportJSON(), type: 'task-checkbox', version: 1 }
  }
  exportDOM(): DOMExportOutput { return { element: null } }
  createDOM(_config: EditorConfig): HTMLElement { return document.createElement('span') }
  updateDOM(): false { return false }
  isInline(): true { return true }
  getTextContent(): string { return '' }
  decorate(editor: LexicalEditor): ReactNode {
    return <TaskCheckboxControl editor={editor} nodeKey={this.getKey()} />
  }
}

export function $createTaskCheckboxNode(): TaskCheckboxNode {
  return new TaskCheckboxNode()
}

export function $isTaskCheckboxNode(node: LexicalNode | null | undefined): node is TaskCheckboxNode {
  return node instanceof TaskCheckboxNode
}

