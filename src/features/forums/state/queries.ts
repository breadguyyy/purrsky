import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {usePdsClient, useSession} from '#/state/session'
import {
  castForumVote,
  createForumComment,
  createForumPost,
  fetchViewerCommunityVotes,
  type ForumVoteDirection,
} from '../api/write'
import {getForumProvider} from '../providers/registry'
import {
  type ForumCommentSort,
  type ForumCommunity,
  type ForumPost,
  type ForumSort,
} from '../types'

type ForumPostPage = {
  posts: ForumPost[]
  community?: ForumCommunity
  cursor?: string
}

const STALE_COMMUNITIES_MS = 5 * 60_000
const STALE_POSTS_MS = 60_000
const STALE_THREAD_MS = 30_000

export const forumKeys = {
  all: ['forums'] as const,
  viewerVotes: (did: string, communityDid: string) =>
    [...forumKeys.all, 'viewerVotes', did, communityDid] as const,
  communities: (providerId: string, host?: string, nsfw?: boolean) =>
    [...forumKeys.all, 'communities', providerId, host ?? '', !!nsfw] as const,
  posts: (
    providerId: string,
    host: string | undefined,
    communities: readonly string[] | undefined,
    topic: string | undefined,
    sort: ForumSort,
    nsfw: boolean,
  ) =>
    [
      ...forumKeys.all,
      'posts',
      providerId,
      host ?? '',
      communities?.slice().sort().join(',') ?? '*',
      topic ?? '',
      sort,
      nsfw,
    ] as const,
  resolvedUri: (
    providerId: string,
    host: string | undefined,
    community: string,
    author: string,
    rkey: string,
  ) =>
    [
      ...forumKeys.all,
      'resolvePostUri',
      providerId,
      host ?? '',
      community,
      author,
      rkey,
    ] as const,
  thread: (
    providerId: string,
    host: string | undefined,
    postUri: string | undefined,
    sort: ForumCommentSort,
  ) =>
    [...forumKeys.all, 'thread', providerId, host ?? '', postUri ?? '', sort] as const,
}

export function useForumCommunitiesQuery({
  providerId,
  host,
  nsfw = false,
  enabled = true,
}: {
  providerId: string
  host?: string
  nsfw?: boolean
  enabled?: boolean
}) {
  const provider = getForumProvider(providerId, host)
  return useQuery({
    queryKey: forumKeys.communities(providerId, host, nsfw),
    enabled: enabled && Boolean(provider),
    staleTime: STALE_COMMUNITIES_MS,
    queryFn: async ({signal}) => {
      if (!provider) {
        throw new Error(`Unknown forum provider "${providerId}"`)
      }
      return provider.listCommunities({host, limit: 50, nsfw, signal})
    },
  })
}

export function useForumPostsInfiniteQuery({
  providerId,
  host,
  communities,
  topic,
  sort = 'hot',
  nsfw = false,
  limit = 30,
  enabled = true,
}: {
  providerId: string
  host?: string
  communities?: string[]
  topic?: string
  sort?: ForumSort
  nsfw?: boolean
  limit?: number
  enabled?: boolean
}) {
  const provider = getForumProvider(providerId, host)
  return useInfiniteQuery<
    ForumPostPage,
    Error,
    InfiniteData<ForumPostPage>,
    ReturnType<typeof forumKeys.posts>,
    string | undefined
  >({
    queryKey: forumKeys.posts(
      providerId,
      host,
      communities,
      topic,
      sort,
      nsfw,
    ),
    enabled: enabled && Boolean(provider),
    staleTime: STALE_POSTS_MS,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: lastPage => lastPage.cursor,
    queryFn: async ({pageParam, signal}) => {
      if (!provider) {
        throw new Error(`Unknown forum provider "${providerId}"`)
      }
      return provider.listPosts({
        host,
        communities,
        topic,
        sort,
        limit,
        cursor: pageParam,
        nsfw,
        signal,
      })
    },
  })
}

export function useForumThreadQuery({
  providerId,
  host,
  postUri,
  sort = 'best',
  enabled = true,
}: {
  providerId: string
  host?: string
  postUri: string | undefined
  sort?: ForumCommentSort
  enabled?: boolean
}) {
  const provider = getForumProvider(providerId, host)
  return useQuery({
    queryKey: forumKeys.thread(providerId, host, postUri, sort),
    enabled: enabled && Boolean(provider) && Boolean(postUri),
    staleTime: STALE_THREAD_MS,
    queryFn: async ({signal}) => {
      if (!provider || !postUri) {
        throw new Error('Forum post unavailable')
      }
      return provider.getThread({
        host,
        postUri,
        sort,
        limit: 200,
        signal,
      })
    },
  })
}

