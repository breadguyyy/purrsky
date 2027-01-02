import {
  type AtmosphereNsidFilter,
  type ForYouFeedCatalogItem,
  type ForYouRankedReply,
  type HydratedAtmosphereTarget,
  type ReplyLabelRule,
  type ReplySortPresetId,
  type ReplySortWeights,
} from './types'

export const FORYOU_ORIGIN = 'https://foryou.club'
export const FORYOU_PROXY_SERVICE = 'did:web:foryou.club#fy_club'
export const FORYOU_FEED_CREATOR_DID = 'did:plc:3guzzweuqraryl3rdkimjamk'
export const FORYOU_CLIENT_HEADER = 'purrskyyy'

export const FORYOU_PREFS_SPACE_TYPE = 'club.foryou.preferences'
export const FORYOU_PREFS_SPACE_KEY = 'self'
export const FORYOU_REPLY_LABEL_RULE_COLLECTION = 'club.foryou.replyLabelRule'
export const PERSONAL_SPACE_POLICY_TYPE = 'com.atproto.personalspace.policy'

export const DISLIKE_SHOW_THRESHOLD = 0.15
export const DISLIKE_DEMOTE_THRESHOLD = 0.2
export const DISLIKE_PENALTY_WEIGHT = 6

export const FORYOU_FEED_CATALOG: ReadonlyArray<ForYouFeedCatalogItem> = [
  {
    id: 'for-you',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/for-you`,
    title: 'For You',
    subtitle: 'Personalized feed based on your likes',
  },
  {
    id: 'vanilla-for-you',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/vanilla-for-you`,
    title: 'Vanilla For You',
    subtitle: 'Classic For You without Turbo filters',
  },
  {
    id: 'daylight-for-you',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/daylight-for-you`,
    title: 'Daylight For You',
    subtitle: 'No NSFW',
  },
  {
    id: 'after-dark-for-you',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/after-dark-for-you`,
    title: 'After Dark',
    subtitle: 'NSFW posts from For You',
  },
  {
    id: 'replies-for-you',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/replies-for-you`,
    title: 'Replies For You',
    subtitle: 'New replies in threads you liked, reposted, or replied to',
    turboOnly: true,
  },
  {
    id: 'videos-for-you',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/videos-for-you`,
    title: 'Videos For You',
    subtitle: 'Personalized video feed',
  },
  {
    id: 'good-vibes',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/good-vibes`,
    title: 'Good Vibes',
    subtitle: 'Positive posts (preview without Turbo)',
    turboOnly: true,
  },
  {
    id: 'outer-orbit',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/outer-orbit`,
    title: 'Outer Orbit',
    subtitle: 'More serendipitous posts outside your usual bubble',
  },
  {
    id: 'links-for-you',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/links-for-you`,
    title: 'Links For You',
    subtitle: 'External links recommended by co-likers',
  },
  {
    id: 'hot-links',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/hot-links`,
    title: 'Hot Links',
    subtitle: 'Trending links across the network',
  },
  {
    id: 'for-you-rewind',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/for-you-rewind`,
    title: 'Rewind',
    subtitle: 'Revisit posts you saw in For You',
  },
  {
    id: 'papers-for-you',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/papers-for-you`,
    title: 'Papers For You',
    subtitle: 'Research papers tailored to your likes',
  },
  {
    id: 'your-audience-liked',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/your-audience-liked`,
    title: 'Your Audience Liked',
    subtitle: 'Posts popular with people who like your posts',
  },
  {
    id: 'followers-liked',
    uri: `at://${FORYOU_FEED_CREATOR_DID}/app.bsky.feed.generator/followers-liked`,
    title: 'Followers Liked',
    subtitle: 'Posts liked by people who follow you',
  },
]

