import {
  type ForumAuthor,
  type ForumComment,
  type ForumCommentItem,
  type ForumCommentSort,
  type ForumCommunity,
  type ForumEmbed,
  type ForumImage,
  type ForumPost,
  type ForumProvider,
  type ForumSort,
  type ForumTarget,
  type ForumThread,
} from '../types'
import {
  buildRedthSpacePostUri,
  DEFAULT_REDTHAT_ORIGIN,
  DEFAULT_REDTHAT_PROVIDER_ID,
  normalizeForumHost,
  parseForumUrl,
  parseSpacePostUri,
} from '../url'

export const DEFAULT_REDTHAT_HOST = DEFAULT_REDTHAT_ORIGIN

const REDTH_SORTS: readonly ForumSort[] = ['hot', 'new', 'top', 'drama']
const REDTH_COMMENT_SORTS: readonly ForumCommentSort[] = [
  'best',
  'new',
  'top',
  'drama',
]

const PUBLIC_BSKY_API = 'https://public.api.bsky.app'

type UnknownRecord = Record<string, unknown>

function asRecord(value: unknown): UnknownRecord | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function hasRecordSelfLabels(record: UnknownRecord | undefined): boolean {
  const labels = asRecord(record?.labels)
  const values = labels?.values
  return Array.isArray(values) && values.length > 0
}

function normalizeAuthor(raw: unknown): ForumAuthor {
  const obj = asRecord(raw)
  return {
    did: asString(obj?.did) ?? '',
    handle: asString(obj?.handle),
    displayName: asString(obj?.displayName),
    avatar: asString(obj?.avatar),
  }
}

function normalizeImagesEmbed(
  raw: UnknownRecord,
): Extract<ForumEmbed, {kind: 'images'}> | undefined {
  if (!Array.isArray(raw.images)) return undefined
  const images: ForumImage[] = []
  for (const item of raw.images) {
    const obj = asRecord(item)
    const thumb = asString(obj?.thumb)
    const fullsize = asString(obj?.fullsize) ?? thumb
    if (!thumb || !fullsize) continue
    const ratioObj = asRecord(obj?.aspectRatio)
    const width = asNumber(ratioObj?.width, 0)
    const height = asNumber(ratioObj?.height, 0)
    images.push({
      thumb,
      fullsize,
      alt: typeof obj?.alt === 'string' ? obj.alt : '',
      ...(width > 0 && height > 0 ? {aspectRatio: {width, height}} : {}),
    })
  }
  return images.length > 0 ? {kind: 'images', images} : undefined
}

function normalizeEmbed(raw: unknown): ForumEmbed | undefined {
  const obj = asRecord(raw)
  const type = asString(obj?.$type)
  if (!obj || !type) return undefined

  if (type === 'at.redth.forum.defs#imagesView') {
    return normalizeImagesEmbed(obj)
  }

  if (type === 'at.redth.forum.defs#linkView') {
    const uri = asString(obj.uri)
    if (!uri) return undefined
    return {
      kind: 'link',
      uri,
      title: asString(obj.title),
      description: asString(obj.description),
      thumb: asString(obj.thumb),
    }
  }

  if (type === 'at.redth.forum.defs#articleView') {
    const articleUri = asString(obj.article)
    const title = asString(obj.title)
    if (!articleUri || !title) return undefined
    const pubObj = asRecord(obj.publication)
    const pubUri = asString(pubObj?.uri)
    const pubName = asString(pubObj?.name)
    return {
      kind: 'article',
      articleUri,
      uri: asString(obj.uri),
      title,
      description: asString(obj.description),
      cover: asString(obj.cover),
      publication:
        pubUri && pubName
          ? {uri: pubUri, name: pubName, icon: asString(pubObj?.icon)}
          : undefined,
      author: obj.author ? normalizeAuthor(obj.author) : undefined,
    }
  }

  return undefined
}

