import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildEditorFromExtensions } from '@lexical/extension'
import { $getRoot, $isElementNode, $isTextNode, type LexicalNode } from 'lexical'
import { CodeNode } from '@lexical/code'
import { ListItemNode, ListNode } from '@lexical/list'
import { TableCellNode, TableNode } from '@lexical/table'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import { fixtureDocuments } from '../src/fixtures/discoverFixtures'
import { createEditorExtension } from '../src/editor/editorExtensions'
import { $isFixtureImageNode } from '../src/editor/FixtureImageNode'
import { $isTaskCheckboxNode, setTaskCheckboxChecked } from '../src/editor/TaskCheckboxNode'
import { MarkdownService } from '../src/services/MarkdownService'

function descendants(node: LexicalNode): LexicalNode[] {
  if (!$isElementNode(node)) return [node]
  return [node, ...node.getChildren().flatMap(descendants)]
}

async function importFixture(document: (typeof fixtureDocuments)[number]) {
  const editor = buildEditorFromExtensions(createEditorExtension(document))
  await MarkdownService.importDocument(editor, document)
  const snapshot = editor.getEditorState().read(() => {
    const nodes = descendants($getRoot())
    return {
      nodes: nodes.map((node) => ({
        type: node.getType(),
        heading: node instanceof HeadingNode,
        quote: node instanceof QuoteNode,
        table: node instanceof TableNode,
        tableCell: node instanceof TableCellNode,
        link: node.getType() === 'link',
        listItem: node instanceof ListItemNode,
        listType: node instanceof ListNode ? node.getListType() : undefined,
        checked: node instanceof ListItemNode ? node.getChecked() : undefined,
        indent: node instanceof ListItemNode ? node.getIndent() : 0,
        codeLanguage: node instanceof CodeNode ? node.getLanguage() : undefined,
        bold: $isTextNode(node) && node.hasFormat('bold'),
        italic: $isTextNode(node) && node.hasFormat('italic'),
        inlineCode: $isTextNode(node) && node.hasFormat('code'),
        taskCheckbox: $isTaskCheckboxNode(node),
        checkboxMarkup: $isTaskCheckboxNode(node) ? renderToStaticMarkup(node.decorate(editor)) : undefined,
        image: $isFixtureImageNode(node) ? node.getImage() : undefined,
        imageParentType: $isFixtureImageNode(node) ? node.getParent()?.getType() : undefined,
      })),
      cellInlineCode: nodes.filter((node) => node instanceof TableCellNode).some((cell) =>
        descendants(cell).some((child) => $isTextNode(child) && child.hasFormat('code'))),
    }
  })
  return { editor, ...snapshot }
}

