import {useEffect} from 'react'
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query'

import {usePdsClient, useSession} from '#/state/session'
import {onAtmosphereLikeMutation} from '#/components/atmosphere/LikeButton/useAtmosphereLike'
import {
  createStandardPublication,
  fetchRepoDocuments,
  fetchRepoPublications,
  fetchStandardDocument,
  fetchUserRecommendations,
  fetchUserSubscriptions,
  publishStandardDocument,
  toggleDocumentRecommendation,
  togglePublicationSubscription,
} from '../api'
import {type StandardDocument, type StandardPublication} from '../types'
import {parseAtRecordUri} from '../url'

const MAX_SUBSCRIBED_AUTHORS = 15

export const articleKeys = {
  all: ['articles'] as const,
  document: (did: string, rkey: string) =>
    [...articleKeys.all, 'document', did, rkey] as const,
  repoPublications: (did: string) =>
    [...articleKeys.all, 'publications', did] as const,
  repoDocuments: (did: string) =>
    [...articleKeys.all, 'documents', did] as const,
  profile: (did: string) => [...articleKeys.all, 'profile', did] as const,
  subscriptions: (did: string) =>
    [...articleKeys.all, 'subscriptions', did] as const,
  recommendations: (did: string) =>
    [...articleKeys.all, 'recommendations', did] as const,
  subscribedFeed: (did: string, subKey: string) =>
    [...articleKeys.all, 'subscribedFeed', did, subKey] as const,
}

export function useStandardDocumentQuery({
  did,
  rkey,
  enabled = true,
}: {
  did: string
  rkey: string
  enabled?: boolean
}) {
  return useQuery({
    queryKey: articleKeys.document(did, rkey),
    enabled: enabled && Boolean(did) && Boolean(rkey),
    staleTime: 60_000,
    queryFn: ({signal}) => fetchStandardDocument(did, rkey, signal),
  })
}

export function useMyPublicationsQuery() {
  const {currentAccount} = useSession()
  const did = currentAccount?.did
  return useQuery({
    queryKey: articleKeys.repoPublications(did ?? ''),
    enabled: Boolean(did),
    staleTime: 60_000,
    queryFn: ({signal}) => fetchRepoPublications(did!, signal),
  })
}

export function useMyDocumentsQuery() {
  const {currentAccount} = useSession()
  const did = currentAccount?.did
  return useQuery({
    queryKey: articleKeys.repoDocuments(did ?? ''),
    enabled: Boolean(did),
    staleTime: 60_000,
    queryFn: ({signal}) => fetchRepoDocuments(did!, 50, signal),
  })
}

export function useMySubscriptionsQuery() {
  const {currentAccount} = useSession()
  const did = currentAccount?.did
  return useQuery({
    queryKey: articleKeys.subscriptions(did ?? ''),
    enabled: Boolean(did),
    staleTime: 60_000,
    queryFn: ({signal}) => fetchUserSubscriptions(did!, signal),
  })
}

export function useMyRecommendationsQuery() {
  const {currentAccount} = useSession()
  const did = currentAccount?.did
  return useQuery({
    queryKey: articleKeys.recommendations(did ?? ''),
    enabled: Boolean(did),
    staleTime: 60_000,
    queryFn: ({signal}) => fetchUserRecommendations(did!, signal),
  })
}

export function useSubscribedArticlesQuery() {
  const {currentAccount} = useSession()
  const did = currentAccount?.did
  const subsQuery = useMySubscriptionsQuery()
  const subs = subsQuery.data ?? []

  const pubUris = subs.map(s => s.targetUri)
  const subKey = pubUris.slice(0, MAX_SUBSCRIBED_AUTHORS).sort().join(',')

  return useQuery<StandardDocument[]>({
    queryKey: articleKeys.subscribedFeed(did ?? '', subKey),
    enabled: Boolean(did) && subsQuery.isSuccess && pubUris.length > 0,
    staleTime: 2 * 60_000,
    queryFn: async ({signal}) => {
      const targetPubSet = new Set(pubUris)
      const uniqueAuthorDids = Array.from(
        new Set(
          pubUris
            .map(uri => parseAtRecordUri(uri)?.did)
            .filter((d): d is string => Boolean(d)),
        ),
      ).slice(0, MAX_SUBSCRIBED_AUTHORS)

      const batches = await Promise.all(
        uniqueAuthorDids.map(authorDid =>
          fetchRepoDocuments(authorDid, 10, signal).catch(
            () => [] as StandardDocument[],
          ),
        ),
      )

      const docs = batches
        .flat()
        .filter(doc => !doc.site.startsWith('at://') || targetPubSet.has(doc.site))
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      return docs.slice(0, 60)
    },
  })
}