export function normalizeRedthCommunity(
  raw: unknown,
  providerId: string,
  host: string,
): ForumCommunity {
  const obj = asRecord(raw)
  const did = asString(obj?.did) ?? ''
  const handle = asString(obj?.handle)
  const name = asString(obj?.name) ?? handle ?? did
  const joinVal = asString(obj?.join)
  const join =
    joinVal === 'open' || joinVal === 'approval' || joinVal === 'invite'
      ? joinVal
      : undefined

  const topics: string[] = []
  if (Array.isArray(obj?.topics)) {
    for (const item of obj.topics) {
      if (typeof item === 'string' && item.trim()) {
        topics.push(item.trim())
      } else {
        const topicName = asString(asRecord(item)?.name)
        if (topicName) topics.push(topicName)
      }
    }
  }

  return {
    providerId,
    host,
    did,
    handle,
    name,
    description: asString(obj?.description),
    avatar: asString(obj?.avatar),
    topics,
    join,
    nsfw: obj?.nsfw === true,
    postCount:
      typeof obj?.posts === 'number' && Number.isFinite(obj.posts)
        ? obj.posts
        : undefined,
    memberCount:
      typeof obj?.people === 'number' && Number.isFinite(obj.people)
        ? obj.people
        : undefined,
  }
}

export function normalizeRedthPost(
  raw: unknown,
  providerId: string,
  host: string,
): ForumPost {
  const obj = asRecord(raw)
  const uri = asString(obj?.uri) ?? ''
  const cid = asString(obj?.cid) ?? ''
  const author = normalizeAuthor(obj?.author)
  const communityObj = asRecord(obj?.community)
  const record = asRecord(obj?.record)

  const communityDid = asString(communityObj?.did) ?? ''
  const communityHandle = asString(communityObj?.handle)
  const communityName =
    asString(communityObj?.name) ?? communityHandle ?? communityDid
  const communityAvatar = asString(communityObj?.avatar)

  const ups = asNumber(obj?.ups, 0)
  const downs = asNumber(obj?.downs, 0)
  const commentCount = asNumber(obj?.comments, 0)

  const topics: string[] = []
  if (Array.isArray(record?.topics)) {
    for (const entry of record.topics) {
      if (typeof entry === 'string' && entry.trim() && !topics.includes(entry)) {
        topics.push(entry.trim())
      }
    }
  }
  const primaryTopic = asString(record?.topic)
  if (primaryTopic && !topics.includes(primaryTopic)) {
    topics.unshift(primaryTopic)
  }

  const parsedUri = parseSpacePostUri(uri)
  const communitySegment = communityHandle || communityDid || parsedUri?.communityDid
  const authorSegment = author.did || parsedUri?.authorDid
  const rkeySegment = parsedUri?.rkey
  const webUrl =
    communitySegment && authorSegment && rkeySegment
      ? `${host}/c/${encodeURIComponent(communitySegment)}/${encodeURIComponent(authorSegment)}/${encodeURIComponent(rkeySegment)}`
      : undefined

  return {
    providerId,
    host,
    uri,
    cid,
    communityDid: communityDid || parsedUri?.communityDid || '',
    communityHandle,
    communityName,
    communityAvatar,
    author,
    title: asString(record?.title) ?? '(untitled)',
    text: asString(record?.text),
    facets: Array.isArray(record?.facets) ? record.facets : undefined,
    topics,
    embed: normalizeEmbed(obj?.embed),
    ups,
    downs,
    score: ups - downs,
    commentCount,
    createdAt: asString(record?.createdAt) ?? new Date(0).toISOString(),
    pinned: obj?.pinned === true,
    nsfw: communityObj?.nsfw === true,
    hasSelfLabels: hasRecordSelfLabels(record),
    webUrl,
  }
}

