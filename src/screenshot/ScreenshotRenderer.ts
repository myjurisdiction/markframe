import type { BlurAnnotation, ImageAnnotation, ImageEditState } from '../../shared/imageEdits'

export type ScreenshotRenderOptions = {
  maxWidth?: number
  maxHeight?: number
  /** Caps preview allocation; a PDF renderer can raise this for print output. */
  maxPixels?: number
  cropOverride?: ImageEditState['crop']
  includeVectors?: boolean
  includeBlur?: boolean
  includeSource?: boolean
}

export async function renderScreenshot(
  sourceUrl: string,
  state: ImageEditState,
  options: ScreenshotRenderOptions = {},
): Promise<Blob> {
  const canvas = await renderScreenshotCanvas(sourceUrl, state, options)
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob)
    else reject(new Error('Unable to render screenshot preview.'))
  }, 'image/png'))
}

export async function renderScreenshotCanvas(
  sourceUrl: string,
  state: ImageEditState,
  options: ScreenshotRenderOptions = {},
  sourceImage?: HTMLImageElement,
): Promise<HTMLCanvasElement> {
  const image = sourceImage ?? await loadSourceImage(sourceUrl)
  const imageWidth = image.naturalWidth || image.width
  const imageHeight = image.naturalHeight || image.height
  const crop = options.cropOverride === undefined ? state.crop : options.cropOverride
  const region = crop ?? { x: 0, y: 0, width: imageWidth, height: imageHeight }
  const maxWidth = options.maxWidth ?? 1200
  const maxHeight = options.maxHeight ?? 1800
  const maxPixels = options.maxPixels ?? 2_000_000
  const scale = Math.min(1, maxWidth / region.width, maxHeight / region.height,
    Math.sqrt(maxPixels / (region.width * region.height)))
  const width = Math.max(1, Math.round(region.width * scale))
  const height = Math.max(1, Math.round(region.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Screenshot preview canvas is unavailable.')
  if (options.includeSource !== false) {
    context.drawImage(image, region.x, region.y, region.width, region.height, 0, 0, width, height)
  }

  if (options.includeBlur !== false) {
    const blurredSources = new Map<number, HTMLCanvasElement>()
    for (const annotation of state.annotations) {
      if (annotation.type === 'blur') renderBlurRegion(context, image, annotation, region, scale, blurredSources)
    }
  }
  if (options.includeVectors !== false) {
    for (const annotation of state.annotations) {
      if (annotation.type !== 'blur') renderVector(context, annotation, region, scale)
    }
  }

  return canvas
}

function renderBlurRegion(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  blur: BlurAnnotation,
  crop: { x: number; y: number; width: number; height: number },
  scale: number,
  blurredSources: Map<number, HTMLCanvasElement>,
) {
  const outputWidth = Math.max(1, Math.round(crop.width * scale))
  const outputHeight = Math.max(1, Math.round(crop.height * scale))
  let blurred = blurredSources.get(blur.intensity)
  if (!blurred) {
    blurred = document.createElement('canvas')
    blurred.width = outputWidth
    blurred.height = outputHeight
    const blurredContext = blurred.getContext('2d')
    if (!blurredContext) return
    blurredContext.filter = `blur(${Math.max(1, blur.intensity * scale)}px)`
    blurredContext.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, outputWidth, outputHeight)
    // At print resolution each cached layer can cost tens of MB. Keep only
    // the most recent intensity without changing the order of overlapping blurs.
    if (outputWidth * outputHeight > 3_000_000) {
      for (const previous of blurredSources.values()) previous.width = 0
      blurredSources.clear()
    }
    blurredSources.set(blur.intensity, blurred)
  }

  const x = (blur.geometry.x - crop.x) * scale
  const y = (blur.geometry.y - crop.y) * scale
  context.save()
  context.beginPath()
  context.rect(x, y, blur.geometry.width * scale, blur.geometry.height * scale)
  context.clip()
  context.drawImage(blurred, 0, 0)
  context.restore()
}

function renderVector(
  context: CanvasRenderingContext2D,
  annotation: Exclude<ImageAnnotation, BlurAnnotation>,
  crop: { x: number; y: number; width: number; height: number },
  scale: number,
) {
  const { geometry } = annotation
  const x = (geometry.x - crop.x) * scale
  const y = (geometry.y - crop.y) * scale
  const width = geometry.width * scale
  const height = geometry.height * scale
  context.save()
  if (annotation.type === 'text') {
    context.fillStyle = annotation.style.color
    context.font = `${annotation.style.fontWeight} ${annotation.style.fontSize * scale}px ${annotation.style.fontFamily}`
    const lines = annotation.text.split('\n').flatMap((line) => wrapText(context, line, width))
    const lineHeight = annotation.style.fontSize * 1.25 * scale
    context.beginPath()
    context.rect(x, y, width, height)
    context.clip()
    lines.forEach((line, index) => context.fillText(line, x, y + annotation.style.fontSize * scale + index * lineHeight, width))
    context.restore()
    return
  }

  context.strokeStyle = annotation.style.strokeColor
  context.lineWidth = annotation.style.strokeWidth * scale
  context.fillStyle = annotation.style.fillColor ?? 'transparent'
  context.beginPath()
  if (annotation.type === 'rectangle') context.rect(x, y, width, height)
  if (annotation.type === 'ellipse') context.ellipse(x + width / 2, y + height / 2, Math.max(1, width / 2), Math.max(1, height / 2), 0, 0, Math.PI * 2)
  if (annotation.type === 'arrow') {
    const x1 = annotation.flipX ? x + width : x
    const y1 = annotation.flipY ? y + height : y
    const x2 = annotation.flipX ? x : x + width
    const y2 = annotation.flipY ? y : y + height
    context.moveTo(x1, y1)
    context.lineTo(x2, y2)
    const angle = Math.atan2(y2 - y1, x2 - x1)
    const head = Math.max(8 * scale, annotation.style.strokeWidth * 4 * scale)
    context.moveTo(x2, y2)
    context.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6))
    context.moveTo(x2, y2)
    context.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6))
  }
  if (annotation.style.fillColor) context.fill()
  context.stroke()
  context.restore()
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line)
      line = word
    } else {
      line = candidate
    }
  }
  if (line) lines.push(line)
  return lines
}

function loadSourceImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Unable to load the original screenshot.'))
    image.src = url
  })
}
