import {type Did} from '@atproto/api'
import {type Client} from '@atproto/lex'
import {type AtIdentifierString} from '@atproto/syntax'

import {resolvePdsServiceUrl} from '#/state/queries/resolve-identity'
import {app} from '#/lexicons'
import {
  FORYOU_CLIENT_HEADER,
  FORYOU_PREFS_SPACE_KEY,
  FORYOU_PREFS_SPACE_TYPE,
  FORYOU_PROXY_SERVICE,
  FORYOU_REPLY_LABEL_RULE_COLLECTION,
  makePrefsSpaceRef,
  makeReplyLabelRuleRkey,
  PERSONAL_SPACE_POLICY_TYPE,
  resolveAtmosphereTarget,
} from './pure'
import {
  type ForYouAtmosphereSkeletonItem,
  type ForYouAtmosphereSkeletonResponse,
  type ForYouDislikeReplyRequest,
  type ForYouDislikeReplyResponse,
  type ForYouExplainResponse,
  type ForYouGenerateAltTextRequest,
  type ForYouGenerateAltTextResponse,
  type ForYouIgnoreLikeResponse,
  type ForYouMuteAuthorResponse,
  type ForYouPostContextResponse,
  type ForYouSortRepliesRequest,
  type ForYouSortRepliesResponse,
  type ForYouStatsResponse,
  type ForYouTranslatePostRequest,
  type ForYouTranslatePostResponse,
  type HydratedAtmosphereRecord,
  type ReplyLabelRule,
} from './types'

export class ForYouApiError extends Error {
  status: number
  code: string
  subscribeUrl?: string

  constructor(
    status: number,
    code: string,
    message: string,
    subscribeUrl?: string,
  ) {
    super(message)
    this.name = 'ForYouApiError'
    this.status = status
    this.code = code
    this.subscribeUrl = subscribeUrl
  }
}

export class SpaceXrpcError extends Error {
  status: number
  error: string

  constructor(status: number, error: string, message: string) {
    super(message)
    this.name = 'SpaceXrpcError'
    this.status = status
    this.error = error
  }
}

async function parseForYouError(res: Response): Promise<ForYouApiError> {
  let body: {error?: string; message?: string; subscribe_url?: string} | null =
    null
  try {
    body = (await res.json()) as {
      error?: string
      message?: string
      subscribe_url?: string
    }
  } catch {
    body = null
  }
  const code = body?.error || `HTTP_${res.status}`
  const message =
    body?.message ||
    (res.status === 503
      ? 'The For You server is busy right now. Please try again in a moment.'
      : `For You request failed (${res.status}).`)
  return new ForYouApiError(res.status, code, message, body?.subscribe_url)
}

async function parseSpaceError(res: Response): Promise<SpaceXrpcError> {
  let body: {error?: string; message?: string} | null = null
  try {
    body = (await res.json()) as {error?: string; message?: string}
  } catch {
    body = null
  }
  const error = body?.error || `HTTP_${res.status}`
  const message = body?.message || `Space request failed (${res.status}).`
  return new SpaceXrpcError(res.status, error, message)
}

function isSpaceNotFoundError(err: SpaceXrpcError): boolean {
  return (
    err.error === 'SpaceNotFound' ||
    err.error === 'NotFound' ||
    err.status === 404
  )
}

export function formatSpaceSyncNote(err: unknown): string {
  if (err instanceof SpaceXrpcError) {
    if (
      err.status === 401 ||
      err.status === 403 ||
      err.error === 'AuthRequired' ||
      err.error === 'InvalidScope' ||
      err.error === 'Forbidden'
    ) {
      return 'Saved locally (app-password sessions cannot access PDS Spaces)'
    }
  }
  return 'Saved locally (your PDS does not support Spaces yet)'
}

export async function fyProxyGet<T>(
  pdsClient: Client,
  nsid: string,
  params?: Record<string, string | number | undefined>,
): Promise<T> {
  const search = new URLSearchParams()
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') {
        search.set(key, String(value))
      }
    }
  }
  const qs = search.toString()
  const path: `/${string}` = `/xrpc/${nsid}${qs ? `?${qs}` : ''}`
  const res = await pdsClient.agent.fetchHandler(path, {
    method: 'GET',
    headers: {
      accept: 'application/json',
      'atproto-proxy': FORYOU_PROXY_SERVICE,
      'x-foryou-client': FORYOU_CLIENT_HEADER,
    },
  })
  if (!res.ok) throw await parseForYouError(res)
  return (await res.json()) as T
}

