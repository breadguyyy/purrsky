import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {type AtIdentifierString, type AtUriString} from '@atproto/syntax'
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {type ThreadItem} from '#/state/queries/usePostThread/types'
import {useAppviewClient, usePdsClient, useSession} from '#/state/session'
import {app} from '#/lexicons'
import {
  deleteSpaceReplyLabelRule,
  formatSpaceSyncNote,
  fyAtmosphereFeed,
  fyDislikeReply,
  fyExplainPost,
  fyGetStats,
  fyPostContext,
  fySortReplies,
  hydrateAtmosphereRecords,
  listSpaceReplyLabelRules,
  putSpaceReplyLabelRule,
} from '../api'
import {
  computeReplyCustomScore,
  getDemotedReplyRulesForPost,
  makeReplyLabelRuleKey,
  makeReplyLabelRuleRkey,
  sortThreadReplyGroups,
} from '../pure'
import {
  readStoredReplyLabelRules,
  useForYouStore,
  writeStoredReplyLabelRules,
} from './store'
import {
  type ForYouFreeQuota,
  type ForYouRankedReply,
  type ForYouReplyInput,
  type ForYouSeedCount,
  type HydratedAtmosphereRecord,
  type ReplyLabelRule,
  type ReplyLabelSyncStatus,
} from '../types'

export const forYouKeys = {
  all: ['foryou'] as const,
  stats: (did: string | undefined, days: number) =>
    [...forYouKeys.all, 'stats', did ?? 'logged-out', days] as const,
  explain: (did: string | undefined, postUri: string | undefined) =>
    [...forYouKeys.all, 'explain', did ?? 'logged-out', postUri ?? ''] as const,
  context: (did: string | undefined, postUri: string | undefined) =>
    [...forYouKeys.all, 'context', did ?? 'logged-out', postUri ?? ''] as const,
  atmosphere: (
    did: string | undefined,
    nsid: string | undefined,
    seeds: string | undefined,
  ) =>
    [
      ...forYouKeys.all,
      'atmosphere',
      did ?? 'logged-out',
      nsid ?? 'all',
      seeds ?? 'all',
    ] as const,
  replyLabelRules: (did: string | undefined) =>
    [...forYouKeys.all, 'reply-label-rules', did ?? 'logged-out'] as const,
}

export type ForYouReplySortContextValue = {
  dislikedUris: Set<string>
  onToggleDislike?: (uri: string, authorDid: string) => void
  metaByUri: Map<string, ForYouRankedReply> | null
}

const DEFAULT_REPLY_SORT_CONTEXT: ForYouReplySortContextValue = {
  dislikedUris: new Set(),
  metaByUri: null,
}

const ForYouReplySortContext = createContext<ForYouReplySortContextValue>(
  DEFAULT_REPLY_SORT_CONTEXT,
)

export const ForYouReplySortProvider = ForYouReplySortContext.Provider

export function useForYouReplySortContext(): ForYouReplySortContextValue {
  return useContext(ForYouReplySortContext)
}

async function fetchPostsByUris(
  appviewClient: ReturnType<typeof useAppviewClient>,
  uris: string[],
): Promise<Map<string, app.bsky.feed.defs.PostView>> {
  const byUri = new Map<string, app.bsky.feed.defs.PostView>()
  const unique = Array.from(new Set(uris.filter(u => u.startsWith('at://'))))
  for (let i = 0; i < unique.length; i += 25) {
    const chunk = unique.slice(i, i + 25) as AtUriString[]
    try {
      const res = await appviewClient.call(app.bsky.feed.getPosts, {
        uris: chunk,
      })
      for (const post of res.posts) {
        byUri.set(post.uri, post)
      }
    } catch {
      // Skip failed batches gracefully so partial results still render.
    }
  }
  return byUri
}

async function fetchProfilesByDids(
  appviewClient: ReturnType<typeof useAppviewClient>,
  dids: string[],
): Promise<Map<string, app.bsky.actor.defs.ProfileViewDetailed>> {
  const byDid = new Map<string, app.bsky.actor.defs.ProfileViewDetailed>()
  const unique = Array.from(new Set(dids.filter(Boolean)))
  for (let i = 0; i < unique.length; i += 25) {
    const chunk = unique.slice(i, i + 25)
    try {
      const res = await appviewClient.call(app.bsky.actor.getProfiles, {
        actors: chunk as AtIdentifierString[],
      })
      for (const profile of res.profiles) {
        byDid.set(profile.did, profile)
      }
    } catch {
      // Skip failed batches gracefully.
    }
  }
  return byDid
}

