import {useSyncExternalStore} from 'react'
import {AppState} from 'react-native'
import {useIsFocused} from '@react-navigation/native'

import {IS_WEB} from '#/env'

function subscribe(onChange: () => void) {
  if (!IS_WEB) {
    const subscription = AppState.addEventListener('change', onChange)
    return () => subscription.remove()
  }
  document.addEventListener('visibilitychange', onChange)
  window.addEventListener('focus', onChange)
  window.addEventListener('blur', onChange)
  return () => {
    document.removeEventListener('visibilitychange', onChange)
    window.removeEventListener('focus', onChange)
    window.removeEventListener('blur', onChange)
  }
}

/** Whether the user can be looking at the app right now. */
export function isAppInFront() {
  return IS_WEB
    ? document.visibilityState === 'visible' && document.hasFocus()
    : AppState.currentState === 'active'
}

/**
 * Whether this screen is what the user is looking at. Screens stay mounted
 * under the ones opened after them, so being mounted says nothing.
 */
export function useIsViewing() {
  const inFront = useSyncExternalStore(subscribe, isAppInFront)
  return useIsFocused() && inFront
}
