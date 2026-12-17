import type { AnnotationGeometry, CropRegion } from '../../shared/imageEdits'

export type ImagePoint = { x: number; y: number }

export function getScreenshotEditorScale(
  imageWidth: number,
  imageHeight: number,
  availableWidth: number,
  availableHeight: number,
  zoom: number,
): number {
  const imagePixels = imageWidth * imageHeight
  const fitScale = Math.min(
    1,
    availableWidth / imageWidth,
    availableHeight / imageHeight,
    Math.sqrt(2_000_000 / imagePixels),
  )
  return Math.min(fitScale * zoom, Math.sqrt(3_000_000 / imagePixels))
}

export function originalToDisplay(point: ImagePoint, scale: number, viewport: CropRegion): ImagePoint {
  return { x: (point.x - viewport.x) * scale, y: (point.y - viewport.y) * scale }
}

export function displayToOriginal(point: ImagePoint, scale: number, viewport: CropRegion): ImagePoint {
  return { x: point.x / scale + viewport.x, y: point.y / scale + viewport.y }
}

export function originalGeometryToDisplay(geometry: AnnotationGeometry, scale: number, viewport: CropRegion): AnnotationGeometry {
  const origin = originalToDisplay(geometry, scale, viewport)
  return { ...origin, width: geometry.width * scale, height: geometry.height * scale }
}

export function displayGeometryToOriginal(geometry: AnnotationGeometry, scale: number, viewport: CropRegion): AnnotationGeometry {
  const origin = displayToOriginal(geometry, scale, viewport)
  return { ...origin, width: geometry.width / scale, height: geometry.height / scale }
}
