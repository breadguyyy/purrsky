import {openColibriNotification} from '../navigation'
import {type ActivatePush} from './pushTypes'

export const COLIBRI_VAPID_PUBLIC_KEY =
  'BHXUSsbpLzISEDgFxuZ0MaYQmQBE3FWv6roO7KnJ96zr6DBywQnOaubdraTb23l-ifiQ2_CB-3EIhF-GjmQ3KaU'

function urlBase64ToUint8(value: string) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const output = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index++) {
    output[index] = raw.charCodeAt(index)
  }
  return output
}

function keyToBase64(key: ArrayBuffer | null) {
  if (!key) return ''
  const bytes = new Uint8Array(key)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export const activatePush: ActivatePush = async (runtime, report) => {
  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    report({status: 'unsupported'})
    return () => {}
  }
  report({status: 'registering'})
  try {
    if (Notification.permission === 'default') {
      await Notification.requestPermission()
    }
    if (Notification.permission !== 'granted') {
      report({status: 'denied'})
      return () => {}
    }
    const registration = await navigator.serviceWorker.register(
      '/colibri-push/sw.js',
      {scope: '/colibri-push/'},
    )
    await navigator.serviceWorker.ready
    let subscription = await registration.pushManager.getSubscription()
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8(COLIBRI_VAPID_PUBLIC_KEY),
      })
    }
    const p256dh = keyToBase64(subscription.getKey('p256dh'))
    const auth = keyToBase64(subscription.getKey('auth'))
    await runtime.notifications.registerPush({
      provider: 'webpush',
      platform: 'web',
      endpoint: subscription.endpoint,
      p256dh,
      auth,
    })
    report({status: 'registered'})

    const onMessage = (event: MessageEvent) => {
      const data = event.data as
        | {type?: string; channelUri?: string; threadUri?: string; messageUri?: string}
        | undefined
      if (data?.type === 'colibri-notification-activated' && data.channelUri) {
        openColibriNotification({
          colibri: true,
          channelUri: data.channelUri,
          threadUri: data.threadUri,
          messageUri: data.messageUri,
        })
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)

    return async () => {
      navigator.serviceWorker.removeEventListener('message', onMessage)
      try {
        await runtime.notifications.unregisterPush({
          provider: 'webpush',
          endpoint: subscription.endpoint,
        })
      } catch {
        // The runtime may already be closed during logout.
      }
      try {
        await subscription.unsubscribe()
      } catch {
        // Ignore a browser that has already dropped the subscription.
      }
    }
  } catch (error) {
    report({
      status: 'error',
      error: error instanceof Error ? error.message : String(error),
    })
    return () => {}
  }
}
