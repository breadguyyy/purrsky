import {type ForumTarget} from './types'

export const DEFAULT_REDTHAT_ORIGIN = 'https://redth.at'
export const DEFAULT_REDTHAT_PROVIDER_ID = 'redthat'

export type SpacePostUriParts = {
  communityDid: string
  spaceType: string
  skey: string
  authorDid: string
  collection: string
  rkey: string
}

/**
 * Normalize an origin string (e.g. `https://redth.at/` -> `https://redth.at`).
 * Returns undefined for invalid or non-HTTP(S) URLs.
 */
export function normalizeForumHost(raw: string): string | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
    return url.origin
  } catch {
    return undefined
  }
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

function matchRedthPath(
  url: URL,
  providerId: string,
  host: string,
): ForumTarget | null {
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[0] !== 'c' || parts.length < 2) return null

  const community = safeDecode(parts[1])
  if (!community) return null

  if (parts.length === 2) {
    return {
      kind: 'community',
      providerId,
      host,
      community,
    }
  }

  if (parts.length === 4) {
    const author = safeDecode(parts[2])
    const rkey = safeDecode(parts[3])
    if (!author || !rkey) return null
    return {
      kind: 'post',
      providerId,
      host,
      community,
      author,
      rkey,
    }
  }

  return null
}

/**
 * Pure URL parser with zero React Native / storage imports so feed embeds
 * can import it safely in unit tests.
 */
export function parseForumUrl(
  rawUrl: string,
  extraHosts?: ReadonlyArray<{providerId: string; host: string}>,
): ForumTarget | undefined {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return undefined
  }

  const normalizedOrigin = url.origin
  const knownHosts: Array<{providerId: string; host: string}> = [
    {providerId: DEFAULT_REDTHAT_PROVIDER_ID, host: DEFAULT_REDTHAT_ORIGIN},
  ]
  if (extraHosts) {
    for (const entry of extraHosts) {
      const normalized = normalizeForumHost(entry.host)
      if (normalized) {
        knownHosts.push({providerId: entry.providerId, host: normalized})
      }
    }
  }

  for (const entry of knownHosts) {
    if (normalizedOrigin === entry.host) {
      const matched = matchRedthPath(url, entry.providerId, entry.host)
      if (matched) return matched
    }
  }

  return undefined
}

function isDefaultHostForProvider(provider: string, host?: string): boolean {
  if (!host) return true
  const normalized = normalizeForumHost(host)
  if (!normalized) return true
  return (
    provider === DEFAULT_REDTHAT_PROVIDER_ID &&
    normalized === DEFAULT_REDTHAT_ORIGIN
  )
}

export function makeForumCommunityLink({
  provider,
  community,
  host,
}: {
  provider: string
  community: string
  host?: string
}): string {
  const base = `/forums/${encodeURIComponent(provider)}/c/${encodeURIComponent(community)}`
  if (!host || isDefaultHostForProvider(provider, host)) {
    return base
  }
  const normalized = normalizeForumHost(host)
  return normalized ? `${base}?host=${encodeURIComponent(normalized)}` : base
}

export function makeForumThreadLink({
  provider,
  community,
  author,
  rkey,
  host,
}: {
  provider: string
  community: string
  author: string
  rkey: string
  host?: string
}): string {
  const base = `/forums/${encodeURIComponent(provider)}/c/${encodeURIComponent(community)}/${encodeURIComponent(author)}/${encodeURIComponent(rkey)}`
  if (!host || isDefaultHostForProvider(provider, host)) {
    return base
  }
  const normalized = normalizeForumHost(host)
  return normalized ? `${base}?host=${encodeURIComponent(normalized)}` : base
}

/**
 * Parse an ATProto Space record URI:
 * `at:space/<communityDid>/<spaceType>/<skey>/<authorDid>/<collection>/<rkey>`
 */
export function parseSpacePostUri(
  uri: string | undefined,
): SpacePostUriParts | undefined {
  if (typeof uri !== 'string' || !uri.startsWith('at:space/')) return undefined
  const rest = uri.slice('at:space/'.length)
  const parts = rest.split('/')
  if (parts.length !== 6) return undefined
  const [communityDid, spaceType, skey, authorDid, collection, rkey] = parts
  if (
    !communityDid ||
    !spaceType ||
    !skey ||
    !authorDid ||
    !collection ||
    !rkey
  ) {
    return undefined
  }
  return {communityDid, spaceType, skey, authorDid, collection, rkey}
}

export function buildRedthSpacePostUri(
  communityDid: string,
  authorDid: string,
  rkey: string,
): string {
  return `at:space/${communityDid}/at.redth.forum/self/${authorDid}/at.redth.forum.post/${rkey}`
}

export const REDTH_FORUM_SPACE_TYPE = 'at.redth.forum'

export function forumSpaceRef(communityDid: string): string {
  if (typeof communityDid !== 'string' || !communityDid.startsWith('did:')) {
    throw new Error(`Invalid community DID: ${communityDid}`)
  }
  return `at:space/${communityDid}/${REDTH_FORUM_SPACE_TYPE}/self`
}

/**
 * Matches the `at.redth.forum.vote` lexicon rkey rule: `<authorDid>:<rkey>`.
 */
export function forumVoteRkey(subjectUri: string): string | undefined {
  const parsed = parseSpacePostUri(subjectUri)
  if (!parsed) return undefined
  return `${parsed.authorDid}:${parsed.rkey}`
}