describe('Lexical fixture import', () => {
  it.each(fixtureDocuments)('represents Markdown structures in $key', async (document) => {
    const { nodes } = await importFixture(document)
    const types = nodes.map((node) => node.type)
    const codeLanguages = nodes.map((node) => node.codeLanguage).filter((language): language is string => Boolean(language))
    const images = nodes.flatMap((node) => node.image ? [node.image] : [])

    expect(types.filter((type) => type === 'paragraph').length).toBeGreaterThan(0)
    expect(nodes.some((node) => node.heading)).toBe(true)
    expect(nodes.some((node) => node.quote)).toBe(true)
    expect(nodes.some((node) => node.table)).toBe(true)
    expect(nodes.some((node) => node.tableCell)).toBe(true)
    expect(nodes.some((node) => node.listItem)).toBe(true)
    if (/\[[^\]]+\]\(https?:/m.test(document.markdown)) {
      expect(nodes.some((node) => node.link)).toBe(true)
    }
    expect(nodes.some((node) => node.bold)).toBe(true)
    if (/(^|[^*])\*[^*\n]+\*(?!\*)/m.test(document.markdown)) {
      expect(nodes.some((node) => node.italic)).toBe(true)
    }
    expect(nodes.some((node) => node.inlineCode)).toBe(true)
    expect(images.map(({ id }) => id)).toEqual(document.images.map(({ id }) => id))
    expect(images.map(({ markdownSrc }) => markdownSrc)).toEqual(document.images.map(({ markdownSrc }) => markdownSrc))
    expect(nodes.filter((node) => node.image).map((node) => node.imageParentType)).toEqual(
      document.images.map(() => 'paragraph'),
    )
    if (/^```/m.test(document.markdown)) expect(codeLanguages.length).toBeGreaterThan(0)
  })

  it('imports all required fenced code language annotations', async () => {
    const results = await Promise.all(fixtureDocuments.map(importFixture))
    const languages = new Set(results.flatMap(({ nodes }) => nodes
      .map((node) => node.codeLanguage).filter((language): language is string => Boolean(language))))
    expect(languages).toEqual(new Set(['xml', 'json', 'go', 'sql', 'bash']))
  })

  it('preserves inline code within GFM table cells', async () => {
    const { nodes, cellInlineCode } = await importFixture(fixtureDocuments[1])
    const tableCells = nodes.filter((node) => node.tableCell)
    expect(tableCells.length).toBeGreaterThan(0)
    expect(cellInlineCode).toBe(true)
  })

  it('imports the checkout sign-off as individually checked GFM task items', async () => {
    const { nodes } = await importFixture(fixtureDocuments[2])
    const taskItems = nodes.filter((node) => node.listItem && node.checked !== undefined)
    expect(taskItems.map((item) => item.checked)).toEqual([true, false, false])
    expect(taskItems.map((item) => item.type)).toEqual(['listitem', 'listitem', 'listitem'])
    expect(nodes.filter((node) => node.taskCheckbox)).toHaveLength(3)
    expect(nodes.filter((node) => node.checkboxMarkup).map((node) => / checked(?:="")?/.test(node.checkboxMarkup ?? '')))
      .toEqual([true, false, false])
  })

  it('toggles only the selected task and round-trips its Markdown state', async () => {
    const taskDocument = fixtureDocuments[2]
    const { editor, nodes } = await importFixture(taskDocument)
    const taskCheckbox = editor.getEditorState().read(() => {
      const item = descendants($getRoot()).find((node) =>
        node instanceof ListItemNode && node.getTextContent().startsWith('Apply blur over'))
      expect(item).toBeInstanceOf(ListItemNode)
      const checkbox = (item as ListItemNode).getFirstChild()
      expect($isTaskCheckboxNode(checkbox)).toBe(true)
      return checkbox!.getKey()
    }, { editor })
    expect(nodes.filter((node) => node.listItem && node.checked !== undefined).map((node) => node.checked))
      .toEqual([true, false, false])
    setTaskCheckboxChecked(editor, taskCheckbox, true)

    const markdown = MarkdownService.exportDocument(editor)
    expect(markdown).toContain('- [x] Verify all test credentials shown in screenshots belong strictly to sandbox accounts.')
    expect(markdown).toContain('- [x] Apply blur over IBAN, Tax ID/PAN, and ERP Webhook Key in Screenshot #3.')
    expect(markdown).toContain('- [ ] Export final PDF and verify blurred areas remain obscured, selectable text copies cleanly, and no screenshot splits across pages.')
    expect([...markdown.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((match) => match[1]))
      .toEqual(taskDocument.images.map((image) => image.markdownSrc))

    const reimported = await importFixture({ ...taskDocument, markdown })
    const states = reimported.nodes.filter((node) => node.listItem && node.checked !== undefined)
      .map((node) => node.checked)
    expect(states).toEqual([true, true, false])
  })

  it('keeps ordinary fixture bullet lists unchecked and unordered', async () => {
    for (const document of fixtureDocuments.slice(0, 2)) {
      const { nodes } = await importFixture(document)
      expect(nodes.some((node) => node.listType === 'bullet')).toBe(true)
      expect(nodes.some((node) => node.listType === 'check')).toBe(false)
      expect(nodes.some((node) => node.listItem && node.checked !== undefined)).toBe(false)
      expect(nodes.some((node) => node.taskCheckbox)).toBe(false)
    }
  })

  it('retains list indentation for nested Markdown lists', async () => {
    const { nodes } = await importFixture(fixtureDocuments[0])
    expect(nodes.some((node) => node.listItem && node.indent > 0)).toBe(true)
  })

  it('imports ordered and unordered list types', async () => {
    const results = await Promise.all(fixtureDocuments.map(importFixture))
    const listTypes = new Set(results.flatMap(({ nodes }) => nodes
      .map((node) => node.listType).filter((type) => type !== undefined)))
    expect(listTypes).toEqual(new Set(['number', 'bullet', 'check']))
  })
})