export function useForYouStatsQuery(days: number) {
  const {hasSession, currentAccount} = useSession()
  const pdsClient = usePdsClient()
  const did = hasSession ? currentAccount?.did : undefined

  return useQuery({
    queryKey: forYouKeys.stats(did, days),
    enabled: Boolean(did),
    staleTime: 2 * 60_000,
    queryFn: async () => fyGetStats(pdsClient, days),
  })
}

export type HydratedExplainSourceItem = {
  uri: string
  score: number
  numCoraters: number
  post: app.bsky.feed.defs.PostView
}

export type HydratedExplainCorater = {
  did: string
  score: number
  numCoratedItems: number
  profile: app.bsky.actor.defs.ProfileViewDetailed
}

export type HydratedForYouExplain = {
  item: string
  sourceItems: HydratedExplainSourceItem[]
  sourceCoraters: HydratedExplainCorater[]
}

export function useForYouExplainQuery(postUri: string | undefined) {
  const {hasSession, currentAccount} = useSession()
  const pdsClient = usePdsClient()
  const appviewClient = useAppviewClient()
  const did = hasSession ? currentAccount?.did : undefined

  return useQuery<HydratedForYouExplain>({
    queryKey: forYouKeys.explain(did, postUri),
    enabled: Boolean(did && postUri),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const data = await fyExplainPost(pdsClient, postUri!)
      const [postsByUri, profilesByDid] = await Promise.all([
        fetchPostsByUris(
          appviewClient,
          (data.source_items ?? []).map(i => i.item),
        ),
        fetchProfilesByDids(
          appviewClient,
          (data.source_coraters ?? []).map(c => c.user),
        ),
      ])

      const sourceItems: HydratedExplainSourceItem[] = []
      for (const s of data.source_items ?? []) {
        const post = postsByUri.get(s.item)
        if (post) {
          sourceItems.push({
            uri: s.item,
            score: Number(s.score) || 0,
            numCoraters: s.num_coraters,
            post,
          })
        }
      }

      const sourceCoraters: HydratedExplainCorater[] = []
      for (const c of data.source_coraters ?? []) {
        const profile = profilesByDid.get(c.user)
        if (profile) {
          sourceCoraters.push({
            did: c.user,
            score: Number(c.score) || 0,
            numCoratedItems: c.num_corated_items,
            profile,
          })
        }
      }

      return {
        item: data.item,
        sourceItems,
        sourceCoraters,
      }
    },
  })
}

export type HydratedContextPost = {
  uri: string
  score: number
  metaCount: number
  secondaryCount?: number
  post: app.bsky.feed.defs.PostView
}

export type HydratedForYouContext = {
  post: string
  numInputRatings: number
  freeQuota?: ForYouFreeQuota
  priorPosts: HydratedContextPost[]
  quotedPosts: HydratedContextPost[]
}

export function useForYouContextQuery(postUri: string | undefined) {
  const {hasSession, currentAccount} = useSession()
  const pdsClient = usePdsClient()
  const appviewClient = useAppviewClient()
  const did = hasSession ? currentAccount?.did : undefined

  return useQuery<HydratedForYouContext>({
    queryKey: forYouKeys.context(did, postUri),
    enabled: Boolean(did && postUri),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const data = await fyPostContext(pdsClient, postUri!, 20)
      const allUris = [
        ...(data.feed ?? []).map(i => i.post),
        ...(data.quoted_feed ?? []).map(q => q.post),
      ]
      const postsByUri = await fetchPostsByUris(appviewClient, allUris)

      const priorPosts: HydratedContextPost[] = []
      for (const f of data.feed ?? []) {
        const post = postsByUri.get(f.post)
        if (post) {
          priorPosts.push({
            uri: f.post,
            score: Number(f.score) || 0,
            metaCount: f.num_coraters,
            post,
          })
        }
      }

      const quotedPosts: HydratedContextPost[] = []
      for (const q of data.quoted_feed ?? []) {
        const post = postsByUri.get(q.post)
        if (post) {
          quotedPosts.push({
            uri: q.post,
            score: Number(q.score) || 0,
            metaCount: q.num_quote_posts,
            secondaryCount: q.total_corater_likes,
            post,
          })
        }
      }

      return {
        post: data.post,
        numInputRatings: data.num_input_ratings,
        freeQuota: data.free_quota,
        priorPosts,
        quotedPosts,
      }
    },
  })
}

