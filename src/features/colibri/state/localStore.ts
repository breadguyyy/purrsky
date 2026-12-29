import {useSyncExternalStore} from 'react'
import {MMKV} from 'react-native-mmkv'
import {type Presence, type VoiceState} from '@colibri-social/sdk'
import {type OutboxEntry} from '@colibri-social/sdk/outbox'

const drafts = new MMKV({id: 'colibri-drafts'})
const TYPING_TTL_MS = 6_000
/** Busy Spaces send several presence changes a second. */
const PRESENCE_BATCH_MS = 500

export type ColibriVoiceCall = {community: string; channel: string}

export type ColibriLocalState = {
  presence: Record<string, Presence>
  typing: Record<string, number>
  viewingChannel: string | undefined
  selectedSpace: string | undefined
  lastChannelBySpace: Record<string, string>
  voiceCall: ColibriVoiceCall | undefined
  voiceStates: Record<string, VoiceState | undefined>
  voiceActivity: Record<string, boolean>
  drafts: Record<string, string>
  outbox: readonly OutboxEntry[]
}

const initialState: ColibriLocalState = {
  presence: {},
  typing: {},
  viewingChannel: undefined,
  selectedSpace: undefined,
  lastChannelBySpace: {},
  voiceCall: undefined,
  voiceStates: {},
  voiceActivity: {},
  drafts: {},
  outbox: [],
}

class ColibriLocalStore {
  private state = initialState
  private listeners = new Set<() => void>()
  private typingTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private pendingPresence: Record<string, Presence> | undefined

  getSnapshot = () => this.state

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private set(patch: Partial<ColibriLocalState>) {
    this.state = {...this.state, ...patch}
    for (const listener of this.listeners) listener()
  }

  setPresence(did: string, presence: Presence) {
    if (this.pendingPresence) {
      this.pendingPresence[did] = presence
      return
    }
    this.pendingPresence = {[did]: presence}
    setTimeout(() => {
      const pending = this.pendingPresence
      this.pendingPresence = undefined
      this.set({presence: {...this.state.presence, ...pending}})
    }, PRESENCE_BATCH_MS)
  }

  setTyping(did: string, channel: string) {
    const key = `${channel}:${did}`
    clearTimeout(this.typingTimers.get(key))
    const timer = setTimeout(() => {
      const typing = {...this.state.typing}
      delete typing[key]
      this.typingTimers.delete(key)
      this.set({typing})
    }, TYPING_TTL_MS)
    this.typingTimers.set(key, timer)
    this.set({typing: {...this.state.typing, [key]: Date.now()}})
  }

  setViewingChannel(viewingChannel: string | undefined) {
    this.set({viewingChannel})
  }

  setSelectedSpace(selectedSpace: string | undefined) {
    this.set({selectedSpace})
  }

  rememberChannel(space: string, channel: string) {
    this.set({
      selectedSpace: space,
      lastChannelBySpace: {...this.state.lastChannelBySpace, [space]: channel},
    })
  }

  setVoiceCall(voiceCall: ColibriVoiceCall | undefined) {
    this.set({voiceCall})
  }

  setVoiceState(did: string, voice: VoiceState | undefined) {
    this.set({voiceStates: {...this.state.voiceStates, [did]: voice}})
  }

  setVoiceActivity(did: string, speaking: boolean) {
    this.set({voiceActivity: {...this.state.voiceActivity, [did]: speaking}})
  }

  getDraft(accountDid: string, channel: string): string {
    const key = `${accountDid}:${channel}`
    const cached = this.state.drafts[key]
    if (cached !== undefined) return cached
    return drafts.getString(key) ?? ''
  }

  setDraft(accountDid: string, channel: string, value: string) {
    const key = `${accountDid}:${channel}`
    if (value) drafts.set(key, value)
    else drafts.delete(key)
    this.set({drafts: {...this.state.drafts, [key]: value}})
  }

  setOutbox(outbox: readonly OutboxEntry[]) {
    this.set({outbox})
  }
}

export const colibriLocalStore = new ColibriLocalStore()

/**
 * Reads part of the store, and re-renders only when that part changes. The
 * selector has to return something that is already in the state: a new object
 * would count as a change every time.
 */
export function useColibriLocal<T>(
  selector: (state: ColibriLocalState) => T,
): T {
  const getSelected = () => selector(colibriLocalStore.getSnapshot())
  return useSyncExternalStore(
    colibriLocalStore.subscribe,
    getSelected,
    getSelected,
  )
}