export async function fyProxyPost<T>(
  pdsClient: Client,
  nsid: string,
  body: unknown,
): Promise<T> {
  const res = await pdsClient.agent.fetchHandler(`/xrpc/${nsid}`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'atproto-proxy': FORYOU_PROXY_SERVICE,
      'x-foryou-client': FORYOU_CLIENT_HEADER,
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await parseForYouError(res)
  return (await res.json()) as T
}

export async function fyExplainPost(
  pdsClient: Client,
  post: string,
): Promise<ForYouExplainResponse> {
  return fyProxyGet<ForYouExplainResponse>(
    pdsClient,
    'club.foryou.feed.explain',
    {post},
  )
}

export async function fyPostContext(
  pdsClient: Client,
  post: string,
  limit = 20,
): Promise<ForYouPostContextResponse> {
  return fyProxyGet<ForYouPostContextResponse>(
    pdsClient,
    'club.foryou.getPostContext',
    {post, limit},
  )
}

export async function fyGetStats(
  pdsClient: Client,
  days = 30,
): Promise<ForYouStatsResponse> {
  return fyProxyGet<ForYouStatsResponse>(pdsClient, 'club.foryou.getStats', {
    days,
  })
}

export async function fyAtmosphereFeed(
  pdsClient: Client,
  opts: {
    nsid?: string
    seeds?: string
    limit?: number
    cursor?: string
  },
): Promise<ForYouAtmosphereSkeletonResponse> {
  return fyProxyGet<ForYouAtmosphereSkeletonResponse>(
    pdsClient,
    'club.foryou.feed.getFeedSkeleton',
    {
      nsid: opts.nsid,
      seeds: opts.seeds,
      limit: opts.limit ?? 30,
      cursor: opts.cursor,
    },
  )
}

export async function fyMuteAuthor(
  pdsClient: Client,
  author: string,
  muted: boolean,
): Promise<ForYouMuteAuthorResponse> {
  return fyProxyPost<ForYouMuteAuthorResponse>(
    pdsClient,
    'club.foryou.muteAuthor',
    {author, muted},
  )
}

export async function fyIgnoreLike(
  pdsClient: Client,
  post: string,
): Promise<ForYouIgnoreLikeResponse> {
  return fyProxyPost<ForYouIgnoreLikeResponse>(
    pdsClient,
    'club.foryou.ignoreLike',
    {post},
  )
}

export async function fySortReplies(
  pdsClient: Client,
  body: ForYouSortRepliesRequest,
): Promise<ForYouSortRepliesResponse> {
  return fyProxyPost<ForYouSortRepliesResponse>(
    pdsClient,
    'club.foryou.sortReplies',
    body,
  )
}

export async function fyDislikeReply(
  pdsClient: Client,
  body: ForYouDislikeReplyRequest,
): Promise<ForYouDislikeReplyResponse> {
  return fyProxyPost<ForYouDislikeReplyResponse>(
    pdsClient,
    'club.foryou.dislikeReply',
    body,
  )
}

export async function fyTranslatePost(
  pdsClient: Client,
  body: ForYouTranslatePostRequest,
): Promise<ForYouTranslatePostResponse> {
  return fyProxyPost<ForYouTranslatePostResponse>(
    pdsClient,
    'club.foryou.translatePost',
    body,
  )
}

export async function fyGenerateAltText(
  pdsClient: Client,
  body: ForYouGenerateAltTextRequest,
): Promise<ForYouGenerateAltTextResponse> {
  return fyProxyPost<ForYouGenerateAltTextResponse>(
    pdsClient,
    'club.foryou.generateAltText',
    body,
  )
}

async function createPrefsSpace(pdsClient: Client): Promise<void> {
  const res = await pdsClient.agent.fetchHandler(
    '/xrpc/com.atproto.space.createSpace',
    {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        spaceType: FORYOU_PREFS_SPACE_TYPE,
        skey: FORYOU_PREFS_SPACE_KEY,
        policy: {$type: PERSONAL_SPACE_POLICY_TYPE},
      }),
    },
  )
  if (!res.ok) {
    const err = await parseSpaceError(res)
    if (err.error === 'SpaceAlreadyExists') return
    throw err
  }
}

