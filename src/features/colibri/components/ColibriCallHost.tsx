import {useContext, useEffect, useSyncExternalStore} from 'react'
import {NavigationContainerRefContext} from '@react-navigation/native'

import {useBreakpoints} from '#/alf'
import {IS_WEB} from '#/env'
import {useColibriRuntime} from '../runtime/provider'
import {endColibriCall, useColibriVoice} from '../state/voice'
import {MediaView} from '../voice/MediaView'
import {ColibriCallPill} from './ColibriCallPill'

/** Colibri pages without a channel bar, so without a profile panel. */
const PAGES_WITHOUT_PANEL = new Set([
  'ColibriCreateSpace',
  'ColibriInvite',
  'ColibriLegacySpace',
  'ColibriPack',
  'ColibriInbox',
])

/**
 * Keeps a call audible and in reach on every page of the app. The microphone
 * stays on while browsing elsewhere, so there is always a way to hang up.
 */
export function ColibriCallHost() {
  const {runtime} = useColibriRuntime()
  const {audio} = useColibriVoice().state
  const {gtMobile} = useBreakpoints()
  const navigation = useContext(NavigationContainerRefContext)
  const route = useSyncExternalStore(
    onChange => navigation?.addListener('state', onChange) ?? (() => {}),
    () => navigation?.getCurrentRoute()?.name ?? '',
  )

  useEffect(() => {
    if (!runtime) return
    return () => endColibriCall(runtime)
  }, [runtime])

  const panelShowsCall =
    IS_WEB && gtMobile
      ? (route.startsWith('Colibri') && !PAGES_WITHOUT_PANEL.has(route)) ||
        route === 'Messages' ||
        route === 'MessagesConversation'
      : route === 'ColibriHome'

  return (
    <>
      {Object.entries(audio).map(([producer, stream]) => (
        <MediaView key={producer} stream={stream} audioOnly />
      ))}
      {panelShowsCall ? null : <ColibriCallPill />}
    </>
  )
}
