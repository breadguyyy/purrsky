import {useEffect, useRef} from 'react'
import {AppState, Platform} from 'react-native'
import * as Notifications from 'expo-notifications'
import {spaceAuthority, spaceSkey} from '@colibri-social/lib'
import {type NotificationView} from '@colibri-social/sdk'
import {type Preferences} from '@colibri-social/sdk/preferences'
import {useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {openColibriNotification} from '../navigation'
import {useColibriRuntime} from '../runtime/provider'
import {useColibriDeviceSettings} from '../state/deviceSettings'
import {colibriLocalStore} from '../state/localStore'
import {
  colibriSpaceLayoutQueryOptions,
  useColibriPreferencesQuery,
  useColibriViewerQuery,
} from '../state/queries'
import {isAppInFront} from '../state/useIsViewing'
import {showDesktopNotification} from './desktop'
import {pushStatusStore} from './pushStatus'

const MAX_TRACKED = 200
const TRACKED_TTL_MS = 60_000
/** Wide enough for a computer clock that is a little off. */
const FRESH_WINDOW_MS = 30_000

export function shouldAlertColibriNotification(
  notification: NotificationView,
  {
    preferences,
    ownDid,
    onlineState,
    viewingChannel,
    now = Date.now(),
  }: {
    preferences: Preferences | undefined
    ownDid: string | undefined
    onlineState: string | undefined
    viewingChannel: string | undefined
    now?: number
  },
): boolean {
  if (!preferences) return false
  if (notification.seenAt) return false
  if (notification.author.did === ownDid) return false
  if (onlineState === 'dnd') return false
  const indexed = Date.parse(notification.indexedAt)
  if (!Number.isFinite(indexed) || now - indexed > FRESH_WINDOW_MS) {
    return false
  }
  if (
    preferences.blocks.some(block => block.subject === notification.author.did)
  ) {
    return false
  }
  // `channel` is the parent when it happened in a thread.
  const place = notification.thread ?? notification.channel
  if (viewingChannel === place) return false
  if (
    notification.kind === 'message' &&
    place.includes('/social.colibri.beta.channel.voice/')
  ) {
    // The chat of a voice channel can't be opened here.
    return false
  }
  if (
    preferences.mutes.some(
      mute =>
        (mute.subject.kind === 'channel' &&
          mute.subject.channel === notification.channel) ||
        (mute.subject.kind === 'thread' &&
          notification.thread &&
          mute.subject.thread === notification.thread) ||
        (mute.subject.kind === 'actor' &&
          mute.subject.did === notification.author.did),
    )
  ) {
    return false
  }
  const level =
    preferences.spaceLevels[notification.community] ??
    preferences.notificationLevel
  if (level === 'nothing') return false
  if (
    level === 'mentionsAndReplies' &&
    notification.kind !== 'mention' &&
    notification.kind !== 'reply' &&
    !notification.mentionRole
  ) {
    return false
  }
  return true
}

function describeNotification(notification: NotificationView) {
  const name = notification.author.displayName || notification.author.handle
  const preview = notification.message?.text?.trim()
  const body =
    preview ||
    (notification.mentionRole
      ? `${name} mentioned @${notification.mentionRole}`
      : notification.kind === 'mention'
        ? `${name} mentioned you`
        : notification.kind === 'reply'
          ? `${name} replied to you`
          : `${name} sent a message`)
  return {title: name, body}
}

export function useColibriInAppAlerts() {
  const {t: l} = useLingui()
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  const preferences = useColibriPreferencesQuery()
  const viewer = useColibriViewerQuery()
  const {showMessagePreviews, desktopNotifications} = useColibriDeviceSettings()
  const hiddenText = l`New message`
  const seen = useRef(new Map<string, number>())

  useEffect(() => {
    if (!runtime) return
    let active = true
    const remember = (key: string) => {
      const now = Date.now()
      for (const [entry, at] of seen.current) {
        if (now - at > TRACKED_TTL_MS) seen.current.delete(entry)
      }
      if (seen.current.has(key)) return false
      seen.current.set(key, now)
      while (seen.current.size > MAX_TRACKED) {
        const first = seen.current.keys().next().value
        if (first === undefined) break
        seen.current.delete(first)
      }
      return true
    }
    const stop = runtime.client.live.subscribe(event => {
      if (event.$type !== 'notificationEvent') return
      if (Platform.OS === 'web') {
        if (!desktopNotifications) return
        // The push service worker speaks up whenever the app isn't in front.
        const pushIsOn = pushStatusStore.getSnapshot().status === 'registered'
        if (pushIsOn && !isAppInFront()) return
      } else if (AppState.currentState !== 'active') {
        return
      }
      const notification = event.notification
      const key = notification.message?.uri ?? notification.id
      if (!remember(key)) return
      if (
        !shouldAlertColibriNotification(notification, {
          preferences: preferences.data,
          ownDid: runtime.did,
          onlineState: viewer.data?.presence?.onlineState,
          viewingChannel: colibriLocalStore.getSnapshot().viewingChannel,
        })
      ) {
        return
      }
      const show = async () => {
        const {title, body} = describeNotification(notification)
        const space =
          spaceAuthority(notification.channel) ?? notification.community
        const channel = spaceSkey(notification.channel)
        let place: string | undefined
        if (space && channel) {
          try {
            const layout = await queryClient.ensureQueryData(
              colibriSpaceLayoutQueryOptions(runtime, space),
            )
            const spaceName = layout.community.name
            const channelName = layout.channels.find(
              entry => entry.space === notification.channel,
            )?.name
            if (spaceName && channelName) {
              place = `${spaceName} · #${channelName}`
            } else if (spaceName) {
              place = spaceName
            } else if (channelName) {
              place = `#${channelName}`
            }
          } catch {
            // Names are a nicety; still show the message.
          }
        }
        if (!active) return
        const preview = showMessagePreviews ? body : hiddenText
        const text = place ? `${place}\n${preview}` : preview
        const data = {
          colibri: true as const,
          channelUri: notification.channel,
          threadUri: notification.thread,
          messageUri: notification.message?.uri,
          type: 'message',
        }
        if (Platform.OS === 'web') {
          showDesktopNotification({
            title,
            body: text,
            icon: notification.author.avatar,
            // Every open tab gets here, and the same tag only alerts once.
            tag: key,
            onOpen: () => openColibriNotification(data),
          })
        } else {
          void Notifications.scheduleNotificationAsync({
            content: {
              title,
              body: text,
              data,
            },
            trigger: null,
          })
        }
      }
      void show()
    })
    return () => {
      active = false
      stop()
    }
  }, [
    runtime,
    queryClient,
    preferences.data,
    viewer.data,
    showMessagePreviews,
    hiddenText,
    desktopNotifications,
  ])
}

export function ColibriAlertsHost() {
  useColibriInAppAlerts()
  return null
}
