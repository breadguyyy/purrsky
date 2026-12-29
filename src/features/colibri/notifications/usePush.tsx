import {useEffect} from 'react'

import {useColibriRuntime} from '../runtime/provider'
import {useColibriDeviceSettings} from '../state/deviceSettings'
import {useColibriServerQuery} from '../state/queries'
import {activatePush} from './push'
import {pushStatusStore} from './pushStatus'

export function useColibriPushRegistration() {
  const {runtime} = useColibriRuntime()
  const settings = useColibriDeviceSettings()
  const server = useColibriServerQuery()

  useEffect(() => {
    if (!runtime) {
      pushStatusStore.update({status: 'idle'})
      return
    }
    if (!settings.pushEnabled) {
      pushStatusStore.update({status: 'disabled'})
      return
    }
    if (server.data && !server.data.features?.includes('push')) {
      pushStatusStore.update({status: 'unsupported'})
      return
    }
    let cancelled = false
    let cleanup: (() => Promise<void> | void) | undefined
    void activatePush(runtime, state => {
      if (!cancelled) pushStatusStore.update(state)
    })
      .then(stop => {
        if (cancelled) void stop()
        else cleanup = stop
      })
      .catch(error => {
        if (!cancelled) {
          pushStatusStore.update({
            status: 'error',
            error: error instanceof Error ? error.message : String(error),
          })
        }
      })
    return () => {
      cancelled = true
      void cleanup?.()
    }
  }, [runtime, settings.pushEnabled, server.data])
}

export function ColibriPushHost() {
  useColibriPushRegistration()
  return null
}
