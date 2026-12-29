import {useEffect} from 'react'
import {activityFrame, asSpaceRef, viewChannelFrame} from '@colibri-social/lib'

import {IS_WEB} from '#/env'
import {useColibriRuntime} from '../runtime/provider'
import {colibriLocalStore} from './localStore'

/**
 * Tells the server and the rest of the app which channel is being looked at,
 * and keeps the account active meanwhile. Pass `undefined` while it isn't.
 */
export function useColibriViewingChannel(channel: string | undefined) {
  const {runtime} = useColibriRuntime()

  useEffect(() => {
    if (!runtime || !channel) return
    const {live} = runtime.client
    colibriLocalStore.setViewingChannel(channel)
    live.send(viewChannelFrame(asSpaceRef(channel)))
    live.send(activityFrame())
    const activity = setInterval(() => live.send(activityFrame()), 60_000)
    const flush = () => void runtime.readCursors.flush()
    if (IS_WEB) window.addEventListener('beforeunload', flush)
    return () => {
      clearInterval(activity)
      if (IS_WEB) window.removeEventListener('beforeunload', flush)
      flush()
      // The next screen can already have announced itself.
      if (colibriLocalStore.getSnapshot().viewingChannel === channel) {
        colibriLocalStore.setViewingChannel(undefined)
        live.send(viewChannelFrame(undefined))
      }
    }
  }, [runtime, channel])
}
