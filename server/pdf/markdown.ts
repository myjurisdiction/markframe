import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfm } from 'micromark-extension-gfm'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { toHast } from 'mdast-util-to-hast'
import { toHtml } from 'hast-util-to-html'
import type { Element, Root } from 'hast'
import { ApiError } from '../services/DocumentService'
import type { ImageOccurrence } from '../../shared/versions'

export function renderMarkdown<T extends ImageOccurrence>(snapshot: { markdown: string; images: T[] }) {
  const tree = fromMarkdown(snapshot.markdown, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  })
  // Raw HTML is disabled. Only local occurrence IDs may supply image data.
  const html = toHast(tree)
  const images: T[] = []
  const byId = new Map(snapshot.images.map((image) => [image.id, image]))
  function prepare(parent: Root | Element) {
    for (const node of parent.children) {
      if (node.type !== 'element') continue
      const props = node.properties
      if (node.tagName === 'img') {
        const id = String(props.title).match(/markframe-occurrence:([0-9a-f-]{36})/i)?.[1]
        const image = id && byId.get(id)
        if (!image || image.markdownSrc !== props.src) {
          throw new ApiError(422, 'invalid_image_reference', 'A screenshot could not be matched to a saved image.')
        }
        node.properties = { alt: props.alt, dataOccurrence: image.id }
        images.push(image)
      }
      if (node.tagName === 'a' && !/^(https?:\/\/|mailto:|#)/i.test(String(props.href))) delete props.href
      prepare(node)
    }
  }
  if (html.type !== 'root') throw new Error('Invalid Markdown tree')
  prepare(html)
  return { body: toHtml(html), images }
}
