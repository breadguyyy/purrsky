import {type LiveEvent} from '@colibri-social/sdk'
import {
  type BridgedReactor,
  type MessageView,
  type ReactionEmojiRef,
} from '@colibri-social/sdk'
import {type InfiniteData, type QueryClient} from '@tanstack/react-query'

import {type ColibriRuntime} from '../runtime/createColibriRuntime'
import {setChannelUnread} from './channelUnread'
import {colibriKeys} from './keys'
import {colibriLocalStore} from './localStore'
import {placeOfNotification, UnseenNotifications} from './unseenNotifications'

type NotificationPage = Awaited<
  ReturnType<ColibriRuntime['notifications']['list']>
>

const LAYOUT_DELAY_MS = 250
/** People come and go all the time in a big Space. */
const MEMBERS_DELAY_MS = 5_000

export type ColibriFeedEvent =
  | {type: 'message'; channel: string; message: MessageView}
  | {type: 'messageUpdate'; channel: string; message: MessageView}
  | {type: 'messageDelete'; channel: string; rkey: string}
  /** This device has shown the newest message in the channel. */
  | {type: 'read'; channel: string}
  | {
      type: 'reaction'
      action: 'add' | 'remove'
      channel: string
      target: {did: string; rkey: string}
      emoji: string
      customEmoji?: ReactionEmojiRef
      actor: string
      bridged?: BridgedReactor
    }
  | {type: 'history'; channel: string; oldest: string; newest: string}
  | {type: 'messagesMoved'; space: string; rkeys: string[]}
  | {
      type: 'messageLabel'
      action: 'create' | 'negate'
      space: string
      subject: {did: string; rkey: string}
      val: string
      src: string
    }
  | {
      type: 'communityProgress'
      step: string
      completed: number
      total: number
      community?: string
      message?: string
    }

type Listener = (event: ColibriFeedEvent) => void

/** Fan-out from the single live socket to mounted channel feeds and screens. */
export class ColibriEventBus {
  private listeners = new Set<Listener>()

  subscribe(listener: Listener) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  emit(event: ColibriFeedEvent) {
    for (const listener of this.listeners) listener(event)
  }
}

export const colibriEventBus = new ColibriEventBus()

/**
 * Connects one runtime's live socket to TanStack Query caches, the local UI
 * store, and the channel feed event bus. Returns a cleanup function.
 */
