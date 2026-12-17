import { MdastCommonMarkExtension, MdastExtension, MdastGfmExtension, MdastShortcutsExtension, type MdastExportRule, type MdastImportRule } from '@lexical/mdast'
import { TableExtension } from '@lexical/table'
import { CodeExtension } from '@lexical/code'
import { HistoryExtension } from '@lexical/history'
import { CheckListExtension, ListExtension } from '@lexical/list'
import { LinkExtension } from '@lexical/link'
import { RichTextExtension } from '@lexical/rich-text'
import { configExtension, defineExtension } from 'lexical'
import type { FixtureDocument } from '../fixtures/fixtureTypes'
import { FixtureImageNode } from './FixtureImageNode'
import { $isFixtureImageNode } from './FixtureImageNode'
import { $createTaskCheckboxNode, TaskCheckboxNode } from './TaskCheckboxNode'
import { $isListItemNode } from '@lexical/list'

export function createEditorExtension(document: FixtureDocument) {
  let nextImageIndex = 0
  const importRule: MdastImportRule = {
    type: 'image',
    $import(node) {
      const image = document.images[nextImageIndex]
      if (!image || image.markdownSrc !== node.url || image.altText !== (node.alt ?? '')) {
        throw new Error(`Unresolved or out-of-order Markdown image reference "${node.url}" in ${document.key}`)
      }
      nextImageIndex += 1
      return new FixtureImageNode(image)
    },
  }
  const taskItemRule: MdastImportRule = {
    type: 'listItem',
    $import(node, context) {
      const imported = context.next()
      if (node.checked == null) return imported
      const item = imported.find($isListItemNode)
      if (item) item.splice(0, 0, [$createTaskCheckboxNode()])
      return imported
    },
  }
  const taskCheckboxExportRule: MdastExportRule = {
    type: 'task-checkbox',
    $export: () => [],
  }
  const imageExportRule: MdastExportRule = {
    type: 'fixture-image',
    $export(node) {
      if (!$isFixtureImageNode(node)) return null
      const image = node.getImage()
      return { type: 'image', url: image.markdownSrc, alt: image.altText, title: null }
    },
  }

  return defineExtension({
    name: `markframe/editor/${document.key}`,
    nodes: [FixtureImageNode, TaskCheckboxNode],
    dependencies: [
      MdastCommonMarkExtension,
      MdastGfmExtension,
      MdastShortcutsExtension,
      configExtension(TableExtension, { hasHorizontalScroll: false }),
      CodeExtension,
      ListExtension,
      CheckListExtension,
      LinkExtension,
      RichTextExtension,
      HistoryExtension,
      configExtension(MdastExtension, {
        importRules: [importRule, taskItemRule],
        exportRules: [taskCheckboxExportRule, imageExportRule],
      }),
    ],
  })
}