export const ATMOSPHERE_NSID_FILTERS: ReadonlyArray<AtmosphereNsidFilter> = [
  {id: 'all', label: 'All'},
  {
    id: 'articles',
    label: 'Articles',
    nsid: 'site.standard.document',
  },
  {
    id: 'repos',
    label: 'Code Repos',
    nsid: 'sh.tangled.repo',
  },
  {
    id: 'events',
    label: 'Events',
    nsid: 'community.lexicon.calendar.event',
  },
  {
    id: 'books',
    label: 'Books',
    nsid: 'buzz.bookhive.book',
  },
  {
    id: 'bookmarks',
    label: 'Bookmarks',
    nsid: 'network.cosmik.card',
  },
  {
    id: 'music',
    label: 'Music',
    nsid: 'fm.teal.alpha.feed.play',
  },
  {
    id: 'galleries',
    label: 'Galleries',
    nsid: 'social.grain.gallery',
  },
]

export const REPLY_SORT_FEATURES: ReadonlyArray<{
  key: string
  label: string
  min: number
  max: number
  step: number
}> = [
  {key: 'als_cos', label: 'Cosine (als_cos)', min: 0, max: 5, step: 0.1},
  {key: 'thread_cent_cos', label: 'Thread-cent cos', min: 0, max: 5, step: 0.1},
  {key: 'author_cos', label: 'Author cos', min: 0, max: 5, step: 0.1},
  {
    key: 'pers_likes_cent_p2',
    label: 'Pers. likes (cent²)',
    min: 0,
    max: 3,
    step: 0.05,
  },
  {key: 'log1p_likes', label: 'log(1 + likes)', min: 0, max: 4, step: 0.1},
  {key: 'is_zero_likes', label: '0-like boost', min: 0, max: 3, step: 0.1},
  {key: 'rel_recency', label: 'Recency', min: 0, max: 5, step: 0.1},
  {key: 'als_dot', label: 'ALS dot', min: -3, max: 3, step: 0.1},
]

export const REPLY_SORT_PRESETS: Record<
  Exclude<ReplySortPresetId, 'custom'>,
  {label: string; weights: ReplySortWeights}
> = {
  listnet: {
    label: 'ListNet',
    weights: {
      als_dot: -1.2238,
      als_cos: 1.4045,
      thread_cent_cos: 0.1224,
      author_cos: 0.1736,
      author_has_vec: -0.2298,
      pers_likes_p1: -0.0006,
      pers_likes_cent_p2: 0.0129,
      log1p_likes: 1.3275,
      is_zero_likes: 0.6999,
      rel_recency: 3.0894,
    },
  },
  cosine: {
    label: 'Cosine only',
    weights: {als_cos: 1},
  },
  thread_cent: {
    label: 'Thread-cent cos',
    weights: {thread_cent_cos: 1},
  },
  cos_logl: {
    label: 'Cos + 0.5·logL',
    weights: {als_cos: 1.4, log1p_likes: 0.5},
  },
  pers_likes: {
    label: 'Pers. likes',
    weights: {pers_likes_cent_p2: 1},
  },
  author_cos: {
    label: 'Author cos',
    weights: {author_cos: 1},
  },
}

export function getDislikeCosine(
  ranked: ForYouRankedReply | undefined,
): number | null {
  if (!ranked) return null
  if (typeof ranked.dislike_cos === 'number' && Number.isFinite(ranked.dislike_cos)) {
    return ranked.dislike_cos
  }
  const features = ranked.features
  if (
    features &&
    typeof features.dislike_cos === 'number' &&
    Number.isFinite(features.dislike_cos)
  ) {
    return features.dislike_cos
  }
  return null
}

