import {useSyncExternalStore} from 'react'
import {type Emoji, type EmojiMartData} from '@emoji-mart/data'

import {getEmojis} from '#/lib/useGetEmojis/getEmojis'

type EmojiLookupData = Pick<EmojiMartData, 'emojis' | 'aliases'>

const SHORTCODE_TEST_RE = /:[a-zA-Z0-9_+-]+:/
const SHORTCODE_MATCH_RE = /:([a-zA-Z0-9_+-]+):(?::skin-tone-([2-6]):)?/g

/**
 * Common Discord/Slack/GitHub/Mastodon aliases that may not be present in
 * @emoji-mart/data's alias table.
 */
const FALLBACK_ALIASES: Record<string, string> = {
  thumbs_up: '+1',
  thumbs_down: '-1',
  crying: 'cry',
  lol: 'joy',
  rofl: 'rolling_on_the_floor_laughing',
  heart_eyes: 'heart_eyes',
  skull: 'skull',
  cat: 'cat',
}

let cachedEmojiData: EmojiMartData | null = null
let pendingLoad: Promise<EmojiMartData> | null = null
const listeners = new Set<() => void>()

const lookupCache = new WeakMap<EmojiLookupData, Map<string, Emoji>>()

function getEmojiLookupMap(data: EmojiLookupData): Map<string, Emoji> {
  const existing = lookupCache.get(data)
  if (existing) return existing

  const map = new Map<string, Emoji>()
  for (const [id, emoji] of Object.entries(data.emojis)) {
    map.set(id.toLowerCase(), emoji)
  }
  for (const [alias, targetId] of Object.entries(data.aliases)) {
    const key = alias.toLowerCase()
    if (!map.has(key)) {
      const target = data.emojis[targetId]
      if (target) map.set(key, target)
    }
  }
  for (const [alias, targetId] of Object.entries(FALLBACK_ALIASES)) {
    const key = alias.toLowerCase()
    if (!map.has(key)) {
      const target = data.emojis[targetId] ?? map.get(targetId.toLowerCase())
      if (target) map.set(key, target)
    }
  }
  lookupCache.set(data, map)
  return map
}

function isPromiseLike<T>(value: T | Promise<T>): value is Promise<T> {
  return (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    'then' in value &&
    typeof (value as PromiseLike<T>).then === 'function'
  )
}

function ensureEmojiDataLoaded() {
  if (cachedEmojiData || pendingLoad) return
  try {
    const result = getEmojis() as EmojiMartData | Promise<EmojiMartData>
    if (isPromiseLike(result)) {
      pendingLoad = result
        .then(data => {
          cachedEmojiData = data
          pendingLoad = null
          for (const listener of listeners) listener()
          return data
        })
        .catch(() => {
          pendingLoad = null
          return null as unknown as EmojiMartData
        })
    } else {
      cachedEmojiData = result
    }
  } catch {
    pendingLoad = null
  }
}

function subscribeEmojiData(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getEmojiSnapshot(): EmojiMartData | null {
  return cachedEmojiData
}

/** Fast check for whether a string could contain a `:shortcode:` token. */
export function hasEmojiShortcodeCandidate(text: string): boolean {
  return SHORTCODE_TEST_RE.test(text)
}

/** Resolves a shortcode name (and optional skin tone 2–6) to a Unicode emoji. */
export function resolveEmojiShortcode(
  name: string,
  data: EmojiLookupData,
  skinTone?: number,
): string | undefined {
  const map = getEmojiLookupMap(data)
  const emoji = map.get(name.toLowerCase())
  if (!emoji) return undefined
  if (skinTone && skinTone >= 2 && skinTone <= 6) {
    const idx = skinTone - 1
    return emoji.skins[idx]?.native ?? emoji.skins[0]?.native
  }
  return emoji.skins[0]?.native
}

function countPrecedingBackslashes(text: string, index: number): number {
  let count = 0
  let i = index - 1
  while (i >= 0 && text[i] === '\\') {
    count++
    i--
  }
  return count
}

function isDisallowedPrevChar(char: string): boolean {
  return /[a-zA-Z0-9/:]/.test(char)
}

function isDisallowedNextChar(char: string): boolean {
  return /[a-zA-Z0-9/]/.test(char)
}

/**
 * Replaces recognized Unicode `:shortcode:` tokens with their native emoji,
 * leaving escaped tokens, URLs, AT-URIs, namespaces, timestamps, and unknown
 * tokens untouched.
 */
export function replaceEmojiShortcodes(
  text: string,
  data: EmojiLookupData | null | undefined,
): string {
  if (!data || !hasEmojiShortcodeCandidate(text)) return text

  SHORTCODE_MATCH_RE.lastIndex = 0
  let result = ''
  let lastIndex = 0
  let lastReplacedEnd = -1
  let changed = false
  let match: RegExpExecArray | null

  while ((match = SHORTCODE_MATCH_RE.exec(text)) !== null) {
    const start = match.index
    const raw = match[0]
    const end = start + raw.length

    if (countPrecedingBackslashes(text, start) % 2 === 1) {
      continue
    }

    if (start > 0) {
      const prev = text[start - 1]
      if (isDisallowedPrevChar(prev) && start !== lastReplacedEnd) {
        continue
      }
    }

    if (end < text.length && isDisallowedNextChar(text[end])) {
      continue
    }

    const name = match[1]
    const skinTone = match[2] ? Number(match[2]) : undefined
    const emoji = resolveEmojiShortcode(name, data, skinTone)
    if (!emoji) {
      continue
    }

    result += text.slice(lastIndex, start) + emoji
    lastIndex = end
    lastReplacedEnd = end
    changed = true
  }

  if (!changed) return text
  return result + text.slice(lastIndex)
}

/**
 * Returns loaded `@emoji-mart/data` when `enabled` is true.
 * Native returns synchronously on first render; web loads lazily once and
 * re-renders subscribers when ready.
 */
export function useEmojiShortcodeData(enabled: boolean): EmojiMartData | null {
  if (enabled && !cachedEmojiData) {
    ensureEmojiDataLoaded()
  }
  const snapshot = useSyncExternalStore(
    subscribeEmojiData,
    getEmojiSnapshot,
    getEmojiSnapshot,
  )
  return enabled ? snapshot : null
}
