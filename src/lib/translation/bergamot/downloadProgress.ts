import {useSyncExternalStore} from 'react'

let downloadProgress: number | null = null
const listeners = new Set<() => void>()

/** `progress` is in `[0, 1]`, or null once nothing is downloading. */
export function setDownloadProgress(progress: number | null) {
  // Reported for every chunk; nobody can see less than a percent.
  const next = progress === null ? null : Math.floor(progress * 100) / 100
  if (next === downloadProgress) return
  downloadProgress = next
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * How far along the current model download is, or null when there is none. A
 * store of its own because the translation context re-renders every post on
 * screen.
 */
export function useModelDownloadProgress() {
  return useSyncExternalStore(
    subscribe,
    () => downloadProgress,
    () => null,
  )
}