export function getDisplayCosine(
  ranked: ForYouRankedReply | undefined,
): number | null {
  if (!ranked || ranked.scored === false) return null
  const features = ranked.features
  if (!features) {
    return typeof ranked.als_cos === 'number' && Number.isFinite(ranked.als_cos)
      ? ranked.als_cos
      : null
  }
  if (typeof features.als_cos === 'number' && Number.isFinite(features.als_cos)) {
    return features.als_cos
  }
  if (
    typeof features.author_cos === 'number' &&
    Number.isFinite(features.author_cos)
  ) {
    return features.author_cos
  }
  if (
    typeof features.thread_cent_cos === 'number' &&
    Number.isFinite(features.thread_cent_cos)
  ) {
    return features.thread_cent_cos
  }
  return null
}

export function computeReplyCustomScore(
  ranked: ForYouRankedReply | undefined,
  weights: ReplySortWeights,
): number | null {
  if (!ranked) return null
  if (ranked.disliked) return -1e6
  if (ranked.scored === false) return null

  const features = ranked.features
  let score: number
  if (features) {
    score = 0
    for (const key of Object.keys(weights)) {
      const weight = weights[key]
      if (!weight) continue
      const val = features[key]
      if (typeof val === 'number' && Number.isFinite(val)) {
        score += weight * val
      }
    }
    const dislikeCos = getDislikeCosine(ranked)
    if (dislikeCos !== null && dislikeCos > DISLIKE_DEMOTE_THRESHOLD) {
      score -= DISLIKE_PENALTY_WEIGHT * (dislikeCos - DISLIKE_DEMOTE_THRESHOLD)
    }
  } else {
    if (typeof ranked.score !== 'number' || !Number.isFinite(ranked.score)) {
      return null
    }
    score = ranked.score
  }

  return score
}

export function makePrefsSpaceRef(did: string): string {
  return `at:space/${did}/${FORYOU_PREFS_SPACE_TYPE}/${FORYOU_PREFS_SPACE_KEY}`
}

export function makeReplyLabelRuleKey(
  labelerDid: string | undefined,
  label: string,
): string {
  return `${labelerDid || 'self'}|${label}`
}

function fnv1a32(input: string, seed: number): number {
  let hash = seed >>> 0
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619) >>> 0
  }
  return hash >>> 0
}

/**
 * Deterministic dual FNV-1a rkey compatible with `app.foryou.club` Personal Space
 * `club.foryou.replyLabelRule` records.
 */
export function makeReplyLabelRuleRkey(
  labelerDid: string | undefined,
  label: string,
): string {
  const input = `${labelerDid || 'self'}\0${label}`
  const partA = fnv1a32(input, 2166136261).toString(16).padStart(8, '0')
  const partB = fnv1a32(input, 2654435761).toString(16).padStart(8, '0')
  return `rlr-${partA}${partB}`
}

type PostLabelLike = {
  val?: string
  src?: string
  neg?: boolean
}

type PostForLabelMatch = {
  author?: {did?: string; labels?: PostLabelLike[]}
  labels?: PostLabelLike[]
}

export function getDemotedReplyRulesForPost(
  post: PostForLabelMatch | undefined,
  rulesByKey: Map<string, ReplyLabelRule>,
): ReplyLabelRule[] {
  if (!post || rulesByKey.size === 0) return []
  const authorDid = post.author?.did
  const matched = new Map<string, ReplyLabelRule>()

  const inspect = (labels?: PostLabelLike[]) => {
    if (!labels?.length) return
    for (const label of labels) {
      if (!label || label.neg || !label.val || !label.src) continue
      const key = makeReplyLabelRuleKey(label.src, label.val)
      const directRule = rulesByKey.get(key)
      if (directRule) matched.set(key, directRule)
      if (authorDid && label.src === authorDid) {
        const selfKey = makeReplyLabelRuleKey(undefined, label.val)
        const selfRule = rulesByKey.get(selfKey)
        if (selfRule) matched.set(selfKey, selfRule)
      }
    }
  }

  inspect(post.author?.labels)
  inspect(post.labels)
  return Array.from(matched.values())
}

export type SortableThreadItem = {
  type: string
  uri?: string
  depth?: number
  authorDid?: string
}

