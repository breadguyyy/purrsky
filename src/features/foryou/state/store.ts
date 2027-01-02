import {useSyncExternalStore} from 'react'
import {MMKV} from 'react-native-mmkv'

import {REPLY_SORT_PRESETS} from '../pure'
import {
  type MutedForYouAuthor,
  type ReplyLabelRule,
  type ReplySortPresetId,
  type ReplySortWeights,
} from '../types'

type StoredReplyLabelRules = {
  rules: ReplyLabelRule[]
  syncedToPds: boolean
}

export type ForYouStoreState = {
  enabled: boolean
  personalizedReplySortEnabled: boolean
  showAlignmentDot: boolean
  replySortPreset: ReplySortPresetId
  replySortWeights: ReplySortWeights
  aiTranslateEnabled: boolean
  aiAltTextEnabled: boolean
  mutedAuthors: MutedForYouAuthor[]
  replyLabelRulesByDid: Record<string, StoredReplyLabelRules>
}

const STORAGE_KEY = 'state'
const storage = new MMKV({id: 'foryou-v1'})

const DEFAULT_STATE: ForYouStoreState = {
  enabled: true,
  personalizedReplySortEnabled: false,
  showAlignmentDot: true,
  replySortPreset: 'listnet',
  replySortWeights: {...REPLY_SORT_PRESETS.listnet.weights},
  aiTranslateEnabled: false,
  aiAltTextEnabled: false,
  mutedAuthors: [],
  replyLabelRulesByDid: {},
}

function isValidPreset(value: unknown): value is ReplySortPresetId {
  return (
    value === 'custom' ||
    (typeof value === 'string' && value in REPLY_SORT_PRESETS)
  )
}

function readPersistedState(): ForYouStoreState {
  try {
    const raw = storage.getString(STORAGE_KEY)
    if (!raw) return DEFAULT_STATE
    const parsed = JSON.parse(raw) as Partial<ForYouStoreState>
    const preset: ReplySortPresetId = isValidPreset(parsed.replySortPreset)
      ? parsed.replySortPreset
      : 'listnet'
    const weights: ReplySortWeights =
      parsed.replySortWeights &&
      typeof parsed.replySortWeights === 'object' &&
      !Array.isArray(parsed.replySortWeights)
        ? Object.fromEntries(
            Object.entries(parsed.replySortWeights).filter(
              ([, v]) => typeof v === 'number' && Number.isFinite(v),
            ),
          )
        : preset === 'custom'
          ? {...REPLY_SORT_PRESETS.listnet.weights}
          : {...REPLY_SORT_PRESETS[preset].weights}

    const mutedAuthors = Array.isArray(parsed.mutedAuthors)
      ? parsed.mutedAuthors.filter(
          (entry): entry is MutedForYouAuthor =>
            Boolean(entry) &&
            typeof entry.did === 'string' &&
            typeof entry.mutedAt === 'string',
        )
      : []

    const replyLabelRulesByDid: Record<string, StoredReplyLabelRules> = {}
    if (
      parsed.replyLabelRulesByDid &&
      typeof parsed.replyLabelRulesByDid === 'object' &&
      !Array.isArray(parsed.replyLabelRulesByDid)
    ) {
      for (const [did, entry] of Object.entries(parsed.replyLabelRulesByDid)) {
        if (entry && Array.isArray(entry.rules)) {
          replyLabelRulesByDid[did] = {
            rules: entry.rules.filter(
              (r): r is ReplyLabelRule =>
                Boolean(r) &&
                typeof r.rkey === 'string' &&
                typeof r.label === 'string' &&
                r.action === 'demote',
            ),
            syncedToPds: Boolean(entry.syncedToPds),
          }
        }
      }
    }

    return {
      enabled: parsed.enabled !== false,
      personalizedReplySortEnabled:
        parsed.personalizedReplySortEnabled === true,
      showAlignmentDot: parsed.showAlignmentDot !== false,
      replySortPreset: preset,
      replySortWeights: weights,
      aiTranslateEnabled: parsed.aiTranslateEnabled === true,
      aiAltTextEnabled: parsed.aiAltTextEnabled === true,
      mutedAuthors,
      replyLabelRulesByDid,
    }
  } catch {
    return DEFAULT_STATE
  }
}

let currentState: ForYouStoreState = readPersistedState()
const listeners = new Set<() => void>()

function updateState(patch: Partial<ForYouStoreState>) {
  currentState = {...currentState, ...patch}
  try {
    storage.set(STORAGE_KEY, JSON.stringify(currentState))
  } catch {
    // Keep in-memory state if persistence fails.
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

function getSnapshot(): ForYouStoreState {
  return currentState
}

export function useForYouStore(): ForYouStoreState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function useForYouIntegrationEnabled(): boolean {
  return useForYouStore().enabled
}

export function setForYouIntegrationEnabled(enabled: boolean) {
  updateState({enabled})
}

export function setPersonalizedReplySortEnabled(enabled: boolean) {
  updateState({personalizedReplySortEnabled: enabled})
}

export function setForYouShowAlignmentDot(show: boolean) {
  updateState({showAlignmentDot: show})
}

export function selectForYouReplySortPreset(
  preset: Exclude<ReplySortPresetId, 'custom'>,
) {
  updateState({
    replySortPreset: preset,
    replySortWeights: {...REPLY_SORT_PRESETS[preset].weights},
  })
}

export function setForYouReplySortWeight(key: string, value: number) {
  const rounded = Math.round(value * 100) / 100
  updateState({
    replySortPreset: 'custom',
    replySortWeights: {
      ...currentState.replySortWeights,
      [key]: rounded,
    },
  })
}

export function setForYouAiTranslateEnabled(enabled: boolean) {
  updateState({aiTranslateEnabled: enabled})
}

export function setForYouAiAltTextEnabled(enabled: boolean) {
  updateState({aiAltTextEnabled: enabled})
}

export function recordMutedForYouAuthor(did: string, handle?: string) {
  const existing = currentState.mutedAuthors.filter(a => a.did !== did)
  updateState({
    mutedAuthors: [
      {did, handle: handle && handle !== 'handle.invalid' ? handle : undefined, mutedAt: new Date().toISOString()},
      ...existing,
    ].slice(0, 200),
  })
}

export function removeMutedForYouAuthor(did: string) {
  updateState({
    mutedAuthors: currentState.mutedAuthors.filter(a => a.did !== did),
  })
}

export function readStoredReplyLabelRules(
  did: string,
): StoredReplyLabelRules | undefined {
  return currentState.replyLabelRulesByDid[did]
}

export function writeStoredReplyLabelRules(
  did: string,
  rules: ReplyLabelRule[],
  syncedToPds: boolean,
) {
  updateState({
    replyLabelRulesByDid: {
      ...currentState.replyLabelRulesByDid,
      [did]: {rules, syncedToPds},
    },
  })
}
