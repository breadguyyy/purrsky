import {openColibriNotification} from '../navigation'
import {type ActivatePush} from './pushTypes'

export const COLIBRI_VAPID_PUBLIC_KEY =
  'BHXUSsbpLzISEDgFxuZ0MaYQmQBE3FWv6roO7KnJ96zr6DBywQnOaubdraTb23l-ifiQ2_CB-3EIhF-GjmQ3KaU'

/** Where the service worker looks for settings. It can't read local storage. */
const SETTINGS_CACHE = 'colibri-push'
const HIDDEN_TEXT_KEY = '/colibri-push/hidden-text'

export function isPushAvailable() {
  return 'serviceWorker' in navigator && 'PushManager' in window
}

/** Sets what push notifications say instead of the message, if anything. */
export async function setPushPreviews(hiddenText: string | undefined) {
  try {
    if (hiddenText) {
      const cache = await caches.open(SETTINGS_CACHE)
      await cache.put(HIDDEN_TEXT_KEY, new Response(hiddenText))
    } else {
      await caches.delete(SETTINGS_CACHE)
    }
  } catch {
    // Private windows may have no storage, but no push notifications either.
  }
}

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

/**
 * `navigator.serviceWorker.ready` waits for the worker in charge of this page,
 * which the push one never is, so it can wait forever.
 */
function whenActive(registration: ServiceWorkerRegistration) {
  const worker = registration.installing ?? registration.waiting
  if (registration.active || !worker) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') resolve()
      else if (worker.state === 'redundant') {
        reject(new Error('The notification service worker did not start'))
      }
    })
  })
}

export const activatePush: ActivatePush = async (runtime, report) => {
  if (!isPushAvailable()) {
    report({status: 'unsupported'})
    return () => {}
  }
  // Browsers only ask in response to a click, which this isn't.
  if (Notification.permission !== 'granted') {
    report({
      status: Notification.permission === 'denied' ? 'denied' : 'disabled',
    })
    return () => {}
  }
  report({status: 'registering'})
  try {
    const registration = await navigator.serviceWorker.register(
      '/colibri-push/sw.js',
      {scope: '/colibri-push/'},
    )
    await whenActive(registration)
    const subscribe = async () => {
      const next =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8(COLIBRI_VAPID_PUBLIC_KEY),
        }))
      await runtime.notifications.registerPush({
        provider: 'webpush',
        platform: 'web',
        endpoint: next.endpoint,
        p256dh: keyToBase64(next.getKey('p256dh')),
        auth: keyToBase64(next.getKey('auth')),
      })
      return next
    }
    let subscription = await subscribe()
    report({status: 'registered'})

    const onMessage = (event: MessageEvent) => {
      const data = event.data as
        | {
            type?: string
            channelUri?: string
            threadUri?: string
            messageUri?: string
          }
        | undefined
      if (data?.type === 'colibri-push-subscription-changed') {
        void subscribe().then(
          next => {
            subscription = next
          },
          error => {
            report({status: 'error', error: String(error)})
          },
        )
      }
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