export type AtmospherePage = {
  records: HydratedAtmosphereRecord[]
  cursor?: string
  seedCounts?: ForYouSeedCount[]
}

export function useForYouAtmosphereInfiniteQuery({
  nsid,
  seeds,
  enabled = true,
}: {
  nsid?: string
  seeds?: string
  enabled?: boolean
}) {
  const {hasSession, currentAccount} = useSession()
  const pdsClient = usePdsClient()
  const appviewClient = useAppviewClient()
  const did = hasSession ? currentAccount?.did : undefined

  return useInfiniteQuery<
    AtmospherePage,
    Error,
    InfiniteData<AtmospherePage>,
    ReturnType<typeof forYouKeys.atmosphere>,
    string | undefined
  >({
    queryKey: forYouKeys.atmosphere(did, nsid, seeds),
    enabled: enabled && Boolean(did),
    staleTime: 2 * 60_000,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: lastPage => lastPage.cursor || undefined,
    queryFn: async ({pageParam}) => {
      const skeleton = await fyAtmosphereFeed(pdsClient, {
        nsid,
        seeds,
        limit: 25,
        cursor: pageParam,
      })
      const records = await hydrateAtmosphereRecords(
        skeleton.feed ?? [],
        appviewClient,
      )
      return {
        records,
        cursor: skeleton.cursor,
        seedCounts: skeleton.seedCounts,
      }
    },
  })
}

type ReplyLabelRulesQueryData = {
  rules: ReplyLabelRule[]
  syncStatus: ReplyLabelSyncStatus
  syncNote?: string
}

const EMPTY_RULES_DATA: ReplyLabelRulesQueryData = {
  rules: [],
  syncStatus: 'pds',
}

export function useReplyLabelRules() {
  const {hasSession, currentAccount} = useSession()
  const pdsClient = usePdsClient()
  const did = hasSession ? currentAccount?.did : undefined

  const query = useQuery<ReplyLabelRulesQueryData>({
    queryKey: forYouKeys.replyLabelRules(did),
    enabled: Boolean(did),
    staleTime: 60_000,
    initialData: () => {
      if (!did) return EMPTY_RULES_DATA
      const cached = readStoredReplyLabelRules(did)
      return cached
        ? {
            rules: cached.rules,
            syncStatus: cached.syncedToPds ? 'pds' : 'local-only',
          }
        : undefined
    },
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      if (!did) return EMPTY_RULES_DATA
      const cached = readStoredReplyLabelRules(did)
      try {
        const res = await listSpaceReplyLabelRules(pdsClient, did)
        if (res === 'space-not-found') {
          if (cached && !cached.syncedToPds && cached.rules.length > 0) {
            return {
              rules: cached.rules,
              syncStatus: 'local-only',
              syncNote: 'Saved locally (Personal Space not yet created on PDS)',
            }
          }
          writeStoredReplyLabelRules(did, [], true)
          return {rules: [], syncStatus: 'pds'}
        }
        writeStoredReplyLabelRules(did, res, true)
        return {rules: res, syncStatus: 'pds'}
      } catch (err) {
        return {
          rules: cached?.rules ?? [],
          syncStatus: 'local-only',
          syncNote: formatSpaceSyncNote(err),
        }
      }
    },
  })

  const rules = query.data?.rules ?? []
  const rulesByKey = useMemo(() => {
    const map = new Map<string, ReplyLabelRule>()
    for (const rule of rules) {
      map.set(makeReplyLabelRuleKey(rule.labelerDid, rule.label), rule)
    }
    return map
  }, [rules])

  return {
    rules,
    rulesByKey,
    syncStatus: query.data?.syncStatus ?? 'local-only',
    syncNote: query.data?.syncNote,
    isLoading: query.isLoading,
  }
}

