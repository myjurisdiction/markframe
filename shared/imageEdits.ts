export type AnnotationGeometry = {
  x: number
  y: number
  width: number
  height: number
}

export type CropRegion = AnnotationGeometry

export type AnnotationStyle = {
  strokeColor: string
  strokeWidth: number
  fillColor: string | null
}

export type RectangleAnnotation = {
  id: string
  type: 'rectangle'
  geometry: AnnotationGeometry
  style: AnnotationStyle
}

export type EllipseAnnotation = {
  id: string
  type: 'ellipse'
  geometry: AnnotationGeometry
  style: AnnotationStyle
}

export type ArrowAnnotation = {
  id: string
  type: 'arrow'
  geometry: AnnotationGeometry
  style: AnnotationStyle
  flipX: boolean
  flipY: boolean
}

export type TextAnnotation = {
  id: string
  type: 'text'
  geometry: AnnotationGeometry
  text: string
  style: {
    color: string
    fontSize: number
    fontFamily: 'Arial'
    fontWeight: 'normal' | 'bold'
  }
}

export type BlurAnnotation = {
  id: string
  type: 'blur'
  geometry: AnnotationGeometry
  intensity: number
}

export type ImageAnnotation = RectangleAnnotation | EllipseAnnotation | ArrowAnnotation | TextAnnotation | BlurAnnotation

export type ImageEditState = {
  schemaVersion: 1
  occurrenceId: string
  assetId: string
  originalWidth: number
  originalHeight: number
  crop: CropRegion | null
  annotations: ImageAnnotation[]
}

export type ImageEditingTool = 'select' | 'rectangle' | 'ellipse' | 'arrow' | 'text' | 'blur' | 'crop'

export type PersistedImageEdit = ImageEditState & {
  revision: number
  updatedAt: string | null
}

export function createEmptyImageEdit(
  occurrenceId: string,
  assetId: string,
  originalWidth: number,
  originalHeight: number,
): ImageEditState {
  return { schemaVersion: 1, occurrenceId, assetId, originalWidth, originalHeight, crop: null, annotations: [] }
}