export function normalizeRedthThreadItem(raw: unknown): ForumCommentItem {
  const obj = asRecord(raw)
  const depth = Math.max(0, Math.floor(asNumber(obj?.depth, 0)))
  const commentObj = asRecord(obj?.comment)
  const type = asString(commentObj?.$type)

  if (type === 'at.redth.forum.defs#missingComment') {
    const uri = asString(commentObj?.uri) ?? `missing-${depth}`
    const reasonRaw = asString(commentObj?.reason)
    const reason =
      reasonRaw === 'removed' || reasonRaw === 'deleted' ? reasonRaw : undefined
    return {
      depth,
      uri,
      missing: {uri, reason},
    }
  }

  const uri = asString(commentObj?.uri) ?? `comment-${depth}`
  const cid = asString(commentObj?.cid) ?? ''
  const record = asRecord(commentObj?.record)
  const replyObj = asRecord(record?.reply)
  const parentObj = asRecord(replyObj?.parent)
  const rootObj = asRecord(replyObj?.root)
  const ups = asNumber(commentObj?.ups, 0)
  const downs = asNumber(commentObj?.downs, 0)
  const embedRaw = asRecord(commentObj?.embed)
  const embed =
    embedRaw && asString(embedRaw.$type) === 'at.redth.forum.defs#imagesView'
      ? normalizeImagesEmbed(embedRaw)
      : undefined

  const comment: ForumComment = {
    uri,
    cid,
    author: normalizeAuthor(commentObj?.author),
    text: typeof record?.text === 'string' ? record.text : '',
    facets: Array.isArray(record?.facets) ? record.facets : undefined,
    embed,
    ups,
    downs,
    score: ups - downs,
    createdAt: asString(record?.createdAt) ?? new Date(0).toISOString(),
    parentUri: asString(parentObj?.uri),
    rootUri: asString(rootObj?.uri),
    hasSelfLabels: hasRecordSelfLabels(record),
  }

  return {depth, uri, comment}
}

async function fetchXrpcJson(
  url: URL,
  signal?: AbortSignal,
): Promise<UnknownRecord> {
  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: {Accept: 'application/json'},
    signal,
  })
  const text = await response.text()
  let parsed: UnknownRecord | undefined
  if (text) {
    try {
      parsed = asRecord(JSON.parse(text))
    } catch {
      parsed = undefined
    }
  }
  if (!response.ok) {
    const errorCode = asString(parsed?.error)
    const message =
      asString(parsed?.message) ??
      errorCode ??
      `Request failed with status ${response.status}`
    throw new Error(message)
  }
  return parsed ?? {}
}

async function resolveHandleToDid(
  handle: string,
  signal?: AbortSignal,
): Promise<string> {
  if (handle.startsWith('did:')) return handle
  const url = new URL(`${PUBLIC_BSKY_API}/xrpc/com.atproto.identity.resolveHandle`)
  url.searchParams.set('handle', handle)
  const data = await fetchXrpcJson(url, signal)
  const did = asString(data.did)
  if (!did) {
    throw new Error(`Could not resolve handle "${handle}"`)
  }
  return did
}

