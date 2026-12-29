import {spaceAuthority} from '@colibri-social/lib'

import {isChannelUnread} from './channelUnread'
import {
  useColibriPreferencesQuery,
  useColibriUnreadChannelsQuery,
  useColibriUnreadCountQuery,
} from './queries'

/** Unread notifications: mentions, replies and anything else in the inbox. */
export function useColibriUnreadCount(): number {
  return useColibriUnreadCountQuery().data ?? 0
}

/**
 * Whether anything in Colibri is unread, leaving out muted Spaces and
 * channels unless they sent a notification.
 */
export function useColibriHasUnread(): boolean {
  const count = useColibriUnreadCount()
  const statuses = useColibriUnreadChannelsQuery().data
  const preferences = useColibriPreferencesQuery().data
  if (count > 0) return true
  if (!statuses || !preferences) return false

  const muted = new Set<string>()
  for (const {subject} of preferences.mutes) {
    if (subject.kind === 'channel') muted.add(subject.channel)
  }
  return statuses.some(status => {
    if (!isChannelUnread(status) || muted.has(status.channel)) return false
    const space = spaceAuthority(status.channel)
    return !space || preferences.spaceLevels[space] !== 'nothing'
  })
}
