import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildEditorFromExtensions } from '@lexical/extension'
import { $getRoot, $isElementNode, $isTextNode, type LexicalNode } from 'lexical'
import { CodeNode } from '@lexical/code'
import { ListItemNode, ListNode } from '@lexical/list'
import { LinkNode } from '@lexical/link'
import { TableCellNode, TableNode } from '@lexical/table'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import { fixtureDocuments } from '../src/fixtures/discoverFixtures'
import { createEditorExtension } from '../src/editor/editorExtensions'
import { $isImageNode as $isFixtureImageNode } from '../src/editor/ImageNode'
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
        text: node.getTextContent(),
        headingTag: node instanceof HeadingNode ? node.getTag() : undefined,
        heading: node instanceof HeadingNode,
        quote: node instanceof QuoteNode,
        table: node instanceof TableNode,
        tableCell: node instanceof TableCellNode,
        link: node.getType() === 'link',
        linkUrl: node instanceof LinkNode ? node.getURL() : undefined,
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
        imageMarkup: $isFixtureImageNode(node) ? renderToStaticMarkup(node.decorate()) : undefined,
        imageParentType: $isFixtureImageNode(node) ? node.getParent()?.getType() : undefined,
      })),
      cellInlineCode: nodes.filter((node) => node instanceof TableCellNode).some((cell) =>
        descendants(cell).some((child) => $isTextNode(child) && child.hasFormat('code'))),
      rootText: $getRoot().getTextContent(),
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
    expect(images.map(({ altText }) => altText)).toEqual(document.images.map(({ altText }) => altText))
    const imageMarkups = nodes.filter((node) => node.imageMarkup).map((node) =>
      (node.imageMarkup ?? '').replace(/<link[^>]*\/>/g, ''))
    expect(imageMarkups).toEqual(document.images.map((image) =>
      `<img alt="${image.altText}" aria-label="Edit screenshot: ${image.altText || 'image'}" class="editor-image screenshot-editable-image" data-markdown-src="${image.markdownSrc}" role="button" src="${image.displayUrl}"/>`))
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

  it.each(fixtureDocuments)('round-trips all supported structures and images in $key', async (document) => {
    const imported = await importFixture(document)
    const markdown = MarkdownService.exportDocument(imported.editor)
    const imageReferences = [...markdown.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)]
    expect(imageReferences.map((match) => [match[2], match[1]])).toEqual(
      document.images.map(({ markdownSrc, altText }) => [markdownSrc, altText]),
    )

    const reimported = await importFixture({ ...document, markdown })
    const summarize = (nodes: typeof imported.nodes, rootText: string) => ({
      headings: nodes.filter((node) => node.heading).length,
      headingTags: nodes.map((node) => node.headingTag).filter((tag) => tag !== undefined),
      quotes: nodes.filter((node) => node.quote).length,
      tables: nodes.filter((node) => node.table).length,
      tableCells: nodes.filter((node) => node.tableCell).length,
      links: nodes.filter((node) => node.link).length,
      linkUrls: nodes.map((node) => node.linkUrl).filter((url) => url !== undefined),
      inlineCode: nodes.filter((node) => node.inlineCode).length,
      listTypes: nodes.map((node) => node.listType).filter((type) => type !== undefined),
      nestedListItems: nodes.filter((node) => node.listItem && node.indent > 0).length,
      codeLanguages: nodes.map((node) => node.codeLanguage).filter((language) => language !== undefined),
      taskStates: nodes.filter((node) => node.listItem && node.checked !== undefined).map((node) => node.checked),
      imagePaths: nodes.flatMap((node) => node.image ? [node.image.markdownSrc] : []),
      rootText,
    })
    expect(summarize(reimported.nodes, reimported.rootText)).toEqual(summarize(imported.nodes, imported.rootText))
  })

  it('resolves image identity by original reference after image positions change', async () => {
    const document = fixtureDocuments[0]
    const [firstLine, secondLine] = document.markdown.match(/^!\[[^\n]+$/gm) ?? []
    expect(firstLine).toBeDefined()
    expect(secondLine).toBeDefined()
    const swappedMarkdown = document.markdown
      .replace(firstLine!, '__IMAGE_LINE_TEMP__')
      .replace(secondLine!, firstLine!)
      .replace('__IMAGE_LINE_TEMP__', secondLine!)
    const { nodes } = await importFixture({ ...document, markdown: swappedMarkdown })
    expect(nodes.flatMap((node) => node.image ? [node.image.id] : []))
      .toEqual([document.images[1].id, document.images[0].id, document.images[2].id])
  })

  it('can re-import serialized Markdown into the same editor instance', async () => {
    const document = fixtureDocuments[0]
    const { editor } = await importFixture(document)
    const serialized = MarkdownService.exportDocument(editor)
    await MarkdownService.importDocument(editor, document, serialized)
    expect(MarkdownService.exportDocument(editor)).toBe(serialized)
  })

  it('preserves persistent occurrence IDs through Lexical serialization and reordering', async () => {
    const fixture = fixtureDocuments[0]
    const document = {
      ...fixture,
      preserveImageIdentity: true,
      images: fixture.images.map((image) => ({ ...image, id: randomUUID(), displayUrl: `/api/assets/${image.assetId}` })),
    }
    let imageIndex = 0
    const markdown = fixture.markdown.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_whole, alt: string, src: string) =>
      `![${alt}](${src} "markframe-occurrence:${document.images[imageIndex++]!.id}")`)
    const editor = buildEditorFromExtensions(createEditorExtension(document))
    await MarkdownService.importDocument(editor, document, markdown)
    const serialized = MarkdownService.exportDocument(editor)
    expect([...serialized.matchAll(/markframe-occurrence:([0-9a-f-]{36})/g)].map((match) => match[1]))
      .toEqual(document.images.map(({ id }) => id))

    const imageLines = serialized.match(/^!\[[^\n]+$/gm) as string[]
    const reordered = serialized.replace(imageLines[0]!, '__IMAGE_A__').replace(imageLines[1]!, imageLines[0]!).replace('__IMAGE_A__', imageLines[1]!)
    await MarkdownService.importDocument(editor, document, reordered)
    const reorderedIds = editor.getEditorState().read(() => descendants($getRoot())
      .flatMap((node) => $isFixtureImageNode(node) ? [node.getImage().id] : []))
    expect(reorderedIds).toEqual([document.images[1]!.id, document.images[0]!.id, document.images[2]!.id])
  })

  it('exports edits to a heading, table cell and fenced code block and re-imports them', async () => {
    const document = fixtureDocuments[0]
    const { editor } = await importFixture(document)
    editor.update(() => {
      const nodes = descendants($getRoot())
      const heading = nodes.find((node) => node instanceof HeadingNode)
      const headingText = heading && descendants(heading).find($isTextNode)
      expect(headingText).toBeDefined()
      headingText?.setTextContent('Edited onboarding heading')

      const cell = nodes.find((node) => node instanceof TableCellNode &&
        descendants(node).some((child) => $isTextNode(child)))
      const cellText = cell && descendants(cell).find($isTextNode)
      expect(cellText).toBeDefined()
      cellText?.setTextContent('Edited permissions cell')

      const code = nodes.find((node) => node instanceof CodeNode)
      const codeText = code && descendants(code).find($isTextNode)
      expect(codeText).toBeDefined()
      codeText?.setTextContent('edited XML payload')
    }, { discrete: true })

    const markdown = MarkdownService.exportDocument(editor)
    expect(markdown).toContain('# Edited onboarding heading')
    expect(markdown).toContain('Edited permissions cell')
    expect(markdown).toContain('```xml\nedited XML payload')

    const reimported = await importFixture({ ...document, markdown })
    expect(reimported.nodes.some((node) => node.heading && node.text.includes('Edited onboarding heading'))).toBe(true)
    expect(reimported.nodes.some((node) => node.text.includes('Edited permissions cell'))).toBe(true)
    expect(reimported.nodes.some((node) => node.codeLanguage === 'xml' && node.text.includes('edited XML payload'))).toBe(true)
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