export function sortThreadReplyGroups<T>({
  items,
  getMeta,
  scoresByUri,
  metaByUri,
  revealedUris,
  rootAuthorDid,
  demotedUris,
  applyPersonalizedOrder,
}: {
  items: T[]
  getMeta: (item: T) => SortableThreadItem
  scoresByUri: Map<string, number> | null
  metaByUri: Map<string, ForYouRankedReply> | null
  revealedUris: Set<string>
  rootAuthorDid: string | undefined
  demotedUris: Set<string>
  applyPersonalizedOrder: boolean
}): {sortedItems: T[]; collapsedChildCountByUri: Map<string, number>} {
  const collapsedChildCountByUri = new Map<string, number>()
  const hasCollapsed =
    metaByUri !== null &&
    Array.from(metaByUri.values()).some(
      r => r.collapse && !revealedUris.has(r.uri),
    )
  const shouldScoreSort =
    applyPersonalizedOrder && scoresByUri !== null && scoresByUri.size > 0
  const hasDemoted = demotedUris.size > 0

  if (!shouldScoreSort && !hasCollapsed && !hasDemoted) {
    return {sortedItems: items, collapsedChildCountByUri}
  }

  const firstReplyIdx = items.findIndex(item => getMeta(item).depth === 1)
  if (firstReplyIdx === -1) {
    return {sortedItems: items, collapsedChildCountByUri}
  }

  const head = items.slice(0, firstReplyIdx)
  const pinnedGroups: Array<{
    uri: string
    origIdx: number
    score: number | null
    collapsed: boolean
    demoted: boolean
    items: T[]
  }> = []
  const normalGroups: typeof pinnedGroups = []
  const tail: T[] = []
  let anyDemotedInReplies = false

  let i = firstReplyIdx
  while (i < items.length) {
    const item = items[i]
    const meta = getMeta(item)
    if (meta.depth !== 1) {
      tail.push(...items.slice(i))
      break
    }

    const groupItems: T[] = [item]
    let j = i + 1
    while (j < items.length) {
      const nextDepth = getMeta(items[j]).depth
      if (typeof nextDepth === 'number' && nextDepth > 1) {
        groupItems.push(items[j])
        j++
      } else {
        break
      }
    }

    const uri = meta.type === 'threadPost' && meta.uri ? meta.uri : ''
    const ranked = uri ? metaByUri?.get(uri) : undefined
    const collapsed = Boolean(ranked?.collapse && !revealedUris.has(uri))
    const isPinnedRootAuthor =
      meta.type === 'threadPost' &&
      Boolean(rootAuthorDid) &&
      meta.authorDid === rootAuthorDid &&
      !ranked?.disliked
    const demoted =
      !isPinnedRootAuthor &&
      meta.type === 'threadPost' &&
      Boolean(uri) &&
      demotedUris.has(uri)
    if (demoted) anyDemotedInReplies = true

    const score =
      uri && scoresByUri && scoresByUri.has(uri)
        ? (scoresByUri.get(uri) ?? null)
        : null
    const slicedItems = collapsed ? [item] : groupItems
    if (collapsed && uri) {
      collapsedChildCountByUri.set(uri, Math.max(0, groupItems.length - 1))
    }

    const group = {
      uri,
      origIdx: pinnedGroups.length + normalGroups.length,
      score,
      collapsed,
      demoted,
      items: slicedItems,
    }
    if (isPinnedRootAuthor) {
      pinnedGroups.push(group)
    } else {
      normalGroups.push(group)
    }
    i = j
  }

  if (!shouldScoreSort && !hasCollapsed && !anyDemotedInReplies) {
    return {sortedItems: items, collapsedChildCountByUri}
  }

  if ((shouldScoreSort || anyDemotedInReplies) && normalGroups.length >= 2) {
    normalGroups.sort((a, b) => {
      if (a.collapsed !== b.collapsed) return a.collapsed ? 1 : -1
      if (a.demoted !== b.demoted) return a.demoted ? 1 : -1
      if (shouldScoreSort) {
        if (a.score !== null && b.score !== null) {
          return b.score !== a.score ? b.score - a.score : a.origIdx - b.origIdx
        }
        if (a.score !== null) return -1
        if (b.score !== null) return 1
      }
      return a.origIdx - b.origIdx
    })
  }

  const out: T[] = [...head]
  for (const g of pinnedGroups) out.push(...g.items)
  for (const g of normalGroups) out.push(...g.items)
  out.push(...tail)

  return {sortedItems: out, collapsedChildCountByUri}
}

