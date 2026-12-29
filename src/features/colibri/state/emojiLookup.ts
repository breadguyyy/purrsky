import {useEffect, useMemo, useSyncExternalStore} from 'react'
import {type MessageView} from '@colibri-social/sdk'
import {type EmojiView} from '@colibri-social/sdk/emoji'

import {type ColibriRuntime} from '../runtime/createColibriRuntime'
import {useColibriRuntime} from '../runtime/provider'
import {
  useColibriEmojiCatalogQuery,
  useColibriEmojiLibraryQuery,
} from './queries'

const BLUEMOJI_ITEM_URI = /^at:\/\/did:[^/]+\/blue\.moji\.collection\.item\//
const BATCH_SIZE = 50

export type ColibriEmojiLookup = {
  byUri: ReadonlyMap<string, EmojiView>
  byName: ReadonlyMap<string, EmojiView>
}

/**
 * Colibri only accepts lowercase emoji names while Discord keeps the case, so
 * the same emoji is `HibikiThumbsUp` there and `hibikithumbsup` here.
 */
export function emojiNameKey(name: string) {
  return name.replace(/^:+|:+$/g, '').toLowerCase()
}

/**
 * Custom emoji a message refers to. Bluemoji in the text are left out, because
 * those resolve from the owner's PDS so that animated ones work.
 */
function emojiUrisOf(message: MessageView): string[] {
  const uris = message.reactions.flatMap(reaction =>
    reaction.customEmoji ? [reaction.customEmoji.uri as string] : [],
  )
  for (const facet of [
    ...(message.facets ?? []),
    ...(message.forward?.facets ?? []),
  ]) {
    for (const feature of facet.features) {
      if (
        feature.$type === 'social.colibri.beta.richtext.facet#customEmoji' &&
        'uri' in feature &&
        typeof feature.uri === 'string' &&
        !BLUEMOJI_ITEM_URI.test(feature.uri)
      ) {
        uris.push(feature.uri)
      }
    }
  }
  return uris
}

/** Emoji looked up one by one, kept for as long as the app runs. */
class ResolvedEmoji {
  private emojis: readonly EmojiView[] = []
  private asked = new Set<string>()
  private listeners = new Set<() => void>()

  getSnapshot = () => this.emojis

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async request(runtime: ColibriRuntime, uris: readonly string[]) {
    const missing = uris.filter(uri => !this.asked.has(uri))
    for (const uri of missing) this.asked.add(uri)
    for (let index = 0; index < missing.length; index += BATCH_SIZE) {
      const batch = missing.slice(index, index + BATCH_SIZE)
      try {
        this.add((await runtime.client.emoji.get(batch)).emojis)
      } catch {
        // One bad reference fails the whole batch.
        const results = await Promise.allSettled(
          batch.map(uri => runtime.client.emoji.get([uri])),
        )
        this.add(
          results.flatMap((result, at) => {
            if (result.status === 'fulfilled') return result.value.emojis
            this.asked.delete(batch[at])
            return []
          }),
        )
      }
    }
  }

  private add(emojis: readonly EmojiView[]) {
    if (!emojis.length) return
    this.emojis = [...this.emojis, ...emojis]
    for (const listener of this.listeners) listener()
  }
}

const resolvedEmoji = new ResolvedEmoji()

function useResolvedEmoji() {
  return useSyncExternalStore(
    resolvedEmoji.subscribe,
    resolvedEmoji.getSnapshot,
    resolvedEmoji.getSnapshot,
  )
}

/** Emoji that the shared picker doesn't already list as own or followed. */
export function useColibriPickerExtras(community?: string) {
  const library = useColibriEmojiLibraryQuery().data
  const catalog = useColibriEmojiCatalogQuery(community).data
  const resolved = useResolvedEmoji()

  if (!community) return []
  const remaining = new Map<string, EmojiView>()
  for (const emoji of catalog?.emojis ?? []) remaining.set(emoji.id, emoji)
  for (const emoji of resolved) remaining.set(emoji.id, emoji)
  if (!remaining.size) return []
  for (const emoji of library?.own.emojis ?? []) remaining.delete(emoji.id)
  for (const follow of library?.follows ?? []) {
    for (const emoji of follow.emojis) remaining.delete(emoji.id)
  }

  const groups: {id: string; name?: string; emojis: EmojiView[]}[] = []
  for (const pack of catalog?.packs ?? []) {
    const emojis: EmojiView[] = []
    for (const uri of pack.emojis) {
      const emoji = remaining.get(uri)
      if (!emoji) continue
      emojis.push(emoji)
      remaining.delete(uri)
    }
    if (emojis.length) groups.push({id: pack.id, name: pack.name, emojis})
  }
  if (remaining.size)
    groups.push({id: 'other', emojis: [...remaining.values()]})
  return groups
}

/**
 * Every custom emoji the given messages need, together with the ones the user
 * can pick from. Made once per list, because building it for each message is
 * most of the work of showing one.
 */
export function useColibriEmojiLookup(
  community: string,
  messages: readonly MessageView[],
): ColibriEmojiLookup {
  const {runtime} = useColibriRuntime()
  const library = useColibriEmojiLibraryQuery().data
  const catalog = useColibriEmojiCatalogQuery(community).data
  const resolved = useResolvedEmoji()

  // Message rows are memoized, so this has to stay the same object.
  const lookup = useMemo((): ColibriEmojiLookup => {
    const byUri = new Map<string, EmojiView>()
    const byName = new Map<string, EmojiView>()
    for (const emoji of [
      ...(library?.own.emojis ?? []),
      ...(library?.follows.flatMap(follow => follow.emojis) ?? []),
      ...(catalog?.emojis ?? []),
      ...resolved,
    ]) {
      byUri.set(emoji.id, emoji)
      if (emoji.ref?.uri) byUri.set(emoji.ref.uri, emoji)
      byName.set(emojiNameKey(emoji.name), emoji)
    }
    return {byUri, byName}
  }, [library, catalog, resolved])

  const missing = useMemo(
    () =>
      [
        ...new Set(
          messages.flatMap(emojiUrisOf).filter(uri => !lookup.byUri.has(uri)),
        ),
      ].join('|'),
    [messages, lookup],
  )
  const ready = !!library && !!catalog
  useEffect(() => {
    if (!runtime || !ready || !missing) return
    void resolvedEmoji.request(runtime, missing.split('|'))
  }, [runtime, ready, missing])

  return lookup
}
