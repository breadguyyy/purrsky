import {type QueryClient} from '@tanstack/react-query'

import {type BluemojiItem} from '#/features/bluemoji/util'

export const FOLLOWED_EMOJI_ROOT = 'useFollowedEmojiQuery'

export type FollowedEmojiData = {
  items: BluemojiItem[]
  /** The pack is marked as adult, whatever its emoji say. */
  adultOnly: boolean
}

/** Whether an emoji's alias contains what was typed. */
export function matchesAlias(item: BluemojiItem, query: string) {
  return item.record.name.toLowerCase().includes(query.trim().toLowerCase())
}

/**
 * Emoji from followed packs whose alias matches, out of what the composer has
 * already loaded. moji.blue's search can't be asked for these: it searches one
 * collection at a time. Adult packs are left to the picker, which knows whether
 * to show them.
 */
export function findFollowedEmoji(
  queryClient: QueryClient,
  query: string,
): BluemojiItem[] {
  return queryClient
    .getQueriesData<FollowedEmojiData>({queryKey: [FOLLOWED_EMOJI_ROOT]})
    .flatMap(([, data]) => (data && !data.adultOnly ? data.items : []))
    .filter(item => matchesAlias(item, query))
}