const ARTICLE_COLLECTIONS = new Set([
  'site.standard.document',
  'pub.leaflet.document',
  'blog.pckt.document',
  'app.offprint.document.article',
])

export function resolveCollectionLabel(collection: string): string {
  switch (collection) {
    case 'site.standard.document':
    case 'pub.leaflet.document':
    case 'blog.pckt.document':
    case 'app.offprint.document.article':
      return 'Article'
    case 'sh.tangled.repo':
      return 'Code Repo'
    case 'community.lexicon.calendar.event':
      return 'Event'
    case 'buzz.bookhive.book':
      return 'Book'
    case 'network.cosmik.card':
      return 'Bookmark'
    case 'fm.teal.alpha.feed.play':
      return 'Music'
    case 'social.grain.gallery':
      return 'Gallery'
    case 'app.bsky.feed.post':
      return 'Post'
    default: {
      const parts = collection.split('.')
      return parts[parts.length - 1] || collection
    }
  }
}

export function resolveAtmosphereTarget(
  recordUri: string,
  recordValue: Record<string, unknown> | undefined,
  authorHandle?: string,
): HydratedAtmosphereTarget {
  if (typeof recordUri !== 'string' || !recordUri.startsWith('at://')) {
    return {kind: 'external', url: `https://pdsls.dev/`}
  }
  const parts = recordUri.slice('at://'.length).split('/')
  if (parts.length !== 3) {
    return {kind: 'external', url: `https://pdsls.dev/${recordUri}`}
  }
  const [did, collection, rkey] = parts
  const actor =
    authorHandle && authorHandle !== 'handle.invalid' ? authorHandle : did

  if (ARTICLE_COLLECTIONS.has(collection)) {
    const rawUrl =
      typeof recordValue?.url === 'string' &&
      /^https?:\/\//i.test(recordValue.url)
        ? recordValue.url
        : undefined
    const base = `/articles/doc/${encodeURIComponent(did)}/${encodeURIComponent(rkey)}`
    return {
      kind: 'article',
      to: rawUrl ? `${base}?url=${encodeURIComponent(rawUrl)}` : base,
    }
  }

  if (collection === 'app.bsky.feed.post') {
    return {
      kind: 'post',
      to: `/profile/${encodeURIComponent(actor)}/post/${encodeURIComponent(rkey)}`,
    }
  }

  if (collection === 'community.lexicon.calendar.event') {
    return {
      kind: 'event',
      to: `/profile/${encodeURIComponent(actor)}/event/${encodeURIComponent(rkey)}`,
    }
  }

  if (collection === 'sh.tangled.repo') {
    const name =
      typeof recordValue?.name === 'string' && recordValue.name.length > 0
        ? recordValue.name
        : undefined
    if (name) {
      return {
        kind: 'external',
        url: `https://tangled.sh/@${encodeURIComponent(actor)}/${encodeURIComponent(name)}`,
      }
    }
  }

  for (const field of ['url', 'uri', 'link', 'originUrl']) {
    const candidate = recordValue?.[field]
    if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate)) {
      return {kind: 'external', url: candidate}
    }
  }

  return {kind: 'external', url: `https://pdsls.dev/${recordUri}`}
}
