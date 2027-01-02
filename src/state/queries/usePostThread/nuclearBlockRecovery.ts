import {type Client} from '@atproto/lex'
import {type AtUriString} from '@atproto/syntax'

import {asUri, type ConstellationLink} from '#/state/queries/constellation'
import {
  fetchPostAnon,
  fetchThreadAnon,
} from '#/state/queries/see-through-blocks'
import {APP_NAME} from '#/env'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

type ThreadItems = app.bsky.unspecced.getPostThreadV2.ThreadItem[]
type PostView = app.bsky.feed.defs.PostView

const BLOCKED = 'app.bsky.unspecced.defs#threadItemBlocked'
const POST = 'app.bsky.unspecced.defs#threadItemPost'

const CONSTELLATION_TIMEOUT_MS = 8000
const MAX_DETACHED_REPLIES = 25
const CONSTELLATION_PAGE_LIMIT = 100

const constellationHeaders = {
  Accept: 'application/json',
  'User-Agent': `${APP_NAME} (witchsky.app)`,
}

export function getReplyParentUri(post: PostView): string | undefined {
  const record = post.record as {reply?: {parent?: {uri?: string}}} | undefined
  return record?.reply?.parent?.uri
}

function makeThreadItemPost(post: PostView, depth: number, moreParents = false) {
  return {
    uri: post.uri,
    depth,
    value: {
      $type: POST,
      post,
      opThread: false,
      moreParents,
      moreReplies: 0,
      hiddenByThreadgate: false,
      mutedByViewer: false,
    },
  } as ThreadItems[number]
}

export type RecoveredParents = {
  parents: PostView[]
  moreParents: boolean
}

/**
 * Walks upward past severed/blocked ancestors using anonymous thread reads
 * with single-post (AppView -> Slingshot -> PDS) fallbacks.
 */
export async function fetchSeveredParents({
  client,
  slingshot,
  startParentUri,
  existingUris,
  maxHops = 20,
}: {
  client: Client
  slingshot: string
  startParentUri: string
  existingUris: Set<string>
  maxHops?: number
}): Promise<RecoveredParents> {
  const visited = new Set(existingUris)
  const collected: PostView[] = []
  let moreParents = false
  let cursorUri: string | undefined = startParentUri

  for (let hop = 0; hop < maxHops && cursorUri; hop++) {
    if (visited.has(cursorUri)) break
    visited.add(cursorUri)

    let subThread: ThreadItems | undefined
    try {
      const resp = await fetchThreadAnon(client, cursorUri, {
        above: true,
        below: 0,
      })
      subThread = resp.thread
    } catch {
      subThread = undefined
    }

    const anchorIdx = subThread?.findIndex(item => item.depth === 0) ?? -1
    const anchorItem = anchorIdx >= 0 ? subThread![anchorIdx] : undefined

    if (
      anchorItem &&
      bsky.isType(app.bsky.unspecced.defs.threadItemPost, anchorItem.value)
    ) {
      let blockedUri: string | undefined
      let highestCollected: PostView | undefined
      let lastMoreParents = false

      for (let i = anchorIdx; i >= 0; i--) {
        const item = subThread![i]
        if (bsky.isType(app.bsky.unspecced.defs.threadItemPost, item.value)) {
          if (i !== anchorIdx && visited.has(item.uri)) {
            lastMoreParents = false
            break
          }
          visited.add(item.uri)
          collected.push(item.value.post)
          highestCollected = item.value.post
          lastMoreParents = Boolean(item.value.moreParents)
        } else if (item.value.$type === BLOCKED) {
          blockedUri = item.uri
          break
        } else {
          lastMoreParents = false
          break
        }
      }

      if (blockedUri) {
        cursorUri = blockedUri
        continue
      }
      if (lastMoreParents) {
        moreParents = true
        break
      }
      cursorUri = highestCollected
        ? getReplyParentUri(highestCollected)
        : undefined
      continue
    }

    // Fallback for third-party nuclear blocks still hidden anonymously
    try {
      const post = await fetchPostAnon(client, slingshot, cursorUri)
      if (!post) break
      collected.push(post)
      cursorUri = getReplyParentUri(post)
    } catch {
      break
    }
  }

  return {
    parents: collected.reverse(),
    moreParents,
  }
}

/**
 * Purely prepends recovered parent PostViews above the current thread items.
 */
