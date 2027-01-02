import {type social} from '@colibri-social/lexicons'
import {asSpaceRef, colibri} from '@colibri-social/lib'
import {
  type ApplicationView,
  type BannedActorView,
  type BridgeRegistrationView,
  type CategoryView,
  type ChannelView,
  type CommunityView,
  type Did,
  type GifCategoryView,
  type GifView,
  type InvitationView,
  type MemberView,
  type ModerationView,
  type ProfileView,
  type RoleView,
  type UnreadStatus,
} from '@colibri-social/sdk'
import {type Preferences} from '@colibri-social/sdk/preferences'
import {useInfiniteQuery, useQuery} from '@tanstack/react-query'

import {STALE} from '#/state/queries/index'
import {type ColibriRuntime} from '../runtime/createColibriRuntime'
import {useColibriRuntime} from '../runtime/provider'
import {colibriKeys} from './keys'

type ChannelSummary = social.colibri.beta.channel.defs.ChannelSummary

/** Route params arrive as strings; protocol methods brand the same DID. */
function asDid(value: string): Did {
  return value as Did
}

export type ColibriSpaceLayout = {
  community: CommunityView
  categories: CategoryView[]
  channels: ChannelView[]
  roles: RoleView[]
  members: MemberView[]
  summaries: ChannelSummary[]
  unread: UnreadStatus[]
}

export function useColibriCommunitiesQuery() {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.communities(),
    queryFn: async () => {
      if (!runtime) return []
      const mark = runtime.federation.mark()
      const result = await runtime.client.transport.query(
        colibri.actor.listCommunities.main,
      )
      const communities = runtime.federation.reconcile(
        result.communities,
        result.unavailable,
        mark,
      )
      const routes = new Map<string, string>()
      for (const community of communities) {
        routes.set(
          community.did,
          runtime.client.live.managingApp(community.did),
        )
      }
      runtime.client.live.assign(routes)
      runtime.client.live.refreshSpaces()
      return communities
    },
    enabled: !!runtime,
    staleTime: STALE.MINUTES.ONE,
  })
}

export function colibriSpaceLayoutQueryOptions(
  runtime: ColibriRuntime,
  space: string,
) {
  return {
    queryKey: colibriKeys.spaceLayout(space),
    queryFn: async (): Promise<ColibriSpaceLayout> => {
      const communityDid = asDid(space)
      const [
        community,
        categories,
        channels,
        roles,
        members,
        summaries,
        unread,
      ] = await Promise.all([
        runtime.client.spaces.communities.get(communityDid),
        runtime.client.spaces.categories.list(communityDid),
        runtime.client.spaces.channels.list(communityDid),
        runtime.client.spaces.roles.list(communityDid),
        runtime.client.spaces.members.list(communityDid, {limit: 1000}),
        runtime.client.transport.query(colibri.channel.listSummaries.main, {
          params: {community: space},
        }),
        runtime.client.transport.query(colibri.channel.listUnreadStatus.main, {
          params: {community: space, limit: 100},
        }),
      ])
      return {
        community,
        categories,
        channels,
        roles,
        members: members.items,
        summaries: summaries.summaries,
        unread: unread.statuses,
      }
    },
    // Live events keep it current, and it is a lot to load again.
    staleTime: STALE.MINUTES.FIVE,
  }
}

export function useColibriSpaceLayoutQuery(space: string | undefined) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    ...(runtime && space
      ? colibriSpaceLayoutQueryOptions(runtime, space)
      : {
          queryKey: colibriKeys.spaceLayout(space ?? ''),
          queryFn: (): Promise<ColibriSpaceLayout> => {
            throw new Error('No Colibri Space selected')
          },
        }),
    enabled: !!runtime && !!space,
  })
}

