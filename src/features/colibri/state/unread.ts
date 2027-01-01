import {useMemo} from 'react'
import {spaceAuthority} from '@colibri-social/lib'

import {countUnreadMentions, isChannelUnread} from './channelUnread'
import {
  useColibriPreferencesQuery,
  useColibriUnreadChannelsQuery,
  useColibriUnreadCountQuery,
} from './queries'

/** Unread notifications: mentions, replies and anything else in the inbox. */
export function useColibriUnreadCount(): number {
  return useColibriUnreadCountQuery().data ?? 0
}

/** Unread mentions for the numbered Chat badge, separate from inbox alerts. */
export function useColibriMentionCount(): number {
  return countUnreadMentions(useColibriUnreadChannelsQuery().data)
}

/** Space DIDs and full channel refs that should not light up an unread dot. */
export function useColibriMutedPlaces() {
  const preferences = useColibriPreferencesQuery().data
  return useMemo(() => {
    const muted = new Set<string>()
    if (preferences) {
      for (const [space, level] of Object.entries(preferences.spaceLevels)) {
        if (level === 'nothing') muted.add(space)
      }
      for (const {subject} of preferences.mutes) {
        if (subject.kind === 'channel') muted.add(subject.channel)
      }
    }
    return muted
  }, [preferences])
}

/**
 * Whether anything in Colibri is unread, leaving out muted Spaces and
 * channels unless they sent a notification.
 */
export function useColibriHasUnread(): boolean {
  const count = useColibriUnreadCount()
  const statuses = useColibriUnreadChannelsQuery().data
  const muted = useColibriMutedPlaces()
  if (count > 0) return true
  if (!statuses) return false
  return statuses.some(status => {
    if (!isChannelUnread(status) || muted.has(status.channel)) return false
    const space = spaceAuthority(status.channel)
    return !space || !muted.has(space)
  })
}
