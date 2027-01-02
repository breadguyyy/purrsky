import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'

import * as persisted from '#/state/persisted'

type StateContext = boolean
type SetContext = (value: boolean) => void

const stateContext = createContext<StateContext>(
  persisted.defaults.showColibriUnreadDot ?? true,
)
stateContext.displayName = 'ShowColibriUnreadDotStateContext'
const setContext = createContext<SetContext>(() => {})
setContext.displayName = 'ShowColibriUnreadDotSetContext'

export function Provider({children}: PropsWithChildren<{}>) {
  const [state, setState] = useState(
    persisted.get('showColibriUnreadDot') ?? true,
  )

  const setStateWrapped = useCallback((value: boolean) => {
    setState(value)
    void persisted.write('showColibriUnreadDot', value)
  }, [])

  useEffect(() => {
    return persisted.onUpdate('showColibriUnreadDot', next => {
      setState(next ?? true)
    })
  }, [])

  return (
    <stateContext.Provider value={state}>
      <setContext.Provider value={setStateWrapped}>
        {children}
      </setContext.Provider>
    </stateContext.Provider>
  )
}

/**
 * Whether to show an unread dot on the Chat tab when an unmuted Colibri Space
 * has unread messages. Mentions and DMs remain in the numeric counter.
 */
export function useShowColibriUnreadDot() {
  return useContext(stateContext)
}

export function useSetShowColibriUnreadDot() {
  return useContext(setContext)
}