export async function listSpaceReplyLabelRules(
  pdsClient: Client,
  did: string,
): Promise<ReplyLabelRule[] | 'space-not-found'> {
  const space = makePrefsSpaceRef(did)
  const rules: ReplyLabelRule[] = []
  let cursor: string | undefined

  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({
      space,
      repo: did,
      collection: FORYOU_REPLY_LABEL_RULE_COLLECTION,
      limit: '100',
    })
    if (cursor) params.set('cursor', cursor)

    const res = await pdsClient.agent.fetchHandler(
      `/xrpc/com.atproto.space.listRecords?${params.toString()}`,
      {
        method: 'GET',
        headers: {accept: 'application/json'},
      },
    )
    if (!res.ok) {
      const err = await parseSpaceError(res)
      if (isSpaceNotFoundError(err)) return 'space-not-found'
      throw err
    }

    const data = (await res.json()) as {
      cursor?: string
      records?: Array<{rkey?: string; value?: Record<string, unknown>}>
    }
    for (const rec of data.records ?? []) {
      const v = rec.value
      if (
        !v ||
        typeof v.label !== 'string' ||
        v.label.length === 0 ||
        v.action !== 'demote'
      ) {
        continue
      }
      const labelerDid =
        typeof v.labelerDid === 'string' && v.labelerDid.length > 0
          ? v.labelerDid
          : undefined
      rules.push({
        rkey:
          typeof rec.rkey === 'string' && rec.rkey.length > 0
            ? rec.rkey
            : makeReplyLabelRuleRkey(labelerDid, v.label),
        labelerDid,
        label: v.label,
        action: 'demote',
        labelName: typeof v.labelName === 'string' ? v.labelName : undefined,
        labelerName:
          typeof v.labelerName === 'string' ? v.labelerName : undefined,
        createdAt:
          typeof v.createdAt === 'string'
            ? v.createdAt
            : new Date().toISOString(),
      })
    }

    if (!data.cursor) break
    cursor = data.cursor
  }

  return rules
}

export async function putSpaceReplyLabelRule(
  pdsClient: Client,
  did: string,
  rule: ReplyLabelRule,
): Promise<void> {
  const space = makePrefsSpaceRef(did)
  const record: Record<string, unknown> = {
    $type: FORYOU_REPLY_LABEL_RULE_COLLECTION,
    label: rule.label,
    action: rule.action,
    createdAt: rule.createdAt,
  }
  if (rule.labelerDid) record.labelerDid = rule.labelerDid
  if (rule.labelName) record.labelName = rule.labelName
  if (rule.labelerName) record.labelerName = rule.labelerName

  const send = () =>
    pdsClient.agent.fetchHandler('/xrpc/com.atproto.space.putRecord', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        space,
        repo: did,
        collection: FORYOU_REPLY_LABEL_RULE_COLLECTION,
        rkey: rule.rkey,
        validate: false,
        record,
      }),
    })

  let res = await send()
  if (!res.ok) {
    const err = await parseSpaceError(res)
    if (isSpaceNotFoundError(err)) {
      await createPrefsSpace(pdsClient)
      res = await send()
      if (!res.ok) throw await parseSpaceError(res)
      return
    }
    throw err
  }
}

export async function deleteSpaceReplyLabelRule(
  pdsClient: Client,
  did: string,
  rkey: string,
): Promise<void> {
  const res = await pdsClient.agent.fetchHandler(
    '/xrpc/com.atproto.space.deleteRecord',
    {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        space: makePrefsSpaceRef(did),
        repo: did,
        collection: FORYOU_REPLY_LABEL_RULE_COLLECTION,
        rkey,
      }),
    },
  )
  if (!res.ok) {
    const err = await parseSpaceError(res)
    if (isSpaceNotFoundError(err)) return
    throw err
  }
}

function parseAtUriParts(
  uri: string,
): {did: string; collection: string; rkey: string} | undefined {
  if (typeof uri !== 'string' || !uri.startsWith('at://')) return undefined
  const parts = uri.slice('at://'.length).split('/')
  if (parts.length !== 3) return undefined
  const [did, collection, rkey] = parts
  if (!did || !collection || !rkey) return undefined
  return {did, collection, rkey}
}

function pickRecordTitle(
  collection: string,
  value: Record<string, unknown> | undefined,
): string | undefined {
  if (!value) return undefined
  for (const key of ['title', 'name', 'trackName', 'subject']) {
    const v = value[key]
    if (typeof v === 'string' && v.trim().length > 0) return v.trim()
  }
  if (collection === 'network.cosmik.card') {
    const content = value.content as Record<string, unknown> | undefined
    const meta = content?.metadata as Record<string, unknown> | undefined
    if (typeof meta?.title === 'string' && meta.title.trim()) {
      return meta.title.trim()
    }
  }
  return undefined
}