export function createAtRedthForumProvider(opts?: {
  id?: string
  label?: string
  defaultHost?: string
}): ForumProvider {
  const id = opts?.id ?? DEFAULT_REDTHAT_PROVIDER_ID
  const label = opts?.label ?? 'redth.at'
  const defaultHost =
    normalizeForumHost(opts?.defaultHost ?? DEFAULT_REDTHAT_HOST) ??
    DEFAULT_REDTHAT_HOST

  const getHost = (hostOverride?: string) =>
    (hostOverride ? normalizeForumHost(hostOverride) : undefined) ?? defaultHost

  return {
    id,
    label,
    defaultHost,
    capabilities: {
      voting: 'updown',
      nestedComments: true,
      topics: true,
      sorts: REDTH_SORTS,
      commentSorts: REDTH_COMMENT_SORTS,
      supportsCommunityDiscovery: true,
      supportsCustomHost: true,
      supportsAuthWrite: false,
    },

    matchesUrl(url: URL): ForumTarget | null {
      const target = parseForumUrl(url.toString(), [
        {providerId: id, host: defaultHost},
      ])
      if (!target || target.providerId !== id) return null
      return target
    },

    buildWebUrl(target: ForumTarget): string | undefined {
      const host = getHost(target.host)
      if (target.kind === 'community') {
        return `${host}/c/${encodeURIComponent(target.community)}`
      }
      return `${host}/c/${encodeURIComponent(target.community)}/${encodeURIComponent(target.author)}/${encodeURIComponent(target.rkey)}`
    },

    async listCommunities(params) {
      const host = getHost(params?.host)
      const url = new URL(`${host}/xrpc/at.redth.forum.listCommunities`)
      if (params?.limit) url.searchParams.set('limit', String(params.limit))
      if (params?.cursor) url.searchParams.set('cursor', params.cursor)
      if (params?.nsfw) url.searchParams.set('nsfw', 'true')

      const data = await fetchXrpcJson(url, params?.signal)
      const rawList = Array.isArray(data.communities) ? data.communities : []
      return {
        communities: rawList.map(item =>
          normalizeRedthCommunity(item, id, host),
        ),
        cursor: asString(data.cursor),
      }
    },

    async listPosts(params) {
      const host = getHost(params.host)
      const url = new URL(`${host}/xrpc/at.redth.forum.listPosts`)
      if (params.sort) url.searchParams.set('sort', params.sort)
      if (params.limit) url.searchParams.set('limit', String(params.limit))
      if (params.cursor) url.searchParams.set('cursor', params.cursor)
      if (params.topic) url.searchParams.set('topic', params.topic)
      if (params.nsfw) url.searchParams.set('nsfw', 'true')
      if (params.communities && params.communities.length > 0) {
        for (const community of params.communities) {
          url.searchParams.append('communities', community)
        }
      }

      const data = await fetchXrpcJson(url, params.signal)
      const rawPosts = Array.isArray(data.posts) ? data.posts : []
      return {
        posts: rawPosts.map(item => normalizeRedthPost(item, id, host)),
        community: data.community
          ? normalizeRedthCommunity(data.community, id, host)
          : undefined,
        cursor: asString(data.cursor),
      }
    },

    async getThread(params): Promise<ForumThread> {
      const host = getHost(params.host)
      const url = new URL(`${host}/xrpc/at.redth.forum.getThread`)
      url.searchParams.set('post', params.postUri)
      if (params.sort) url.searchParams.set('sort', params.sort)
      if (params.limit) url.searchParams.set('limit', String(params.limit))
      if (params.cursor) url.searchParams.set('cursor', params.cursor)

      const data = await fetchXrpcJson(url, params.signal)
      const rawComments = Array.isArray(data.comments) ? data.comments : []
      return {
        post: normalizeRedthPost(data.post, id, host),
        community: data.community
          ? normalizeRedthCommunity(data.community, id, host)
          : undefined,
        comments: rawComments.map(normalizeRedthThreadItem),
        cursor: asString(data.cursor),
      }
    },

    async resolvePostUri({host: hostOverride, community, author, rkey, signal}) {
      const host = getHost(hostOverride)
      let communityDid: string
      if (community.startsWith('did:')) {
        communityDid = community
      } else {
        try {
          communityDid = await resolveHandleToDid(community, signal)
        } catch {
          const fallbackUrl = new URL(`${host}/xrpc/at.redth.forum.listPosts`)
          fallbackUrl.searchParams.append('communities', community)
          fallbackUrl.searchParams.set('limit', '1')
          const data = await fetchXrpcJson(fallbackUrl, signal)
          const resolved = asString(asRecord(data.community)?.did)
          if (!resolved) {
            throw new Error(`Could not resolve community "${community}"`)
          }
          communityDid = resolved
        }
      }

      const authorDid = await resolveHandleToDid(author, signal)
      return buildRedthSpacePostUri(communityDid, authorDid, rkey)
    },
  }
}