export function useToggleReplyLabelDemote() {
  const {hasSession, currentAccount} = useSession()
  const pdsClient = usePdsClient()
  const queryClient = useQueryClient()
  const did = hasSession ? currentAccount?.did : undefined

  return useMutation({
    mutationFn: async (input: {
      labelerDid?: string
      label: string
      labelName?: string
      labelerName?: string
      demote: boolean
    }) => {
      if (!did) throw new Error('Sign in required to save label rules')
      const rkey = makeReplyLabelRuleRkey(input.labelerDid, input.label)
      const prev =
        queryClient.getQueryData<ReplyLabelRulesQueryData>(
          forYouKeys.replyLabelRules(did),
        ) ??
        (readStoredReplyLabelRules(did)
          ? {
              rules: readStoredReplyLabelRules(did)!.rules,
              syncStatus: readStoredReplyLabelRules(did)!.syncedToPds
                ? ('pds' as const)
                : ('local-only' as const),
            }
          : EMPTY_RULES_DATA)

      const nextRules = input.demote
        ? [
            ...prev.rules.filter(r => r.rkey !== rkey),
            {
              rkey,
              labelerDid: input.labelerDid,
              label: input.label,
              action: 'demote' as const,
              labelName: input.labelName,
              labelerName: input.labelerName,
              createdAt: new Date().toISOString(),
            },
          ]
        : prev.rules.filter(r => r.rkey !== rkey)

      try {
        if (input.demote) {
          const rule = nextRules.find(r => r.rkey === rkey)!
          await putSpaceReplyLabelRule(pdsClient, did, rule)
        } else {
          await deleteSpaceReplyLabelRule(pdsClient, did, rkey)
        }
        writeStoredReplyLabelRules(did, nextRules, true)
        const next: ReplyLabelRulesQueryData = {
          rules: nextRules,
          syncStatus: 'pds',
        }
        queryClient.setQueryData(forYouKeys.replyLabelRules(did), next)
        return next
      } catch (err) {
        const note = formatSpaceSyncNote(err)
        writeStoredReplyLabelRules(did, nextRules, false)
        const next: ReplyLabelRulesQueryData = {
          rules: nextRules,
          syncStatus: 'local-only',
          syncNote: note,
        }
        queryClient.setQueryData(forYouKeys.replyLabelRules(did), next)
        return next
      }
    },
  })
}

