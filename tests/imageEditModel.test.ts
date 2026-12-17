import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createEmptyImageEdit } from '../shared/imageEdits'
import { createImageEditHistory, commitImageEdit, redoImageEdit, undoImageEdit } from '../src/screenshot/imageEditHistory'
import { displayGeometryToOriginal, displayToOriginal, getScreenshotEditorScale, originalGeometryToDisplay, originalToDisplay } from '../src/screenshot/coordinates'

describe('screenshot edit model', () => {
  it('round-trips points and geometry through a scaled cropped viewport', () => {
    const viewport = { x: 300, y: 150, width: 500, height: 350 }
    const point = { x: 420, y: 240 }
    expect(displayToOriginal(originalToDisplay(point, 0.5, viewport), 0.5, viewport)).toEqual(point)
    const geometry = { x: 350, y: 190, width: 100, height: 40 }
    expect(displayGeometryToOriginal(originalGeometryToDisplay(geometry, 0.5, viewport), 0.5, viewport)).toEqual(geometry)
  })

  it('fits the full tall and high-resolution sources into the editor view', () => {
    const tallScale = getScreenshotEditorScale(1920, 3740, 1100, 650, 1)
    expect(1920 * tallScale).toBeLessThanOrEqual(1100)
    expect(3740 * tallScale).toBeLessThanOrEqual(650)

    const wideScale = getScreenshotEditorScale(3840, 2160, 1100, 650, 1)
    expect(3840 * wideScale).toBeLessThanOrEqual(1100)
    expect(2160 * wideScale).toBeLessThanOrEqual(650)
    expect(3840 * getScreenshotEditorScale(3840, 2160, 1100, 650, 4)).toBeGreaterThan(3840 * wideScale)
  })

  it('keeps occurrence states independent and invalidates redo after a new edit', () => {
    const first = createEmptyImageEdit(randomUUID(), randomUUID(), 300, 200)
    const otherOccurrence = createEmptyImageEdit(randomUUID(), first.assetId, 300, 200)
    const firstEdit = { ...first, crop: { x: 0, y: 0, width: 150, height: 100 } }
    expect(otherOccurrence.crop).toBeNull()

    const history = commitImageEdit(createImageEditHistory(first), firstEdit)
    const undone = undoImageEdit(history)
    expect(undone.present.crop).toBeNull()
    const redone = redoImageEdit(undone)
    expect(redone.present.crop).toEqual(firstEdit.crop)
    const branched = commitImageEdit(undone, { ...first, crop: { x: 10, y: 10, width: 100, height: 80 } })
    expect(branched.future).toHaveLength(0)
  })
})
