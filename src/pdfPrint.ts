import { renderScreenshot } from './screenshot/ScreenshotRenderer'
import type { ImageEditState } from '../shared/imageEdits'

export async function prepare(images: ImageEditState[], margin: string) {
  const targets = Array.from(document.images)
  if (targets.length !== images.length) throw new Error('Image count mismatch')
  await document.fonts.ready
  for (const [index, state] of images.entries()) {
    const target = targets[index]
    if (target.dataset.occurrence !== state.occurrenceId) throw new Error('Unexpected image order')
    const url = '/assets/' + state.assetId
    if (state.crop || state.annotations.length) {
      // Only the final composite enters the print tree.
      const blob = await renderScreenshot(url, state, {
        maxWidth: 16384,
        maxHeight: 16384,
        maxPixels: 16_000_000,
      })
      target.src = URL.createObjectURL(blob)
    } else {
      target.src = url
    }
    await target.decode()
  }
  const ruler = document.createElement('div')
  ruler.style.cssText = `position:absolute;width:calc(210mm - 2 * ${margin});height:calc(297mm - 2 * ${margin})`
  document.body.append(ruler)
  const width = Math.floor(ruler.getBoundingClientRect().width)
  const height = Math.floor(ruler.getBoundingClientRect().height) - 4
  ruler.remove()
  document.body.style.width = width + 'px'
  const heading = 'h1,h2,h3,h4,h5,h6'
  for (const image of targets) {
    const block = image.closest('p') ?? image
    let first: Element = block
    while (first.previousElementSibling?.matches(heading)) first = first.previousElementSibling
    // Include the full heading chain, its collapsed margins and a rounding allowance.
    const reserve =
      first === block ? 0 : block.getBoundingClientRect().top - first.getBoundingClientRect().top + 36
    const scale = Math.min(1, width / image.naturalWidth, Math.max(1, height - reserve) / image.naturalHeight)
    image.style.width = image.naturalWidth * scale + 'px'
  }
  // Keep short heading/content pairs atomic. Longer sections can fragment normally.
  for (const title of document.querySelectorAll(heading)) {
    if (title.previousElementSibling?.matches(heading)) continue
    const titles = [title]
    let next = title.nextElementSibling
    while (next?.matches(heading)) {
      titles.push(next)
      next = next.nextElementSibling
    }
    if (!next) continue
    if (next.getBoundingClientRect().bottom - title.getBoundingClientRect().top > height - 32) continue
    const group = document.createElement('div')
    group.className = 'keep'
    title.before(group)
    group.append(...titles, next)
  }
  await document.fonts.ready
}
