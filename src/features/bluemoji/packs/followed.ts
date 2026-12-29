import {AtUri} from '@atproto/syntax'
import {useQueries} from '@tanstack/react-query'

import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {fetchBluemojiItem} from '#/features/bluemoji/queries'
import {useColibriEmojiLibraryQuery} from '#/features/colibri/state/queries'
import {FOLLOWED_EMOJI_ROOT, type FollowedEmojiData} from './followedCache'
import {fetchPack, fetchPackContents} from './queries'

export type FollowedEmoji = {
  /** AT-URI of the followed pack, or of the emoji if just one is followed. */
  uri: string
  /** Absent when a single emoji is followed. */
  packName?: string
  /** Unset while loading. */
  data?: FollowedEmojiData
}

/**
 * Emoji from the packs the viewer follows in Colibri.
 *
 * Colibri keeps the follows, but they point at ordinary Bluemoji records, so
 * the emoji are read from their owners like everything else here. Empty for
 * accounts that haven't connected Colibri.
 */
export function useFollowedEmoji({
  enabled = true,
}: {enabled?: boolean} = {}): FollowedEmoji[] {
  const library = useColibriEmojiLibraryQuery().data
  const follows = (library?.follows ?? []).filter(
    follow => follow.state === 'available',
  )
  const results = useQueries({
    queries: follows.map(follow => ({
      queryKey: createQueryKey(FOLLOWED_EMOJI_ROOT, {uri: follow.subject}),
      queryFn: () => fetchFollowed(follow.subject, follow.kind === 'pack'),
      staleTime: STALE.MINUTES.FIVE,
      retry: false,
      enabled,
    })),
  })
  if (!enabled) return []
  return follows.flatMap((follow, index) => {
    const {data, isError} = results[index]
    if (isError || data?.items.length === 0) return []
    return {uri: follow.subject, packName: follow.pack?.name, data}
  })
}

async function fetchFollowed(
  subject: string,
  isPack: boolean,
): Promise<FollowedEmojiData> {
  if (!isPack) {
    const item = await fetchBluemojiItem(subject)
    return {items: item ? [item] : [], adultOnly: false}
  }
  const uri = new AtUri(subject)
  const pack = await fetchPack(uri.host, uri.rkey)
  if (!pack) return {items: [], adultOnly: false}
  const {items} = await fetchPackContents(pack)
  return {items, adultOnly: Boolean(pack.record.adultOnly)}
}