export function prependRecoveredParents(
  current: {thread: ThreadItems; swapped: Set<string>},
  recovered: RecoveredParents | undefined,
): {thread: ThreadItems; swapped: Set<string>} {
  if (!recovered?.parents.length) return current

  const existingUris = new Set(current.thread.map(item => item.uri))
  const toPrepend = recovered.parents.filter(
    post => !existingUris.has(post.uri),
  )
  if (!toPrepend.length) return current

  const swapped = new Set(current.swapped)
  const topDepth = current.thread[0]?.depth ?? 0
  const prepended = toPrepend.map((post, idx) => {
    swapped.add(post.uri)
    const depth = topDepth - (toPrepend.length - idx)
    return makeThreadItemPost(
      post,
      depth,
      idx === 0 ? recovered.moreParents : false,
    )
  })

  return {
    thread: [...prepended, ...current.thread],
    swapped,
  }
}

async function fetchConstellationJson<T>(url: URL): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), CONSTELLATION_TIMEOUT_MS)
  try {
    const resp = await fetch(url.toString(), {
      method: 'GET',
      headers: constellationHeaders,
      signal: controller.signal,
    })
    if (!resp.ok) {
      throw new Error(`Constellation request failed: ${resp.status}`)
    }
    return (await resp.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

type ConstellationLinksResponse = {
  total: number
  linking_records: ConstellationLink[]
  cursor: string | null
}

/**
 * Recovers direct replies detached by nuclear/mutual blocks via Constellation
 * backlinks, with a single-page viral-thread block filter guard.
 */
export async function fetchDetachedReplies({
  constellationInstance,
  client,
  anchor,
  anchorAuthorDid,
  existingUris,
  isCompleteThread,
  anchorWasBlocked,
}: {
  constellationInstance: string
  client: Client
  anchor: string
  anchorAuthorDid: string
  existingUris: Set<string>
  isCompleteThread: boolean
  anchorWasBlocked: boolean
}): Promise<PostView[]> {
  try {
    const linksUrl = new URL('/links', constellationInstance)
    linksUrl.searchParams.set('target', anchor)
    linksUrl.searchParams.set('collection', 'app.bsky.feed.post')
    linksUrl.searchParams.set('path', '.reply.parent.uri')
    linksUrl.searchParams.set('limit', String(CONSTELLATION_PAGE_LIMIT))

    const page =
      await fetchConstellationJson<ConstellationLinksResponse>(linksUrl)
    const missingLinks = (page.linking_records ?? []).filter(
      link => !existingUris.has(asUri(link)),
    )
    if (!missingLinks.length) return []

    let candidates: ConstellationLink[]
    if ((page.total <= CONSTELLATION_PAGE_LIMIT && isCompleteThread) || anchorWasBlocked) {
      candidates = missingLinks.slice(0, MAX_DETACHED_REPLIES)
    } else {
      // Viral/paginated thread guard: only hydrate replies from DIDs that
      // block the anchor author.
      const uniqueDids = Array.from(
        new Set(missingLinks.map(link => link.did)),
      ).slice(0, MAX_DETACHED_REPLIES)
      if (!uniqueDids.length) return []

      const blocksUrl = new URL('/links', constellationInstance)
      blocksUrl.searchParams.set('target', anchorAuthorDid)
      blocksUrl.searchParams.set('collection', 'app.bsky.graph.block')
      blocksUrl.searchParams.set('path', '.subject')
      blocksUrl.searchParams.set('from_dids', uniqueDids.join(','))
      blocksUrl.searchParams.set('limit', String(CONSTELLATION_PAGE_LIMIT))

      const blocksPage =
        await fetchConstellationJson<ConstellationLinksResponse>(blocksUrl)
      const blockingDids = new Set(
        (blocksPage.linking_records ?? []).map(link => link.did),
      )
      candidates = missingLinks
        .filter(link => blockingDids.has(link.did))
        .slice(0, MAX_DETACHED_REPLIES)
    }

    if (!candidates.length) return []

    const {posts} = await client.call(app.bsky.feed.getPosts, {
      uris: candidates.map(link => asUri(link) as AtUriString),
    })
    return posts.filter(
      post => getReplyParentUri(post) === anchor && !existingUris.has(post.uri),
    )
  } catch {
    return []
  }
}

/**
 * Purely appends recovered detached direct replies at depth 1.
 */
export function appendDetachedReplies(
  current: {thread: ThreadItems; swapped: Set<string>},
  detachedReplies: PostView[],
): {thread: ThreadItems; swapped: Set<string>} {
  if (!detachedReplies.length) return current

  const existingUris = new Set(current.thread.map(item => item.uri))
  const toAppend = detachedReplies.filter(post => !existingUris.has(post.uri))
  if (!toAppend.length) return current

  const swapped = new Set(current.swapped)
  const appended = toAppend.map(post => {
    swapped.add(post.uri)
    return makeThreadItemPost(post, 1, false)
  })

  return {
    thread: [...current.thread, ...appended],
    swapped,
  }
}
