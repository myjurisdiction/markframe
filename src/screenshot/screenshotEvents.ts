import type { DocumentImage } from '../fixtures/fixtureTypes'

export const OPEN_SCREENSHOT_EDITOR_EVENT = 'markframe:open-screenshot-editor'
export const SCREENSHOT_EDITS_SAVED_EVENT = 'markframe:screenshot-edits-saved'

export function openScreenshotEditor(image: DocumentImage): void {
  window.dispatchEvent(new CustomEvent<DocumentImage>(OPEN_SCREENSHOT_EDITOR_EVENT, { detail: image }))
}