export function useForumThreadByRefQuery({
  providerId,
  host,
  community,
  author,
  rkey,
  postUri,
  sort = 'best',
  enabled = true,
}: {
  providerId: string
  host?: string
  community: string
  author: string
  rkey: string
  postUri?: string
  sort?: ForumCommentSort
  enabled?: boolean
}) {
  const provider = getForumProvider(providerId, host)
  const resolvedUriQuery = useQuery({
    queryKey: forumKeys.resolvedUri(providerId, host, community, author, rkey),
    enabled: enabled && Boolean(provider) && !postUri,
    staleTime: Infinity,
    queryFn: async ({signal}) => {
      if (!provider) {
        throw new Error(`Unknown forum provider "${providerId}"`)
      }
      return provider.resolvePostUri({host, community, author, rkey, signal})
    },
  })

  const effectivePostUri = postUri ?? resolvedUriQuery.data
  const threadQuery = useForumThreadQuery({
    providerId,
    host,
    postUri: effectivePostUri,
    sort,
    enabled: enabled && Boolean(effectivePostUri),
  })

  return {
    postUri: effectivePostUri,
    data: threadQuery.data,
    isLoading:
      !effectivePostUri && resolvedUriQuery.isLoading
        ? true
        : threadQuery.isLoading,
    isError: resolvedUriQuery.isError || threadQuery.isError,
    error: resolvedUriQuery.error ?? threadQuery.error,
    isRefetching: threadQuery.isRefetching,
    refetch: async () => {
      if (!effectivePostUri) {
        await resolvedUriQuery.refetch()
      }
      return threadQuery.refetch()
    },
  }
}

export function useForumViewerVotesQuery(communityDid: string | undefined) {
  const pdsClient = usePdsClient()
  const {currentAccount, hasSession} = useSession()
  const did = currentAccount?.did ?? ''

  return useQuery<Record<string, ForumVoteDirection>>({
    queryKey: forumKeys.viewerVotes(did, communityDid ?? ''),
    enabled: hasSession && Boolean(did) && Boolean(communityDid),
    staleTime: 60_000,
    queryFn: () => fetchViewerCommunityVotes(pdsClient, communityDid!),
  })
}

export function useForumVoteMutation(communityDid: string | undefined) {
  const pdsClient = usePdsClient()
  const {currentAccount} = useSession()
  const queryClient = useQueryClient()
  const did = currentAccount?.did ?? ''

  return useMutation({
    mutationFn: (input: {
      subjectUri: string
      subjectCid: string
      direction: ForumVoteDirection | null
    }) => {
      if (!communityDid) throw new Error('Community unavailable')
      return castForumVote(pdsClient, {communityDid, ...input})
    },
    onMutate: async input => {
      if (!did || !communityDid) return {prev: undefined}
      const key = forumKeys.viewerVotes(did, communityDid)
      await queryClient.cancelQueries({queryKey: key})
      const prev = queryClient.getQueryData<Record<string, ForumVoteDirection>>(
        key,
      )
      queryClient.setQueryData<Record<string, ForumVoteDirection>>(key, old => {
        const next = {...(old ?? {})}
        if (input.direction === null) delete next[input.subjectUri]
        else next[input.subjectUri] = input.direction
        return next
      })
      return {prev}
    },
    onError: (_err, _input, ctx) => {
      if (!did || !communityDid || !ctx) return
      queryClient.setQueryData(
        forumKeys.viewerVotes(did, communityDid),
        ctx.prev,
      )
    },
    onSettled: () => {
      if (did && communityDid) {
        void queryClient.invalidateQueries({
          queryKey: forumKeys.viewerVotes(did, communityDid),
        })
      }
      void queryClient.invalidateQueries({queryKey: forumKeys.all})
    },
  })
}

export function useCreateForumCommentMutation(
  communityDid: string | undefined,
) {
  const pdsClient = usePdsClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      rootUri: string
      rootCid: string
      parentUri: string
      parentCid: string
      text: string
    }) => {
      if (!communityDid) throw new Error('Community unavailable')
      return createForumComment(pdsClient, {communityDid, ...input})
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({queryKey: forumKeys.all})
    },
  })
}

export function useCreateForumPostMutation(communityDid: string | undefined) {
  const pdsClient = usePdsClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      title: string
      text?: string
      topic?: string
      linkUrl?: string
      article?: {
        articleUri: string
        articleCid: string
        uri: string
        title: string
        description?: string
      }
    }) => {
      if (!communityDid) throw new Error('Community unavailable')
      return createForumPost(pdsClient, {communityDid, ...input})
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({queryKey: forumKeys.all})
    },
  })
}
