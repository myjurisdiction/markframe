import type { ImageEditState } from '../../shared/imageEdits'

export type ImageEditHistory = {
  past: ImageEditState[]
  present: ImageEditState
  future: ImageEditState[]
}

export function createImageEditHistory(present: ImageEditState): ImageEditHistory {
  return { past: [], present, future: [] }
}

export function commitImageEdit(history: ImageEditHistory, next: ImageEditState, limit = 40): ImageEditHistory {
  if (JSON.stringify(history.present) === JSON.stringify(next)) return history
  return {
    past: [...history.past, history.present].slice(-limit),
    present: next,
    future: [],
  }
}

export function undoImageEdit(history: ImageEditHistory): ImageEditHistory {
  if (history.past.length === 0) return history
  const previous = history.past.at(-1)!
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] }
}

export function redoImageEdit(history: ImageEditHistory): ImageEditHistory {
  if (history.future.length === 0) return history
  const [next, ...future] = history.future
  return { past: [...history.past, history.present], present: next!, future }
}
