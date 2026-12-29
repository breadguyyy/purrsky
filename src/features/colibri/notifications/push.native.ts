import {Platform} from 'react-native'
import * as Notifications from 'expo-notifications'

import {type RegisterPushInput} from '../runtime/createColibriRuntime'
import {type ActivatePush, type PushStatusReporter} from './pushTypes'

async function registerToken(
  runtime: Parameters<ActivatePush>[0],
  report: PushStatusReporter,
  token: string,
) {
  const input: RegisterPushInput =
    Platform.OS === 'ios'
      ? {
          provider: 'apns',
          platform: 'ios',
          token,
          environment: __DEV__ ? 'sandbox' : 'production',
        }
      : {provider: 'fcm', platform: 'android', token}
  await runtime.notifications.registerPush(input)
  report({status: 'registered'})
  return input
}

export function isPushAvailable() {
  return true
}

/** Only the web's service worker writes its own notifications. */
export function setPushPreviews(_hiddenText: string | undefined) {
  return Promise.resolve()
}

export const activatePush: ActivatePush = async (runtime, report) => {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    report({status: 'unsupported'})
    return () => {}
  }
  report({status: 'registering'})
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('colibri', {
        name: 'Colibri',
        importance: Notifications.AndroidImportance.HIGH,
      })
    }
    const deviceToken = await Notifications.getDevicePushTokenAsync()
    let current = await registerToken(runtime, report, String(deviceToken.data))

    const subscription = Notifications.addPushTokenListener(next => {
      void (async () => {
        const token = String(next.data)
        if (token === current.token) return
        try {
          await runtime.notifications.unregisterPush({
            provider: current.provider,
            token: current.token,
          })
        } catch {
          // Registering the replacement is still worth trying.
        }
        current = await registerToken(runtime, report, token)
      })()
    })

    return async () => {
      subscription.remove()
      try {
        await runtime.notifications.unregisterPush({
          provider: current.provider,
          token: current.token,
        })
      } catch {
        // The runtime may already be closed during logout.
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
