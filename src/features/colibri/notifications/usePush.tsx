import {useEffect} from 'react'
import {useLingui} from '@lingui/react/macro'

import {useColibriRuntime} from '../runtime/provider'
import {useColibriDeviceSettings} from '../state/deviceSettings'
import {useColibriServerQuery} from '../state/queries'
import {useDesktopPermission} from './desktop'
import {activatePush, setPushPreviews} from './push'
import {pushStatusStore} from './pushStatus'

/**
 * A device has one push subscription, so turning it off has to finish before it
 * is turned on again. Otherwise the old run ends what the new one just set up.
 */
let queue: Promise<unknown> = Promise.resolve()

export function useColibriPushRegistration() {
  const {t: l} = useLingui()
  const {runtime} = useColibriRuntime()
  const {pushEnabled, showMessagePreviews} = useColibriDeviceSettings()
  const server = useColibriServerQuery()
  const permission = useDesktopPermission()
  // Worth trying when the server doesn't say. Undefined until it had a chance.
  const isSupported = server.data
    ? !!server.data.features?.includes('push')
    : server.isError || undefined

  useEffect(() => {
    if (!runtime) {
      pushStatusStore.update({status: 'idle'})
      return
    }
    if (!pushEnabled) {
      pushStatusStore.update({status: 'disabled'})
      return
    }
    if (isSupported === undefined) {
      pushStatusStore.update({status: 'registering'})
      return
    }
    if (!isSupported) {
      pushStatusStore.update({status: 'unsupported'})
      return
    }
    let cancelled = false
    let stop: (() => Promise<void> | void) | undefined
    queue = queue.then(async () => {
      if (cancelled) return
      stop = await activatePush(runtime, state => {
        if (!cancelled) pushStatusStore.update(state)
      })
    })
    return () => {
      cancelled = true
      queue = queue.then(() => stop?.())
    }
  }, [runtime, pushEnabled, isSupported, permission])

  const hiddenText = showMessagePreviews ? undefined : l`New message`
  useEffect(() => {
    void setPushPreviews(hiddenText)
  }, [hiddenText])
}

export function ColibriPushHost() {
  useColibriPushRegistration()
  return null
}
