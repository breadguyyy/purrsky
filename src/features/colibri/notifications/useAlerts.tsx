import {useEffect, useRef} from 'react'
import {AppState, Platform} from 'react-native'
import * as Notifications from 'expo-notifications'
import {type NotificationView} from '@colibri-social/sdk'
import {type Preferences} from '@colibri-social/sdk/preferences'

import {openColibriNotification} from '../navigation'
import {useColibriRuntime} from '../runtime/provider'
import {useColibriDeviceSettings} from '../state/deviceSettings'
import {colibriLocalStore} from '../state/localStore'
import {
  useColibriPreferencesQuery,
  useColibriViewerQuery,
} from '../state/queries'
import {isAppInFront} from '../state/useIsViewing'
import {pushStatusStore} from './pushStatus'

const MAX_TRACKED = 200
const TRACKED_TTL_MS = 60_000
const FRESH_WINDOW_MS = 5_000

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
  const name =
    notification.author.displayName || notification.author.handle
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
  const {runtime} = useColibriRuntime()
  const preferences = useColibriPreferencesQuery()
  const viewer = useColibriViewerQuery()
  const settings = useColibriDeviceSettings()
  const seen = useRef(new Map<string, number>())
  const active = useRef(AppState.currentState === 'active')

  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      active.current = next === 'active'
    })
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    if (!runtime) return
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
      if (!active.current) return
      // The push service worker speaks up whenever the app isn't in front.
      const pushIsOn = pushStatusStore.getSnapshot().status === 'registered'
      if (Platform.OS === 'web' && pushIsOn && !isAppInFront()) return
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
      const {title, body} = describeNotification(notification)
      const data = {
        colibri: true as const,
        channelUri: notification.channel,
        threadUri: notification.thread,
        messageUri: notification.message?.uri,
        type: 'message',
      }
      if (Platform.OS === 'web') {
        if (
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          const shown = new Notification(title, {
            body: settings.showMessagePreviews ? body : 'New message',
            data,
            // Every open tab gets here, and the same tag only alerts once.
            tag: key,
          })
          shown.onclick = () => {
            window.focus()
            openColibriNotification(data)
            shown.close()
          }
        }
      } else {
        void Notifications.scheduleNotificationAsync({
          content: {
            title,
            body: settings.showMessagePreviews ? body : 'New message',
            data,
          },
          trigger: null,
        })
      }
    })
    return stop
  }, [runtime, preferences.data, viewer.data, settings.showMessagePreviews])
}

export function ColibriAlertsHost() {
  useColibriInAppAlerts()
  return null
}
