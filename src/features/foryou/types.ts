export type ForYouFeedCatalogItem = {
  id: string
  uri: string
  title: string
  subtitle: string
  turboOnly?: boolean
}

export type AtmosphereNsidFilter = {
  id: string
  label: string
  nsid?: string
}

export type ForYouExplainSourceItem = {
  item: string
  score: number
  num_coraters: number
}

export type ForYouExplainSourceCorater = {
  user: string
  score: number
  num_corated_items: number
}

export type ForYouExplainResponse = {
  user: string
  item: string
  source_items: ForYouExplainSourceItem[]
  source_coraters: ForYouExplainSourceCorater[]
}

export type ForYouContextFeedItem = {
  post: string
  score: number
  num_coraters: number
}

export type ForYouContextQuotedItem = {
  post: string
  score: number
  num_quote_posts: number
  total_corater_likes: number
}

export type ForYouFreeQuota = {
  used: number
  limit: number
  remaining: number
  subscribe_url?: string
}

export type ForYouPostContextResponse = {
  post: string
  num_input_ratings: number
  feed: ForYouContextFeedItem[]
  quoted_feed?: ForYouContextQuotedItem[]
  free_quota?: ForYouFreeQuota
}

export type ForYouStatsPost = {
  uri: string
  url: string
  likes: number
  uniqueViewers?: number
}

export type ForYouStatsResponse = {
  did: string
  handle?: string
  displayName?: string
  daysAnalyzed: number
  generatedAt: string
  activity: {
    totalRequests: number
    postsViewed: number
    likesGiven: number
    showMore: number
    showLess: number
  }
  curator: {
    usersHelped: number
    viewsCreated: number
    likesCreated: number
    topPosts: ForYouStatsPost[]
  }
  author: {
    totalViews: number
    totalLikes: number
    topPosts: ForYouStatsPost[]
  }
}

export type ForYouAtmosphereSkeletonItem = {
  record: string
  feedContext?: string
}

export type ForYouSeedCount = {
  source: string
  used: number
}

export type ForYouAtmosphereSkeletonResponse = {
  feed: ForYouAtmosphereSkeletonItem[]
  cursor?: string
  seedCounts?: ForYouSeedCount[]
}

export type ForYouMuteAuthorResponse = {
  author: string
  muted: boolean
}

export type ForYouIgnoreLikeResponse = {
  post: string
  status: 'removed' | 'pending'
}

export type ForYouReplyInput = {
  uri: string
  author_did: string
  created_at?: number
  like_count?: number
}

export type ForYouRankedReply = {
  uri: string
  score: number
  scored: boolean
  likers_used: number
  author_used: boolean
  pinned?: boolean
  pin_reason?: string
  collapse?: boolean
  disliked?: boolean
  als_cos?: number
  dislike_cos?: number
  features?: Record<string, number>
}

export type ForYouSortRepliesRequest = {
  root_uri?: string
  root_author_did?: string
  mode?: string
  replies: ForYouReplyInput[]
}

export type ForYouSortRepliesResponse = {
  model_ready: boolean
  viewer_in_model: boolean
  mode?: string
  latency_ms?: number
  results: ForYouRankedReply[]
}

export type ForYouDislikeReplyRequest = {
  uri: string
  author_did?: string
  action?: 'dislike' | 'undislike'
}

export type ForYouDislikeReplyResponse = {
  ok: boolean
  uri: string
  disliked: boolean
}

export type ForYouTranslatePostRequest = {
  uri?: string
  text?: string
  targetLang?: string
  contextText?: string
}

export type ForYouTranslatePostResponse = {
  translatedText: string
  sourceLang?: string
  targetLang: string
  cached: boolean
}

export type ForYouGenerateAltTextRequest = {
  image: string
  mimeType?: string
  lang?: string
}

export type ForYouGenerateAltTextResponse = {
  altText: string
  containsText: boolean
  cached: boolean
}

export type ReplySortPresetId =
  | 'listnet'
  | 'cosine'
  | 'thread_cent'
  | 'cos_logl'
  | 'pers_likes'
  | 'author_cos'
  | 'custom'

export type ReplySortWeights = Record<string, number>

export type ReplyLabelRule = {
  rkey: string
  labelerDid?: string
  label: string
  action: 'demote'
  labelName?: string
  labelerName?: string
  createdAt: string
}

export type ReplyLabelSyncStatus = 'pds' | 'local-only'

export type MutedForYouAuthor = {
  did: string
  handle?: string
  mutedAt: string
}

export type HydratedAtmosphereTarget =
  | {kind: 'article'; to: string}
  | {kind: 'post'; to: string}
  | {kind: 'event'; to: string}
  | {kind: 'external'; url: string}

export type HydratedAtmosphereRecord = {
  uri: string
  did: string
  collection: string
  rkey: string
  feedContext?: string
  authorHandle?: string
  authorDisplayName?: string
  authorAvatar?: string
  title?: string
  description?: string
  createdAt?: string
  target: HydratedAtmosphereTarget
}