export function mountLiveSync(
  runtime: ColibriRuntime,
  queryClient: QueryClient,
): () => void {
  const seen = new Map<string, number>()
  const layoutTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const unseen = new UnseenNotifications()

  const remember = (key: string) => {
    const now = Date.now()
    for (const [entry, at] of seen) {
      if (now - at > 5_000) seen.delete(entry)
    }
    if (seen.has(key)) return false
    seen.set(key, now)
    return true
  }

  const invalidateSpace = (space: string, delay = LAYOUT_DELAY_MS) => {
    if (layoutTimers.has(space)) return
    layoutTimers.set(
      space,
      setTimeout(() => {
        layoutTimers.delete(space)
        void queryClient.invalidateQueries({
          queryKey: colibriKeys.spaceLayout(space),
        })
      }, delay),
    )
  }

  const refreshUnreadCount = () =>
    void queryClient.invalidateQueries({queryKey: colibriKeys.unreadCount()})

  const changeUnreadCount = (change: (count: number) => number) => {
    // An answer already on its way would bring the old count back.
    void queryClient.cancelQueries({queryKey: colibriKeys.unreadCount()})
    queryClient.setQueryData<number>(colibriKeys.unreadCount(), count =>
      count === undefined ? undefined : Math.max(0, change(count)),
    )
  }

  const loadUnseen = () => {
    void runtime.notifications
      .list({limit: 100})
      .then(page => unseen.replace(page.notifications))
      .catch(() => {})
  }

  /** Saves how far the user has read, after which the server's count is right. */
  const syncReads = () => {
    // The position is recorded right after the event that leads here.
    queueMicrotask(() => {
      void runtime.readCursors
        .flush()
        .catch(() => {})
        .then(refreshUnreadCount)
    })
  }

  const onChannelRead = (channel: string) => {
    setChannelUnread(queryClient, channel, false)
    const cleared = unseen.read(channel)
    if (!cleared) return
    changeUnreadCount(count => count - cleared)
    const seenAt = new Date().toISOString() as NonNullable<
      NotificationPage['notifications'][number]['seenAt']
    >
    queryClient.setQueryData<InfiniteData<NotificationPage>>(
      colibriKeys.notifications(),
      data =>
        data && {
          ...data,
          pages: data.pages.map(page => ({
            ...page,
            notifications: page.notifications.map(notification =>
              notification.seenAt ||
              placeOfNotification(notification) !== channel
                ? notification
                : {...notification, seenAt},
            ),
          })),
        },
    )
    syncReads()
  }

  const stopLive = runtime.client.live.subscribe(event => {
    handleLiveEvent(event)
  })
  /*
   * Presence fetched before the connection opened says "offline", and the
   * server can take a moment after that to count the account as online.
   */
  let viewerTimer: ReturnType<typeof setTimeout> | undefined
  let hasConnected = false
  const refreshViewer = () =>
    void queryClient.invalidateQueries({queryKey: colibriKeys.viewer()})
  const stopStatus = runtime.client.live.on('status', status => {
    clearTimeout(viewerTimer)
    if (status !== 'open') return
    loadUnseen()
    if (hasConnected) {
      // Whatever changed while the connection was down went unheard.
      void queryClient.invalidateQueries({queryKey: ['colibriSpaceLayout']})
      refreshUnreadCount()
    }
    hasConnected = true
    refreshViewer()
    viewerTimer = setTimeout(refreshViewer, 3000)
  })
  const stopRead = colibriEventBus.subscribe(event => {
    if (event.type === 'read') onChannelRead(event.channel)
  })

  const stopMessage = runtime.client.on('message', message => {
    const key = `m:${message.channel.ref}:${message.rkey}:${message.view.updatedAt ?? ''}`
    if (!remember(key)) return
    // An open channel marks itself read again when it renders the message.
    if (message.view.author.did !== runtime.did) {
      setChannelUnread(queryClient, message.channel.ref, true)
    }
    colibriEventBus.emit({
      type: 'message',
      channel: message.channel.ref,
      message: message.view,
    })
  })
  const stopUpdate = runtime.client.on('messageUpdate', message => {
    const key = `u:${message.channel.ref}:${message.rkey}:${message.view.updatedAt ?? ''}`
    if (!remember(key)) return
    colibriEventBus.emit({
      type: 'messageUpdate',
      channel: message.channel.ref,
      message: message.view,
    })
  })
  const stopDelete = runtime.client.on('messageDelete', ({channel, rkey}) => {
    const key = `d:${channel.ref}:${rkey}`
    if (!remember(key)) return
    colibriEventBus.emit({type: 'messageDelete', channel: channel.ref, rkey})
  })
  const stopReactionAdd = runtime.client.on('reactionAdd', reaction => {
    const key = `ra:${reaction.channel.ref}:${reaction.message.authorDid}:${reaction.message.rkey}:${reaction.emoji}:${reaction.actor}`
    if (!remember(key)) return
    colibriEventBus.emit({
      type: 'reaction',
      action: 'add',
      channel: reaction.channel.ref,
      target: {did: reaction.message.authorDid, rkey: reaction.message.rkey},
      emoji: reaction.emoji,
      customEmoji: reaction.customEmoji,
      actor: reaction.actor,
      bridged: reaction.bridged,
    })
  })
  const stopReactionRemove = runtime.client.on('reactionRemove', reaction => {
    const key = `rr:${reaction.channel.ref}:${reaction.message.authorDid}:${reaction.message.rkey}:${reaction.emoji}:${reaction.actor}`
    if (!remember(key)) return
    colibriEventBus.emit({
      type: 'reaction',
      action: 'remove',
      channel: reaction.channel.ref,
      target: {did: reaction.message.authorDid, rkey: reaction.message.rkey},
      emoji: reaction.emoji,
      customEmoji: reaction.customEmoji,
      actor: reaction.actor,
      bridged: reaction.bridged,
    })
  })

  function handleLiveEvent(event: LiveEvent) {
    switch (event.$type) {
      case 'messageEvent':
      case 'reactionEvent':
        return
      case 'presenceEvent':
        colibriLocalStore.setPresence(event.did, event.presence)
        return
      case 'typingEvent':
        colibriLocalStore.setTyping(event.did, event.channel)
        return
      case 'voiceActivityEvent':
        colibriLocalStore.setVoiceActivity(event.did, event.speaking)
        return
      case 'voiceStateEvent':
        colibriLocalStore.setVoiceState(event.did, event.voice)
        return
      case 'historyEvent':
        colibriEventBus.emit({
          type: 'history',
          channel: event.channel,
          oldest: event.oldest,
          newest: event.newest,
        })
        return
      case 'messagesMovedEvent':
        colibriEventBus.emit({
          type: 'messagesMoved',
          space: event.space,
          rkeys: event.rkeys,
        })
        return
      case 'messageLabelEvent':
        colibriEventBus.emit({
          type: 'messageLabel',
          action: event.event,
          space: event.space,
          subject: event.subject,
          val: event.val,
          src: event.src,
        })
        return
      case 'communityProgressEvent':
        colibriEventBus.emit({
          type: 'communityProgress',
          step: event.step,
          completed: event.completed,
          total: event.total,
          community: event.community,
          message: event.message,
        })
        return
      case 'channelEvent':
      case 'categoryEvent':
      case 'roleEvent':
      case 'layoutInvalidatedEvent':
      case 'rolesInvalidatedEvent':
        invalidateSpace(event.community)
        return
      case 'channelRemovedEvent':
      case 'categoryRemovedEvent':
      case 'roleRemovedEvent':
      case 'communityInvalidatedEvent':
        invalidateSpace(event.community)
        void queryClient.invalidateQueries({
          queryKey: colibriKeys.communities(),
        })
        return
      case 'communityEvent':
        invalidateSpace(event.community.did)
        void queryClient.invalidateQueries({
          queryKey: colibriKeys.communities(),
        })
        return
      case 'communityRemovedEvent':
        invalidateSpace(event.community)
        void queryClient.invalidateQueries({
          queryKey: colibriKeys.communities(),
        })
        return
      case 'memberRolesEvent':
      case 'memberJoinEvent':
      case 'memberUpdateEvent':
      case 'memberLeaveEvent':
        invalidateSpace(event.community, MEMBERS_DELAY_MS)
        void queryClient.invalidateQueries({
          queryKey: ['colibriMembers', {space: event.community}],
        })
        return
      case 'accessEvent':
        if (event.kind === 'applications') {
          void queryClient.invalidateQueries({
            queryKey: ['colibriApplications', {space: event.community}],
          })
        } else if (event.kind === 'bans') {
          void queryClient.invalidateQueries({
            queryKey: colibriKeys.bans(event.community),
          })
        } else {
          void queryClient.invalidateQueries({
            queryKey: colibriKeys.invites(event.community),
          })
        }
        return
      case 'moderationEvent':
        void queryClient.invalidateQueries({
          queryKey: ['colibriModerationLog', {space: event.community}],
        })
        return
      case 'bridgeUpdateEvent':
        void queryClient.invalidateQueries({
          queryKey: colibriKeys.bridges(event.community),
        })
        return
      case 'threadEvent':
      case 'threadRemovedEvent':
        void queryClient.invalidateQueries({
          queryKey: ['colibriThreads'],
        })
        void queryClient.invalidateQueries({
          queryKey: ['colibriThread'],
        })
        return
      case 'notificationEvent': {
        const {notification} = event
        void queryClient.invalidateQueries({
          queryKey: colibriKeys.notifications(),
        })
        if (notification.seenAt || !remember(`n:${notification.id}`)) return
        if (
          placeOfNotification(notification) ===
          colibriLocalStore.getSnapshot().viewingChannel
        ) {
          // It is on screen, so it is read and never needs a badge.
          syncReads()
          return
        }
        if (
          notification.kind === 'mention' ||
          notification.kind === 'reply' ||
          notification.mentionRole
        ) {
          void queryClient.invalidateQueries({
            queryKey: ['colibriUnreadChannels'],
          })
          invalidateSpace(notification.community)
        }
        unseen.add(notification)
        changeUnreadCount(count => count + 1)
        return
      }
      case 'seenEvent':
        changeUnreadCount(() => event.unread)
        loadUnseen()
        void queryClient.invalidateQueries({
          queryKey: colibriKeys.notifications(),
        })
        return
      case 'readCursorEvent': {
        // Our own positions are echoed back; only another device's are news.
        const fromElsewhere = event.cursors.some(({channel, cursor}) => {
          const known = runtime.readCursors.recall(event.community, channel)
          return !known || known < cursor
        })
        runtime.readCursors.adopt(event.community, event.cursors)
        if (fromElsewhere) {
          invalidateSpace(event.community)
          void queryClient.invalidateQueries({
            queryKey: ['colibriUnreadChannels'],
          })
        }
        return
      }
      case 'preferencesEvent':
        queryClient.setQueryData(colibriKeys.preferences(), event.preferences)
        return
      case 'emojiEvent':
        void queryClient.invalidateQueries({
          queryKey: colibriKeys.emojiCatalog(event.catalog.community),
        })
        return
      case 'emojiLibraryEvent':
        queryClient.setQueryData(colibriKeys.emojiLibrary(), event.library)
        return
      case 'viewerEvent':
        queryClient.setQueryData(colibriKeys.viewer(), event.profile)
        queryClient.setQueryData(
          colibriKeys.profile(event.profile.did),
          event.profile,
        )
        return
      case 'rateLimitedEvent':
        return
      default:
        return
    }
  }

  return () => {
    stopLive()
    stopStatus()
    clearTimeout(viewerTimer)
    stopRead()
    stopMessage()
    stopUpdate()
    stopDelete()
    stopReactionAdd()
    stopReactionRemove()
    for (const timer of layoutTimers.values()) clearTimeout(timer)
    layoutTimers.clear()
  }
}