function pickRecordDescription(
  collection: string,
  value: Record<string, unknown> | undefined,
): string | undefined {
  if (!value) return undefined
  for (const key of ['description', 'summary', 'text', 'artists', 'subtitle']) {
    const v = value[key]
    if (typeof v === 'string' && v.trim().length > 0) return v.trim()
    if (
      key === 'artists' &&
      Array.isArray(v) &&
      v.length > 0 &&
      typeof v[0] === 'object' &&
      v[0] !== null
    ) {
      const names = v
        .map(a => (a as {artistName?: string}).artistName)
        .filter((n): n is string => typeof n === 'string' && n.length > 0)
      if (names.length > 0) return names.join(', ')
    }
  }
  if (collection === 'network.cosmik.card') {
    const content = value.content as Record<string, unknown> | undefined
    const meta = content?.metadata as Record<string, unknown> | undefined
    if (typeof meta?.description === 'string' && meta.description.trim()) {
      return meta.description.trim()
    }
  }
  return undefined
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let nextIdx = 0
  const workers = Array.from(
    {length: Math.min(concurrency, items.length)},
    async () => {
      while (true) {
        const idx = nextIdx++
        if (idx >= items.length) break
        results[idx] = await fn(items[idx])
      }
    },
  )
  await Promise.all(workers)
  return results
}

export async function hydrateAtmosphereRecords(
  items: ForYouAtmosphereSkeletonItem[],
  appviewClient: Client,
): Promise<HydratedAtmosphereRecord[]> {
  const parsedItems = items
    .map(item => ({item, parts: parseAtUriParts(item.record)}))
    .filter(
      (
        entry,
      ): entry is {
        item: ForYouAtmosphereSkeletonItem
        parts: {did: string; collection: string; rkey: string}
      } => Boolean(entry.parts),
    )

  if (parsedItems.length === 0) return []

  const uniqueDids = Array.from(new Set(parsedItems.map(e => e.parts.did)))
  const profilesByDid = new Map<
    string,
    {handle?: string; displayName?: string; avatar?: string}
  >()
  for (let i = 0; i < uniqueDids.length; i += 25) {
    const chunk = uniqueDids.slice(i, i + 25)
    try {
      const res = await appviewClient.call(app.bsky.actor.getProfiles, {
        actors: chunk as AtIdentifierString[],
      })
      for (const p of res.profiles) {
        profilesByDid.set(p.did, {
          handle: p.handle,
          displayName: p.displayName,
          avatar: p.avatar,
        })
      }
    } catch {
      // Fall back to bare DIDs when profile batch fails.
    }
  }

  const pdsCache = new Map<string, Promise<string | undefined>>()
  const getPds = (did: string) => {
    let p = pdsCache.get(did)
    if (!p) {
      p = resolvePdsServiceUrl(did as Did)
        .then(url => url?.replace(/\/+$/, ''))
        .catch(() => undefined)
      pdsCache.set(did, p)
    }
    return p
  }

  return runWithConcurrency(parsedItems, 6, async ({item, parts}) => {
    const profile = profilesByDid.get(parts.did)
    let value: Record<string, unknown> | undefined
    try {
      const pds = await getPds(parts.did)
      if (pds) {
        const params = new URLSearchParams({
          repo: parts.did,
          collection: parts.collection,
          rkey: parts.rkey,
        })
        const res = await fetch(
          `${pds}/xrpc/com.atproto.repo.getRecord?${params.toString()}`,
          {headers: {accept: 'application/json'}},
        )
        if (res.ok) {
          const json = (await res.json()) as {value?: Record<string, unknown>}
          value = json.value
        }
      }
    } catch {
      value = undefined
    }

    const createdAt =
      typeof value?.createdAt === 'string'
        ? value.createdAt
        : typeof value?.publishedAt === 'string'
          ? value.publishedAt
          : undefined

    return {
      uri: item.record,
      did: parts.did,
      collection: parts.collection,
      rkey: parts.rkey,
      feedContext: item.feedContext,
      authorHandle: profile?.handle,
      authorDisplayName: profile?.displayName,
      authorAvatar: profile?.avatar,
      title: pickRecordTitle(parts.collection, value),
      description: pickRecordDescription(parts.collection, value),
      createdAt,
      target: resolveAtmosphereTarget(item.record, value, profile?.handle),
    }
  })
}
