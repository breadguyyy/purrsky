import {navigateToPath} from '#/Navigation'
import {
  colibriNotificationPath,
  type ColibriPushPayload,
} from './notificationPath'

export type {ColibriPushPayload} from './notificationPath'
export {colibriNotificationPath} from './notificationPath'

export function openColibriNotification(payload: ColibriPushPayload) {
  if (payload.type === 'read') return
  const path = colibriNotificationPath(payload)
  if (!path) return
  void navigateToPath(path)
}