export function useToggleSubscriptionMutation() {
  const pdsClient = usePdsClient()
  const {currentAccount} = useSession()
  const queryClient = useQueryClient()
  const did = currentAccount?.did ?? ''

  return useMutation({
    mutationFn: (input: {publicationUri: string; existingRecordUri?: string}) =>
      togglePublicationSubscription(pdsClient, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: articleKeys.subscriptions(did),
      })
      void queryClient.invalidateQueries({
        queryKey: articleKeys.all,
      })
    },
  })
}

export function useToggleRecommendationMutation() {
  const pdsClient = usePdsClient()
  const {currentAccount} = useSession()
  const queryClient = useQueryClient()
  const did = currentAccount?.did ?? ''

  return useMutation({
    mutationFn: (input: {documentUri: string; existingRecordUri?: string}) =>
      toggleDocumentRecommendation(pdsClient, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: articleKeys.recommendations(did),
      })
    },
  })
}

export function useCreatePublicationMutation() {
  const pdsClient = usePdsClient()
  const {currentAccount} = useSession()
  const queryClient = useQueryClient()
  const did = currentAccount?.did ?? ''

  return useMutation({
    mutationFn: (input: {name: string; url: string; description?: string}) =>
      createStandardPublication(pdsClient, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: articleKeys.repoPublications(did),
      })
    },
  })
}

export function usePublishArticleMutation() {
  const pdsClient = usePdsClient()
  const {currentAccount} = useSession()
  const queryClient = useQueryClient()
  const did = currentAccount?.did ?? ''

  return useMutation({
    mutationFn: (input: Parameters<typeof publishStandardDocument>[1]) =>
      publishStandardDocument(pdsClient, input),
    onSuccess: res => {
      void queryClient.invalidateQueries({
        queryKey: articleKeys.repoDocuments(did),
      })
      const parsed = parseAtRecordUri(res.uri)
      if (parsed) {
        void queryClient.invalidateQueries({
          queryKey: articleKeys.document(parsed.did, parsed.rkey),
        })
      }
    },
  })
}

export function useRepoArticlesQuery({
  did,
  enabled = true,
}: {
  did: string
  enabled?: boolean
}) {
  return useQuery<{
    publications: StandardPublication[]
    documents: StandardDocument[]
  }>({
    queryKey: articleKeys.profile(did),
    enabled: enabled && Boolean(did),
    staleTime: 60_000,
    queryFn: async ({signal}) => {
      const [publications, documents] = await Promise.all([
        fetchRepoPublications(did, signal).catch(
          () => [] as StandardPublication[],
        ),
        fetchRepoDocuments(did, 50, signal).catch(() => [] as StandardDocument[]),
      ])
      return {publications, documents}
    },
  })
}

export function useSyncAtmosphereStandardSiteQueries() {
  const queryClient = useQueryClient()
  const {currentAccount} = useSession()
  const did = currentAccount?.did ?? ''

  useEffect(() => {
    return onAtmosphereLikeMutation(kind => {
      if (!did) return
      if (kind === 'subscribe') {
        void queryClient.invalidateQueries({
          queryKey: articleKeys.subscriptions(did),
        })
        void queryClient.invalidateQueries({queryKey: articleKeys.all})
      } else if (kind === 'recommend') {
        void queryClient.invalidateQueries({
          queryKey: articleKeys.recommendations(did),
        })
      }
    })
  }, [did, queryClient])
}
