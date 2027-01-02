import {useSyncExternalStore} from 'react'
import {MMKV} from 'react-native-mmkv'

import {normalizeForumHost} from '../url'

export type SavedForumCommunity = {
  providerId: string
  host: string
  did: string
  handle?: string
  name: string
  avatar?: string
}

export type CustomForumHost = {
  id: string
  label: string
  host: string
  protocol: 'at.redth.forum'
}

export type ForumsStoreState = {
  savedCommunities: SavedForumCommunity[]
  customHosts: CustomForumHost[]
  showNsfw: boolean
}

const STORAGE_KEY = 'state'
const storage = new MMKV({id: 'forums-v1'})

const DEFAULT_STATE: ForumsStoreState = {
  savedCommunities: [],
  customHosts: [],
  showNsfw: false,
}

function readPersistedState(): ForumsStoreState {
  try {
    const raw = storage.getString(STORAGE_KEY)
    if (!raw) return DEFAULT_STATE
    const parsed = JSON.parse(raw) as Partial<ForumsStoreState>
    return {
      savedCommunities: Array.isArray(parsed.savedCommunities)
        ? parsed.savedCommunities.filter(
            item =>
              item &&
              typeof item.providerId === 'string' &&
              typeof item.host === 'string' &&
              typeof item.did === 'string' &&
              typeof item.name === 'string',
          )
        : [],
      customHosts: Array.isArray(parsed.customHosts)
        ? parsed.customHosts.filter(
            item =>
              item &&
              typeof item.id === 'string' &&
              typeof item.label === 'string' &&
              typeof item.host === 'string' &&
              item.protocol === 'at.redth.forum',
          )
        : [],
      showNsfw: parsed.showNsfw === true,
    }
  } catch {
    return DEFAULT_STATE
  }
}

let currentState: ForumsStoreState = readPersistedState()
const listeners = new Set<() => void>()

function updateState(patch: Partial<ForumsStoreState>) {
  currentState = {...currentState, ...patch}
  try {
    storage.set(STORAGE_KEY, JSON.stringify(currentState))
  } catch {
    // Ignore storage quota/serialization errors; keep in-memory state updated.
  }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return currentState
}

export function useForumsStore<T>(selector: (state: ForumsStoreState) => T): T {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return selector(state)
}

export function communityKey(
  providerId: string,
  host: string,
  didOrHandle: string,
): string {
  return `${providerId}|${host}|${didOrHandle}`
}

export function isCommunitySaved(
  saved: readonly SavedForumCommunity[],
  providerId: string,
  host: string,
  did: string,
): boolean {
  return saved.some(
    entry =>
      entry.providerId === providerId &&
      entry.host === host &&
      entry.did === did,
  )
}

export function toggleSavedCommunity(community: SavedForumCommunity): boolean {
  const exists = isCommunitySaved(
    currentState.savedCommunities,
    community.providerId,
    community.host,
    community.did,
  )
  if (exists) {
    updateState({
      savedCommunities: currentState.savedCommunities.filter(
        entry =>
          !(
            entry.providerId === community.providerId &&
            entry.host === community.host &&
            entry.did === community.did
          ),
      ),
    })
    return false
  }
  updateState({
    savedCommunities: [community, ...currentState.savedCommunities],
  })
  return true
}

export function addCustomForumHost(rawHost: string, label?: string): CustomForumHost | undefined {
  const host = normalizeForumHost(rawHost)
  if (!host) return undefined
  const existing = currentState.customHosts.find(entry => entry.host === host)
  if (existing) return existing
  const hostname = new URL(host).hostname
  const created: CustomForumHost = {
    id: `custom:${hostname}`,
    label: label?.trim() || hostname,
    host,
    protocol: 'at.redth.forum',
  }
  updateState({customHosts: [...currentState.customHosts, created]})
  return created
}

export function removeCustomForumHost(id: string): void {
  updateState({
    customHosts: currentState.customHosts.filter(entry => entry.id !== id),
  })
}

export function setShowNsfw(showNsfw: boolean): void {
  updateState({showNsfw})
}
