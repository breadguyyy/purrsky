import {useMemo} from 'react'
import {type ChannelView, type MessageView} from '@colibri-social/sdk'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {useColibriRuntime} from '../runtime/provider'
import {type ColibriChannelFeed} from '../state/channelFeed'
import {
  type ColibriEmojiLookup,
  useColibriEmojiLookup,
} from '../state/emojiLookup'
import {type ColibriSpaceLayout} from '../state/queries'
import {type ProfileAnchor} from './profileAnchor'

export type MessageHandlers = {
  onReply: (message: MessageView) => void
  onEdit: (message: MessageView) => void
  onJump: (rkey: string) => void
  onOpenProfile: (did: string, anchor?: ProfileAnchor) => void
  onOpenChannel: (channel: string) => void
  onCreateThread?: (message: MessageView) => void
  onStartSelection?: (message: MessageView) => void
  onToggleSelect?: (rkey: string) => void
}

/** What every message in a list has in common. */
export type MessageSurface = MessageHandlers & {
  feed: ColibriChannelFeed
  community: string
  channel: string
  viewerDid: string | undefined
  canModerate: boolean
  roleColors: ReadonlyMap<string, string>
  emojis: ColibriEmojiLookup
  /** Where messages can be forwarded to. */
  textChannels: readonly ChannelView[]
}

const NO_CHANNELS: readonly ChannelView[] = []

/**
 * Gathers what messages share into one object that only changes when it has
 * to. Rows are memoized on it, so an unstable value here redraws all of them.
 */
export function useMessageSurface({
  feed,
  community,
  channel,
  layout,
  messages,
  ...handlers
}: MessageHandlers & {
  feed: ColibriChannelFeed
  community: string
  channel: string
  layout: ColibriSpaceLayout | undefined
  messages: readonly MessageView[]
}): MessageSurface {
  const {runtime} = useColibriRuntime()
  const viewerDid = runtime?.did
  const emojis = useColibriEmojiLookup(community, messages)
  const members = layout?.members
  const roles = layout?.roles
  const channels = layout?.channels
  const viewer = layout?.community.viewer
  const canModerate =
    !!viewer &&
    (!!viewer.isOwner || (viewer.permissions ?? []).includes('label.apply'))

  const roleColors = useMemo(() => {
    const colors = new Map<string, string>()
    const colored = (roles ?? [])
      .filter(role => role.color)
      .sort((left, right) => right.position - left.position)
    if (!colored.length) return colors
    for (const member of members ?? []) {
      const role = colored.find(entry => member.roles.includes(entry.rkey))
      if (role?.color) colors.set(member.actor.did, role.color)
    }
    return colors
  }, [members, roles])

  const textChannels = useMemo(
    () =>
      channels?.filter(
        entry => entry.type === 'social.colibri.beta.channel.text',
      ) ?? NO_CHANNELS,
    [channels],
  )

  const onReply = useNonReactiveCallback(handlers.onReply)
  const onEdit = useNonReactiveCallback(handlers.onEdit)
  const onJump = useNonReactiveCallback(handlers.onJump)
  const onOpenProfile = useNonReactiveCallback(handlers.onOpenProfile)
  const onOpenChannel = useNonReactiveCallback(handlers.onOpenChannel)
  const createThread = useNonReactiveCallback(handlers.onCreateThread)
  const startSelection = useNonReactiveCallback(handlers.onStartSelection)
  const toggleSelect = useNonReactiveCallback(handlers.onToggleSelect)
  const canCreateThread = !!handlers.onCreateThread
  const canSelect = !!handlers.onStartSelection

  return useMemo(
    () => ({
      feed,
      community,
      channel,
      viewerDid,
      canModerate,
      roleColors,
      emojis,
      textChannels,
      onReply,
      onEdit,
      onJump,
      onOpenProfile,
      onOpenChannel,
      onCreateThread: canCreateThread ? createThread : undefined,
      onStartSelection: canSelect ? startSelection : undefined,
      onToggleSelect: toggleSelect,
    }),
    [
      feed,
      community,
      channel,
      viewerDid,
      canModerate,
      roleColors,
      emojis,
      textChannels,
      onReply,
      onEdit,
      onJump,
      onOpenProfile,
      onOpenChannel,
      canCreateThread,
      createThread,
      canSelect,
      startSelection,
      toggleSelect,
    ],
  )
}