export function usePersonalizedReplySort(items: ThreadItem[], sort: string) {
  const {hasSession, currentAccount} = useSession()
  const pdsClient = usePdsClient()
  const store = useForYouStore()
  const {rulesByKey} = useReplyLabelRules()

  const enabled = store.enabled && store.personalizedReplySortEnabled
  const weights = store.replySortWeights
  const shouldFetch = hasSession && enabled && sort === 'top'
  const shouldApplyDemote =
    hasSession && store.enabled && sort === 'top' && rulesByKey.size > 0

  const [metaByUri, setMetaByUri] = useState<Map<
    string,
    ForYouRankedReply
  > | null>(null)
  const [dislikedUris, setDislikedUris] = useState<Set<string>>(() => new Set())
  const dislikedRef = useRef(dislikedUris)
  dislikedRef.current = dislikedUris
  const [revealedUris, setRevealedUris] = useState<Set<string>>(() => new Set())

  const {anchorUri, anchorAuthorDid, replyInputs, requestKey} = useMemo(() => {
    let rootUri = ''
    let rootAuthorDid = ''
    const replies: ForYouReplyInput[] = []
    for (const item of items) {
      if (item.type !== 'threadPost') continue
      if (item.ui.isAnchor || item.depth === 0) {
        rootUri = item.uri
        rootAuthorDid = item.value.post.author.did
      } else if (item.depth >= 1) {
        const rawTs = item.value.post.record.createdAt || item.value.post.indexedAt
        const parsedMs = rawTs ? Date.parse(rawTs) : Number.NaN
        replies.push({
          uri: item.uri,
          author_did: item.value.post.author.did,
          like_count: item.value.post.likeCount || 0,
          created_at: Number.isFinite(parsedMs)
            ? Math.floor(parsedMs / 1000)
            : undefined,
        })
      }
    }
    const key =
      rootUri && replies.length >= 1
        ? `${currentAccount?.did ?? ''}|${rootUri}|${replies.map(r => r.uri).join(',')}`
        : ''
    return {
      anchorUri: rootUri,
      anchorAuthorDid: rootAuthorDid,
      replyInputs: replies.slice(0, 500),
      requestKey: key,
    }
  }, [items, currentAccount?.did])

  useEffect(() => {
    if (!shouldFetch || !requestKey) {
      setMetaByUri(null)
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      cancelled = true
    }, 4000)

    fySortReplies(pdsClient, {
      root_uri: anchorUri,
      root_author_did: anchorAuthorDid,
      replies: replyInputs,
    })
      .then(res => {
        clearTimeout(timer)
        if (cancelled) return
        if (!res.model_ready || !res.viewer_in_model || !res.results?.length) {
          setMetaByUri(null)
          return
        }
        const nextMeta = new Map<string, ForYouRankedReply>()
        const nextDisliked = new Set<string>()
        for (const r of res.results) {
          if (!r.uri) continue
          nextMeta.set(r.uri, r)
          if (r.disliked) nextDisliked.add(r.uri)
        }
        setMetaByUri(nextMeta.size > 0 ? nextMeta : null)
        setDislikedUris(nextDisliked)
      })
      .catch(() => {
        clearTimeout(timer)
        if (!cancelled) setMetaByUri(null)
      })

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [shouldFetch, requestKey, pdsClient, anchorUri, anchorAuthorDid, replyInputs])

  useEffect(() => {
    setRevealedUris(new Set())
  }, [anchorUri])

  const onToggleDislike = useCallback(
    (uri: string, authorDid: string) => {
      if (!hasSession) return
      const nextDisliked = !dislikedRef.current.has(uri)
      setDislikedUris(prev => {
        const next = new Set(prev)
        if (nextDisliked) next.add(uri)
        else next.delete(uri)
        dislikedRef.current = next
        return next
      })
      fyDislikeReply(pdsClient, {
        uri,
        author_did: authorDid,
        action: nextDisliked ? 'dislike' : 'undislike',
      }).catch(() => {
        setDislikedUris(prev => {
          const next = new Set(prev)
          if (nextDisliked) next.delete(uri)
          else next.add(uri)
          dislikedRef.current = next
          return next
        })
      })
    },
    [hasSession, pdsClient],
  )

  const scoresByUri = useMemo(() => {
    if (!metaByUri || metaByUri.size === 0) return null
    const map = new Map<string, number>()
    for (const [uri, ranked] of metaByUri.entries()) {
      const score = computeReplyCustomScore(ranked, weights)
      if (score !== null) map.set(uri, score)
    }
    return map.size > 0 ? map : null
  }, [metaByUri, weights])

  const demotedUris = useMemo(() => {
    const set = new Set<string>()
    if (!shouldApplyDemote) return set
    for (const item of items) {
      if (item.type !== 'threadPost' || item.depth < 1) continue
      if (getDemotedReplyRulesForPost(item.value.post, rulesByKey).length > 0) {
        set.add(item.uri)
      }
    }
    return set
  }, [shouldApplyDemote, items, rulesByKey])

  const sortedItems = useMemo(() => {
    if (!shouldFetch && !shouldApplyDemote) return items
    return sortThreadReplyGroups({
      items,
      getMeta: item => ({
        type: item.type,
        uri: 'uri' in item ? item.uri : undefined,
        depth: 'depth' in item ? item.depth : undefined,
        authorDid:
          item.type === 'threadPost' ? item.value.post.author.did : undefined,
      }),
      scoresByUri,
      metaByUri,
      revealedUris,
      rootAuthorDid: anchorAuthorDid || undefined,
      demotedUris,
      applyPersonalizedOrder: shouldFetch,
    }).sortedItems
  }, [
    shouldFetch,
    shouldApplyDemote,
    items,
    scoresByUri,
    metaByUri,
    revealedUris,
    anchorAuthorDid,
    demotedUris,
  ])

  const contextValue = useMemo<ForYouReplySortContextValue>(
    () => ({
      dislikedUris,
      onToggleDislike: hasSession ? onToggleDislike : undefined,
      metaByUri,
    }),
    [dislikedUris, hasSession, onToggleDislike, metaByUri],
  )

  return {
    items: sortedItems,
    contextValue,
    isActive: shouldFetch && metaByUri !== null,
  }
}
