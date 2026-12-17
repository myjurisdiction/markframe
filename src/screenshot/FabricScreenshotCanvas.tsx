import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Canvas as FabricCanvas, FabricObject } from 'fabric'
import type { AnnotationGeometry, ImageAnnotation, ImageEditState, ImageEditingTool, CropRegion } from '../../shared/imageEdits'
import { displayGeometryToOriginal, displayToOriginal, getScreenshotEditorScale, originalGeometryToDisplay } from './coordinates'
import { renderScreenshotCanvas } from './ScreenshotRenderer'

type Props = {
  sourceUrl: string
  state: ImageEditState
  tool: ImageEditingTool
  color: string
  strokeWidth: number
  zoom: number
  selectedId: string | null
  onSelect: (id: string | null) => void
  onCommit: (next: ImageEditState) => void
  onTextCommit: (id: string, text: string) => void
  onCanvas: (canvas: FabricCanvas | null) => void
  onError: (message: string | null) => void
}

type MarkedObject = FabricObject & { markframeId?: string; markframeBaseFlipX?: boolean; markframeBaseFlipY?: boolean }
type DrawDraft = { object: FabricObject; tool: ImageEditingTool; start: { x: number; y: number }; displayStart: { x: number; y: number } }
type FabricModule = typeof import('fabric')
const MAX_EDITOR_CANVAS_PIXELS = 3_000_000

