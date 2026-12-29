import {useSyncExternalStore} from 'react'

import {type DesktopNotification, type DesktopPermission} from './desktopTypes'

const listeners = new Set<() => void>()

function announce() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Permission can also change in the browser's own settings.
  window.addEventListener('focus', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('focus', listener)
  }
}

export function getDesktopPermission(): DesktopPermission {
  return typeof Notification === 'undefined'
    ? 'unsupported'
    : Notification.permission
}

export function useDesktopPermission(): DesktopPermission {
  return useSyncExternalStore(
    subscribe,
    getDesktopPermission,
    getDesktopPermission,
  )
}

/** Browsers only show the question in response to a click. */
export async function requestDesktopPermission(): Promise<DesktopPermission> {
  if (getDesktopPermission() === 'default') {
    await Notification.requestPermission()
    announce()
  }
  return getDesktopPermission()
}

/** Shows a system notification. Returns whether the browser accepted it. */
export function showDesktopNotification({
  title,
  body,
  tag,
  icon,
  onOpen,
}: DesktopNotification): boolean {
  if (getDesktopPermission() !== 'granted') return false
  try {
    const shown = new Notification(title, {body, tag, icon})
    shown.onclick = () => {
      window.focus()
      onOpen?.()
      shown.close()
    }
    return true
  } catch {
    // Chrome on Android only allows notifications from a service worker.
    return false
  }
}
