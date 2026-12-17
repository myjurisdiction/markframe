import { MdastCommonMarkExtension, MdastExtension, MdastGfmExtension, MdastShortcutsExtension, type MdastImportRule } from '@lexical/mdast'
import { TableExtension } from '@lexical/table'
import { CodeExtension } from '@lexical/code'
import { HistoryExtension } from '@lexical/history'
import { ListExtension } from '@lexical/list'
import { LinkExtension } from '@lexical/link'
import { RichTextExtension } from '@lexical/rich-text'
import { configExtension, defineExtension } from 'lexical'
import type { FixtureDocument } from '../fixtures/fixtureTypes'
import { FixtureImageNode } from './FixtureImageNode'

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

  return defineExtension({
    name: `markframe/editor/${document.key}`,
    nodes: [FixtureImageNode],
    dependencies: [
      MdastCommonMarkExtension,
      MdastGfmExtension,
      MdastShortcutsExtension,
      configExtension(TableExtension, { hasHorizontalScroll: false }),
      CodeExtension,
      ListExtension,
      LinkExtension,
      RichTextExtension,
      HistoryExtension,
      configExtension(MdastExtension, { importRules: [importRule] }),
    ],
  })
}
