import {type NotificationView} from '@colibri-social/sdk'

type Unseen = Pick<NotificationView, 'id' | 'channel' | 'thread' | 'seenAt'>

/** Where a notification is read: its thread, or else its channel. */
export function placeOfNotification(
  notification: Pick<NotificationView, 'channel' | 'thread'>,
): string {
  return notification.thread ?? notification.channel
}

/**
 * Remembers which channel each unseen notification came from, so reading that
 * channel can lower the unread count without waiting for the server.
 */
export class UnseenNotifications {
  private places = new Map<string, string>()

  replace(notifications: readonly Unseen[]) {
    this.places.clear()
    for (const notification of notifications) this.add(notification)
  }

  add(notification: Unseen) {
    if (notification.seenAt) return
    this.places.set(notification.id, placeOfNotification(notification))
  }

  /** Forgets everything from a place, and says how much that was. */
  read(place: string): number {
    let count = 0
    for (const [id, entry] of this.places) {
      if (entry !== place) continue
      this.places.delete(id)
      count++
    }
    return count
  }
}
