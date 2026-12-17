import { MdastCommonMarkExtension, MdastGfmExtension, MdastShortcutsExtension } from '@lexical/mdast'
import { TableExtension } from '@lexical/table'
import { CodeExtension } from '@lexical/code'
import { HistoryExtension } from '@lexical/history'
import { CheckListExtension, ListExtension } from '@lexical/list'
import { LinkExtension } from '@lexical/link'
import { RichTextExtension } from '@lexical/rich-text'
import { configExtension, defineExtension } from 'lexical'
import type { MarkdownDocument } from '../fixtures/fixtureTypes'
import { ImageNode } from './ImageNode'
import { ImageUploadPlaceholderNode } from './ImageUploadPlaceholderNode'
import { TaskCheckboxNode } from './TaskCheckboxNode'
import { MarkdownService } from '../services/MarkdownService'

export function createEditorExtension(document: MarkdownDocument) {
  return defineExtension({
    name: `markframe/editor/${document.key}`,
    nodes: [ImageNode, ImageUploadPlaceholderNode, TaskCheckboxNode],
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
      MarkdownService.createExtension(document),
    ],
  })
}
