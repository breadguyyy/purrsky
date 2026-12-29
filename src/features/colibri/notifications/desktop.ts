import {type DesktopNotification, type DesktopPermission} from './desktopTypes'

/*
 * Apps show notifications through expo-notifications. These only exist so
 * that shared code can import the web version.
 */

export function getDesktopPermission(): DesktopPermission {
  return 'unsupported'
}

export function useDesktopPermission(): DesktopPermission {
  return 'unsupported'
}

export function requestDesktopPermission(): Promise<DesktopPermission> {
  return Promise.resolve('unsupported')
}

export function showDesktopNotification(
  _notification: DesktopNotification,
): boolean {
  return false
}