export function useColibriMembersQuery(
  space: string | undefined,
  cursor?: string,
) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.members(space ?? '', cursor),
    queryFn: async () => {
      if (!runtime || !space) throw new Error('No Colibri Space selected')
      return runtime.client.spaces.members.list(asDid(space), {
        limit: 100,
        cursor,
      })
    },
    enabled: !!runtime && !!space,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

export function useColibriThreadsQuery(channel: string | undefined) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.threads(channel ?? ''),
    queryFn: async () => {
      if (!runtime || !channel) return []
      return runtime.client.spaces.threads.list(asSpaceRef(channel))
    },
    enabled: !!runtime && !!channel,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

export function useColibriSpaceThreadsQuery(space: string | undefined) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.spaceThreads(space ?? ''),
    queryFn: async () => {
      if (!runtime || !space) return []
      const listing = await runtime.client.spaces.threads.inSpace(asDid(space))
      return listing.threads
    },
    enabled: !!runtime && !!space,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

export function useColibriThreadQuery(thread: string | undefined) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.thread(thread ?? ''),
    queryFn: async () => {
      if (!runtime || !thread) throw new Error('No Colibri thread selected')
      return runtime.client.spaces.threads.get(asSpaceRef(thread))
    },
    enabled: !!runtime && !!thread,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

export function useColibriNotificationsQuery() {
  const {runtime} = useColibriRuntime()
  return useInfiniteQuery({
    queryKey: colibriKeys.notifications(),
    queryFn: async ({pageParam}) => {
      if (!runtime) throw new Error('Colibri is not connected')
      return runtime.notifications.list({limit: 100, cursor: pageParam})
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.cursor,
    enabled: !!runtime,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

export function useColibriUnreadCountQuery() {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.unreadCount(),
    queryFn: async () => {
      if (!runtime) return 0
      return runtime.notifications.getUnreadCount()
    },
    enabled: !!runtime,
    refetchInterval: 30_000,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

/**
 * Unread state of every channel in every joined Space. The live connection
 * keeps it current, so it only refetches to correct drift.
 */
export function useColibriUnreadChannelsQuery() {
  const {runtime} = useColibriRuntime()
  const spaces =
    useColibriCommunitiesQuery().data?.map(community => community.did) ?? []
  return useQuery({
    queryKey: colibriKeys.unreadChannels(spaces),
    queryFn: async () => {
      if (!runtime) return []
      const results = await Promise.allSettled(
        spaces.map(community =>
          runtime.client.transport.query(
            colibri.channel.listUnreadStatus.main,
            {
              params: {community, limit: 100},
            },
          ),
        ),
      )
      // One unavailable Space shouldn't hide what is unread in the others.
      return results.flatMap(result =>
        result.status === 'fulfilled' ? result.value.statuses : [],
      )
    },
    enabled: !!runtime && spaces.length > 0,
    refetchInterval: STALE.MINUTES.FIVE,
    staleTime: STALE.MINUTES.ONE,
  })
}

export function useColibriPreferencesQuery() {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.preferences(),
    queryFn: async (): Promise<Preferences> => {
      if (!runtime) throw new Error('Colibri is not connected')
      return runtime.preferences.load()
    },
    enabled: !!runtime,
    staleTime: STALE.MINUTES.FIVE,
  })
}

export function useColibriEmojiLibraryQuery() {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.emojiLibrary(),
    queryFn: async () => {
      if (!runtime) throw new Error('Colibri is not connected')
      return runtime.client.emoji.library()
    },
    enabled: !!runtime,
    staleTime: STALE.MINUTES.FIVE,
  })
}

export function useColibriEmojiCatalogQuery(owner: string | undefined) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.emojiCatalog(owner ?? ''),
    queryFn: async () => {
      if (!runtime || !owner) throw new Error('No emoji owner')
      return runtime.client.emoji.list(asDid(owner))
    },
    enabled: !!runtime && !!owner,
    staleTime: STALE.MINUTES.FIVE,
  })
}