export function FabricScreenshotCanvas({ sourceUrl, state, tool, color, strokeWidth, zoom, selectedId, onSelect, onCommit, onTextCommit, onCanvas, onError }: Props) {
  const canvasElement = useRef<HTMLCanvasElement>(null)
  const [session, setSession] = useState<{
    fabric: FabricModule
    canvas: FabricCanvas
    originalImage: InstanceType<FabricModule['FabricImage']>
  } | null>(null)
  const selectedIdRef = useRef(selectedId)
  const pendingTextEditId = useRef<string | null>(null)
  const [availableSize, setAvailableSize] = useState({ width: 900, height: 650 })
  selectedIdRef.current = selectedId

  useEffect(() => {
    const parent = canvasElement.current?.parentElement
    if (!parent) return
    const updateAvailableSize = () => setAvailableSize({
      width: Math.max(240, parent.clientWidth - 36),
      height: Math.max(240, parent.clientHeight - 36),
    })
    const resizeObserver = new ResizeObserver(updateAvailableSize)
    resizeObserver.observe(parent)
    updateAvailableSize()
    return () => resizeObserver.disconnect()
  }, [])

  useLayoutEffect(() => {
    const element = canvasElement.current
    if (!element) return
    let cancelled = false
    let activeCanvas: FabricCanvas | null = null
    const initialize = async () => {
      onError(null)
      const fabric = await import('fabric')
      if (cancelled) return
      const originalImage = await fabric.FabricImage.fromURL(sourceUrl)
      if (cancelled) {
        originalImage.dispose()
        return
      }
      activeCanvas = new fabric.Canvas(element, {
        preserveObjectStacking: true,
        stopContextMenu: true,
        allowTouchScrolling: false,
      })
      originalImage.set({ originX: 'left', originY: 'top', left: 0, top: 0, selectable: false, evented: false })
      activeCanvas.add(originalImage)
      onCanvas(activeCanvas)
      setSession({ fabric, canvas: activeCanvas, originalImage })
    }
    void initialize().catch(() => {
      if (!cancelled) onError('Unable to load the original screenshot for editing.')
    })
    return () => {
      cancelled = true
      setSession(null)
      onCanvas(null)
      if (activeCanvas) void activeCanvas.dispose()
    }
  }, [sourceUrl, onCanvas, onError])

  useEffect(() => {
    if (!session) return
    const { fabric, canvas, originalImage } = session
    let cancelled = false
    let unsubscribe: (() => void) | undefined
    const full = { x: 0, y: 0, width: state.originalWidth, height: state.originalHeight }
    // The editor always displays the immutable full source. Crop metadata is
    // previewed with an outline so users can expand, adjust or reset it.
    const viewport: CropRegion = full
    const scale = getScreenshotEditorScale(
      state.originalWidth,
      state.originalHeight,
      availableSize.width,
      availableSize.height,
      zoom,
    )
    const width = Math.max(1, Math.round(viewport.width * scale))
    const height = Math.max(1, Math.round(viewport.height * scale))

    const build = async () => {
      onError(null)
      const imageElement = originalImage.getElement() as HTMLImageElement
      const hasBlur = state.annotations.some((annotation) => annotation.type === 'blur')
      const blurOverlay = hasBlur
        ? await renderScreenshotCanvas(sourceUrl, state, {
          cropOverride: null,
          includeVectors: false,
          includeSource: false,
          maxWidth: viewport.width * scale,
          maxHeight: viewport.height * scale,
          maxPixels: MAX_EDITOR_CANVAS_PIXELS,
        }, imageElement)
        : null
      if (cancelled) return
      // Replace overlays together, leaving the decoded source in place.
      canvas.discardActiveObject()
      for (const object of canvas.getObjects()) {
        if (object === originalImage) continue
        canvas.remove(object)
        object.dispose()
      }
      // Metadata represents individual objects, not transformed groups.
      canvas.selection = false
      canvas.selectionKey = null
      if (canvas.width !== width || canvas.height !== height) canvas.setDimensions({ width, height })
      originalImage.set({ scaleX: width / originalImage.width, scaleY: height / originalImage.height })
      originalImage.setCoords()
      if (blurOverlay) {
        const blurredPixels = new fabric.FabricImage(blurOverlay)
        blurredPixels.set({
          originX: 'left', originY: 'top', left: 0, top: 0, scaleX: width / blurOverlay.width, scaleY: height / blurOverlay.height,
          selectable: false, evented: false, excludeFromExport: false,
        })
        canvas.add(blurredPixels)
      }

      let createdTextObject: InstanceType<typeof fabric.Textbox> | null = null
      for (const annotation of state.annotations) {
        const object = createFabricObject(annotation, scale, viewport, fabric)
        if (!object) continue
        Object.assign(object, {
          markframeId: annotation.id,
          ...(annotation.type === 'arrow' ? { markframeBaseFlipX: annotation.flipX, markframeBaseFlipY: annotation.flipY } : {}),
        })
        if (object instanceof fabric.Textbox) object.hiddenTextareaContainer = canvas.wrapperEl
        object.setControlsVisibility({ mtr: false })
        canvas.add(object)
        if (annotation.id === selectedIdRef.current) canvas.setActiveObject(object)
        if (annotation.id === pendingTextEditId.current && object instanceof fabric.Textbox) createdTextObject = object
      }
      if (createdTextObject) {
        pendingTextEditId.current = null
        canvas.setActiveObject(createdTextObject)
        createdTextObject.enterEditing()
        createdTextObject.selectAll()
      }
      if (state.crop) {
        const crop = originalGeometryToDisplay(state.crop, scale, viewport)
        const cropOutline = new fabric.Rect({
          left: crop.x, top: crop.y, width: crop.width, height: crop.height, fill: 'rgba(103, 88, 223, 0.08)', stroke: '#ffffff', strokeWidth: 2,
          strokeDashArray: [8, 5], selectable: false, evented: false, originX: 'left', originY: 'top',
        })
        canvas.add(cropOutline)
      }
      canvas.requestRenderAll()

      let drag: DrawDraft | null = null
      let startPoint: { x: number; y: number } | null = null
      let cropDraft: InstanceType<typeof fabric.Rect> | null = null
      const onMouseDown = ({ scenePoint, target }: { scenePoint: { x: number; y: number }; target?: FabricObject }) => {
        if (tool === 'select') {
          onSelect((target as MarkedObject | undefined)?.markframeId ?? null)
          return
        }
        if (tool === 'crop') {
          startPoint = { x: scenePoint.x, y: scenePoint.y }
          cropDraft = new fabric.Rect({ left: scenePoint.x, top: scenePoint.y, width: 1, height: 1, originX: 'left', originY: 'top', fill: 'rgba(103,88,223,.12)', stroke: '#ffffff', strokeWidth: 2, strokeDashArray: [8, 5], selectable: false, evented: false })
          canvas.add(cropDraft)
          return
        }
        if (tool === 'text') {
          const point = displayToOriginal(scenePoint, scale, viewport)
          const annotation: ImageAnnotation = {
            id: crypto.randomUUID(), type: 'text',
            geometry: fitCrop({
              x: Math.min(point.x, state.originalWidth - 260),
              y: Math.min(point.y, state.originalHeight - 70),
              width: 260, height: 70,
            }, state.originalWidth, state.originalHeight),
            text: 'Text', style: { color, fontSize: 32, fontFamily: 'Arial', fontWeight: 'normal' },
          }
          pendingTextEditId.current = annotation.id
          onSelect(annotation.id)
          onCommit({ ...state, annotations: [...state.annotations, annotation] })
          return
        }
        const display = displayToOriginal(scenePoint, scale, viewport)
        const local = { x: scenePoint.x, y: scenePoint.y }
        const draftObject = createDraftObject(tool, local, color, strokeWidth, fabric)
        if (!draftObject) return
        drag = { object: draftObject, tool, start: display, displayStart: local }
        canvas.add(draftObject)
      }
      const onMouseMove = ({ scenePoint }: { scenePoint: { x: number; y: number } }) => {
        if (startPoint && cropDraft) {
          cropDraft.set({ left: Math.min(startPoint.x, scenePoint.x), top: Math.min(startPoint.y, scenePoint.y), width: Math.max(1, Math.abs(scenePoint.x - startPoint.x)), height: Math.max(1, Math.abs(scenePoint.y - startPoint.y)) })
          canvas.requestRenderAll()
          return
        }
        if (!drag) return
        const startX = drag.displayStart.x
        const startY = drag.displayStart.y
        const left = Math.min(scenePoint.x, startX)
        const top = Math.min(scenePoint.y, startY)
        const start = drag.object as FabricObject & { set: (props: Record<string, unknown>) => void }
        if (drag.object instanceof fabric.Ellipse) {
          drag.object.set({ left, top, rx: Math.max(0.5, Math.abs(scenePoint.x - startX) / 2), ry: Math.max(0.5, Math.abs(scenePoint.y - startY) / 2) })
        } else if (drag.object instanceof fabric.Line) {
          drag.object.set({ x1: startX, y1: startY, x2: scenePoint.x, y2: scenePoint.y })
        } else {
          start.set({ left, top, width: Math.max(1, Math.abs(scenePoint.x - startX)), height: Math.max(1, Math.abs(scenePoint.y - startY)) })
        }
        canvas.requestRenderAll()
      }
      const onMouseUp = ({ scenePoint }: { scenePoint: { x: number; y: number } }) => {
        if (tool === 'crop' && startPoint) {
          const start = displayToOriginal(startPoint, scale, viewport)
          const end = displayToOriginal(scenePoint, scale, viewport)
          const crop = normalizeGeometry(start, end)
          if (cropDraft) canvas.remove(cropDraft)
          cropDraft = null
          if (crop.width > 8 && crop.height > 8) onCommit({ ...state, crop: fitCrop(crop, state.originalWidth, state.originalHeight) })
          startPoint = null
          return
        }
        if (!drag) return
        canvas.remove(drag.object)
        const start = drag.start
        const end = displayToOriginal(scenePoint, scale, viewport)
        const geometry = fitCrop(normalizeGeometry(start, end), state.originalWidth, state.originalHeight)
        if (drag.tool === 'arrow' ? Math.max(geometry.width, geometry.height) < 4 : Math.min(geometry.width, geometry.height) < 4) { drag = null; return }
        const annotation = makeAnnotation(drag.tool, geometry, start, end, color, strokeWidth)
        if (annotation) onCommit({ ...state, annotations: [...state.annotations, annotation] })
        drag = null
      }
      const commitModified = ({ target }: { target?: FabricObject }) => {
        if (!target) return
        const id = (target as MarkedObject).markframeId
        if (!id) return
        const current = state.annotations.find((annotation) => annotation.id === id)
        if (!current) return
        const geometry = displayGeometryToOriginal({
          x: target.left ?? 0,
          y: target.top ?? 0,
          width: Math.max(1, target.width * target.scaleX),
          height: Math.max(1, target.height * target.scaleY),
        }, scale, viewport)
        const bounds = fitCrop(geometry, state.originalWidth, state.originalHeight)
        const markedTarget = target as MarkedObject
        const next = state.annotations.map((annotation) => annotation.id === id
          ? {
              ...annotation,
              geometry: bounds,
              ...(annotation.type === 'arrow' ? {
                flipX: Boolean(markedTarget.markframeBaseFlipX) !== target.flipX,
                flipY: Boolean(markedTarget.markframeBaseFlipY) !== target.flipY,
              } : {}),
              ...(annotation.type === 'text' && target instanceof fabric.Textbox ? { text: target.text } : {}),
            } as ImageAnnotation
          : annotation)
        onCommit({ ...state, annotations: next })
      }
      const onTextExited = ({ target }: { target: FabricObject }) => {
        const id = (target as MarkedObject).markframeId
        if (id && target instanceof fabric.Textbox) onTextCommit(id, target.text)
      }
      const onSelection = ({ selected }: { selected: FabricObject[] }) => onSelect((selected[0] as MarkedObject | undefined)?.markframeId ?? null)
      const onSelectionCleared = () => onSelect(null)
      unsubscribe = canvas.on({ 'mouse:down': onMouseDown, 'mouse:move': onMouseMove, 'mouse:up': onMouseUp, 'object:modified': commitModified, 'text:editing:exited': onTextExited, 'selection:created': onSelection, 'selection:updated': onSelection, 'selection:cleared': onSelectionCleared })
    }
    void build().catch(() => {
      if (!cancelled) onError('Unable to load the original screenshot for editing.')
    })
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [session, sourceUrl, state, tool, color, strokeWidth, zoom, availableSize, onCommit, onSelect, onTextCommit, onError])

  return <canvas ref={canvasElement} aria-label="Screenshot annotation canvas" />
}

export function deleteCanvasAnnotation(canvas: FabricCanvas | null, state: ImageEditState, onCommit: (next: ImageEditState) => void, onSelect: (id: string | null) => void) {
  const selected = canvas?.getActiveObject() as MarkedObject | undefined
  if (!selected?.markframeId) return
  const id = selected.markframeId
  canvas?.remove(selected)
  onCommit({ ...state, annotations: state.annotations.filter((annotation) => annotation.id !== id) })
  onSelect(null)
}

function createDraftObject(tool: ImageEditingTool, point: { x: number; y: number }, color: string, width: number, fabric: FabricModule): FabricObject | null {
  const common = { left: point.x, top: point.y, width: 1, height: 1, originX: 'left' as const, originY: 'top' as const, fill: 'transparent', stroke: color, strokeWidth: width, selectable: false, evented: false, objectCaching: false }
  if (tool === 'rectangle' || tool === 'blur') return new fabric.Rect({ ...common, strokeDashArray: tool === 'blur' ? [5, 4] : undefined, fill: tool === 'blur' ? 'rgba(103,88,223,.12)' : 'transparent' })
  if (tool === 'ellipse') return new fabric.Ellipse({ ...common, rx: 0.5, ry: 0.5 })
  if (tool === 'arrow') return new fabric.Line([point.x, point.y, point.x, point.y], { ...common })
  return null
}

function createFabricObject(annotation: ImageAnnotation, scale: number, viewport: CropRegion, fabric: FabricModule): FabricObject | null {
  const geometry = originalGeometryToDisplay(annotation.geometry, scale, viewport)
  const selectable = true
  const origin = { left: geometry.x, top: geometry.y, originX: 'left' as const, originY: 'top' as const, selectable, evented: true, lockRotation: true, objectCaching: false }
  switch (annotation.type) {
    case 'rectangle':
      return new fabric.Rect({ ...origin, width: geometry.width, height: geometry.height, fill: annotation.style.fillColor ?? 'transparent', stroke: annotation.style.strokeColor, strokeWidth: annotation.style.strokeWidth * scale, transparentCorners: false })
    case 'ellipse':
      return new fabric.Ellipse({ ...origin, rx: geometry.width / 2, ry: geometry.height / 2, fill: annotation.style.fillColor ?? 'transparent', stroke: annotation.style.strokeColor, strokeWidth: annotation.style.strokeWidth * scale })
    case 'arrow':
      return new fabric.Path(arrowPath(geometry.width, geometry.height, annotation.flipX, annotation.flipY, annotation.style.strokeWidth * scale), {
        ...origin, fill: undefined, stroke: annotation.style.strokeColor, strokeWidth: annotation.style.strokeWidth * scale, strokeLineCap: 'round', strokeLineJoin: 'round', flipX: false, flipY: false,
      })
    case 'text':
      return new fabric.Textbox(annotation.text, {
        ...origin, width: geometry.width, fontSize: annotation.style.fontSize * scale,
        fontFamily: annotation.style.fontFamily, fontWeight: annotation.style.fontWeight, fill: annotation.style.color,
        splitByGrapheme: false, editable: true, padding: 0,
      })
    case 'blur':
      return new fabric.Rect({ ...origin, width: geometry.width, height: geometry.height, fill: 'rgba(103,88,223,.08)', stroke: '#6758df', strokeWidth: 2, strokeDashArray: [6, 4] })
  }
}

function makeAnnotation(tool: ImageEditingTool, geometry: AnnotationGeometry, start: { x: number; y: number }, end: { x: number; y: number }, color: string, strokeWidth: number): ImageAnnotation | null {
  const style = { strokeColor: color, strokeWidth, fillColor: null }
  if (tool === 'rectangle') return { id: crypto.randomUUID(), type: 'rectangle', geometry, style }
  if (tool === 'ellipse') return { id: crypto.randomUUID(), type: 'ellipse', geometry, style }
  if (tool === 'arrow') return { id: crypto.randomUUID(), type: 'arrow', geometry, style, flipX: end.x < start.x, flipY: end.y < start.y }
  if (tool === 'blur') return { id: crypto.randomUUID(), type: 'blur', geometry, intensity: 12 }
  return null
}

function normalizeGeometry(start: { x: number; y: number }, end: { x: number; y: number }): AnnotationGeometry {
  return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) }
}

function fitCrop(geometry: AnnotationGeometry, width: number, height: number): AnnotationGeometry {
  const x = clamp(geometry.x, 0, width - 1)
  const y = clamp(geometry.y, 0, height - 1)
  return { x, y, width: clamp(geometry.width, 1, width - x), height: clamp(geometry.height, 1, height - y) }
}

function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, value)) }

function arrowPath(width: number, height: number, flipX: boolean, flipY: boolean, strokeWidth: number): string {
  const x1 = flipX ? width : 0
  const y1 = flipY ? height : 0
  const x2 = flipX ? 0 : width
  const y2 = flipY ? 0 : height
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const head = Math.max(8, strokeWidth * 4)
  const leftX = x2 - head * Math.cos(angle - Math.PI / 6)
  const leftY = y2 - head * Math.sin(angle - Math.PI / 6)
  const rightX = x2 - head * Math.cos(angle + Math.PI / 6)
  const rightY = y2 - head * Math.sin(angle + Math.PI / 6)
  return `M ${x1} ${y1} L ${x2} ${y2} M ${leftX} ${leftY} L ${x2} ${y2} L ${rightX} ${rightY}`
}
