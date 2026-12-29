import {useSyncExternalStore} from 'react'

export type ColibriPushStatus =
  | 'idle'
  | 'disabled'
  | 'unsupported'
  | 'denied'
  | 'registering'
  | 'registered'
  | 'error'

type PushStatusState = {
  status: ColibriPushStatus
  error?: string
}

let state: PushStatusState = {status: 'idle'}
const listeners = new Set<() => void>()

export const pushStatusStore = {
  getSnapshot: () => state,
  subscribe: (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  update: (next: PushStatusState) => {
    state = next
    for (const listener of listeners) listener()
  },
}

export function useColibriPushStatus() {
  return useSyncExternalStore(
    pushStatusStore.subscribe,
    pushStatusStore.getSnapshot,
  )
}
