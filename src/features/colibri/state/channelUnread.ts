import {type social} from '@colibri-social/lexicons'
import {spaceAuthority} from '@colibri-social/lib'
import {type QueryClient} from '@tanstack/react-query'

import {colibriKeys} from './keys'
import {type ColibriSpaceLayout} from './queries'

type UnreadStatus = social.colibri.beta.channel.defs.UnreadStatus

/** Count mentions rather than ordinary unread messages or inbox notifications. */
export function countUnreadMentions(
  statuses: readonly Pick<UnreadStatus, 'unreadMentions'>[] | undefined,
) {
  return (
    statuses?.reduce((total, status) => total + status.unreadMentions, 0) ?? 0
  )
}

/**
 * Whether a channel has messages the user can go and read. Voice channels have
 * a text chat this app doesn't show, so a dot for one could never be cleared.
 */
export function isChannelUnread(status: UnreadStatus) {
  return (
    status.hasUnread &&
    !status.channel.includes('/social.colibri.beta.channel.voice/')
  )
}

/**
 * Updates every cached copy of a channel's unread state, so dots follow new
 * messages and reading without asking the server again.
 */
export function setChannelUnread(
  queryClient: QueryClient,
  channel: string,
  hasUnread: boolean,
) {
  // Returning undefined leaves the cache entry untouched.
  const patch = (statuses: UnreadStatus[] | undefined) => {
    const current = statuses?.find(status => status.channel === channel)
    if (!statuses || !current) return undefined
    if (
      current.hasUnread === hasUnread &&
      (hasUnread || !current.unreadMentions)
    ) {
      return undefined
    }
    return statuses.map(status =>
      status === current
        ? {
            ...status,
            hasUnread,
            unreadMentions: hasUnread ? status.unreadMentions : 0,
          }
        : status,
    )
  }

  queryClient.setQueriesData<UnreadStatus[]>(
    {queryKey: [colibriKeys.unreadChannels([])[0]]},
    patch,
  )
  const space = spaceAuthority(channel)
  if (!space) return
  queryClient.setQueryData<ColibriSpaceLayout>(
    colibriKeys.spaceLayout(space),
    layout => {
      const unread = patch(layout?.unread)
      return layout && unread ? {...layout, unread} : undefined
    },
  )
}