export function useColibriGifCategoriesQuery() {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.gifCategories(),
    queryFn: async (): Promise<GifCategoryView[]> => {
      if (!runtime) return []
      return runtime.gifs.categories()
    },
    enabled: !!runtime,
    staleTime: STALE.HOURS.ONE,
  })
}

export function useColibriTrendingGifsQuery(cursor?: string) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.gifTrending(cursor),
    queryFn: async (): Promise<{gifs: GifView[]; cursor?: string}> => {
      if (!runtime) return {gifs: []}
      return runtime.gifs.trending({limit: 50, cursor})
    },
    enabled: !!runtime,
    staleTime: STALE.MINUTES.FIVE,
  })
}

export function useColibriGifSearchQuery(q: string, cursor?: string) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.gifSearch(q, cursor),
    queryFn: async (): Promise<{gifs: GifView[]; cursor?: string}> => {
      if (!runtime) return {gifs: []}
      return runtime.gifs.search({q, limit: 50, cursor})
    },
    enabled: !!runtime && q.trim().length > 0,
    staleTime: STALE.MINUTES.FIVE,
  })
}

export function useColibriInvitesQuery(space: string | undefined) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.invites(space ?? ''),
    queryFn: async (): Promise<InvitationView[]> => {
      if (!runtime || !space) return []
      return runtime.client.spaces.access.invitations(asDid(space))
    },
    enabled: !!runtime && !!space,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

export function useColibriBridgesQuery(space: string | undefined) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.bridges(space ?? ''),
    queryFn: async (): Promise<BridgeRegistrationView[]> => {
      if (!runtime || !space) return []
      return runtime.client.spaces.bridges.list(asDid(space))
    },
    enabled: !!runtime && !!space,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

export function useColibriApplicationsQuery(
  space: string | undefined,
  includeDismissed = false,
) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.applications(space ?? '', includeDismissed),
    queryFn: async (): Promise<ApplicationView[]> => {
      if (!runtime || !space) return []
      return runtime.client.spaces.access.applications({
        community: asDid(space),
        includeDismissed,
      })
    },
    enabled: !!runtime && !!space,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

export function useColibriBansQuery(space: string | undefined) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.bans(space ?? ''),
    queryFn: async (): Promise<BannedActorView[]> => {
      if (!runtime || !space) return []
      return runtime.client.spaces.members.bans(asDid(space))
    },
    enabled: !!runtime && !!space,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

export function useColibriModerationLogQuery(
  space: string | undefined,
  cursor?: string,
) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.moderationLog(space ?? '', cursor),
    queryFn: async (): Promise<{
      entries: ModerationView[]
      cursor?: string
    }> => {
      if (!runtime || !space) return {entries: []}
      return runtime.client.transport.query(
        colibri.community.listModerationLog.main,
        {params: {community: space, cursor, limit: 50}},
      )
    },
    enabled: !!runtime && !!space,
    staleTime: STALE.SECONDS.FIFTEEN,
  })
}

export function useColibriProfileQuery(actor: string | undefined) {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.profile(actor ?? ''),
    queryFn: async (): Promise<ProfileView> => {
      if (!runtime || !actor) throw new Error('No profile selected')
      return runtime.profile.get(actor)
    },
    enabled: !!runtime && !!actor,
    staleTime: STALE.MINUTES.FIVE,
  })
}

export function useColibriViewerQuery() {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.viewer(),
    queryFn: async (): Promise<ProfileView> => {
      if (!runtime) throw new Error('Colibri is not connected')
      return runtime.profile.get(runtime.did)
    },
    enabled: !!runtime,
    staleTime: STALE.MINUTES.ONE,
  })
}

export function useColibriServerQuery() {
  const {runtime} = useColibriRuntime()
  return useQuery({
    queryKey: colibriKeys.server(),
    queryFn: async () => {
      if (!runtime) return {features: [] as string[]}
      return runtime.server.describe()
    },
    enabled: !!runtime,
    staleTime: STALE.MINUTES.FIVE,
  })
}
