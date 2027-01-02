import {useSyncExternalStore} from 'react'
import {MMKV} from 'react-native-mmkv'

import {type StandardFormat} from '../types'

export type ArticleDraft = {
  title: string
  description: string
  bodyMarkdown: string
  tagsText: string
  publicationUri?: string
  formatOverride: 'auto' | StandardFormat
  path?: string
  crossPostToBsky: boolean
  updatedAt: string
}

export type ArticlesStoreState = {
  draft: ArticleDraft | null
  savedAuthorDids: string[]
}

const STORAGE_KEY = 'state'
const storage = new MMKV({id: 'articles-v1'})

const DEFAULT_STATE: ArticlesStoreState = {
  draft: null,
  savedAuthorDids: [],
}

function readPersistedState(): ArticlesStoreState {
  try {
    const raw = storage.getString(STORAGE_KEY)
    if (!raw) return DEFAULT_STATE
    const parsed = JSON.parse(raw) as Partial<ArticlesStoreState>
    return {
      draft:
        parsed.draft && typeof parsed.draft === 'object'
          ? {
              title: typeof parsed.draft.title === 'string' ? parsed.draft.title : '',
              description:
                typeof parsed.draft.description === 'string'
                  ? parsed.draft.description
                  : '',
              bodyMarkdown:
                typeof parsed.draft.bodyMarkdown === 'string'
                  ? parsed.draft.bodyMarkdown
                  : '',
              tagsText:
                typeof parsed.draft.tagsText === 'string'
                  ? parsed.draft.tagsText
                  : '',
              publicationUri:
                typeof parsed.draft.publicationUri === 'string'
                  ? parsed.draft.publicationUri
                  : undefined,
              formatOverride:
                parsed.draft.formatOverride === 'leaflet' ||
                parsed.draft.formatOverride === 'pckt' ||
                parsed.draft.formatOverride === 'offprint' ||
                parsed.draft.formatOverride === 'markpub'
                  ? parsed.draft.formatOverride
                  : 'auto',
              path:
                typeof parsed.draft.path === 'string'
                  ? parsed.draft.path
                  : undefined,
              crossPostToBsky: parsed.draft.crossPostToBsky === true,
              updatedAt:
                typeof parsed.draft.updatedAt === 'string'
                  ? parsed.draft.updatedAt
                  : new Date(0).toISOString(),
            }
          : null,
      savedAuthorDids: Array.isArray(parsed.savedAuthorDids)
        ? parsed.savedAuthorDids.filter(d => typeof d === 'string')
        : [],
    }
  } catch {
    return DEFAULT_STATE
  }
}

let currentState: ArticlesStoreState = readPersistedState()
const listeners = new Set<() => void>()

function updateState(patch: Partial<ArticlesStoreState>) {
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

function getSnapshot() {
  return currentState
}

export function useArticlesStore<T>(
  selector: (state: ArticlesStoreState) => T,
): T {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return selector(state)
}

export function saveArticleDraft(draft: Omit<ArticleDraft, 'updatedAt'>): void {
  const hasContent =
    draft.title.trim().length > 0 ||
    draft.description.trim().length > 0 ||
    draft.bodyMarkdown.trim().length > 0
  updateState({
    draft: hasContent
      ? {...draft, updatedAt: new Date().toISOString()}
      : null,
  })
}

export function clearArticleDraft(): void {
  updateState({draft: null})
}
