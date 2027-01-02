import {SELF_THREAD_CHAIN_MAX_FETCHES} from '#/state/queries/usePostThread/const'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

type RawThreadItem = app.bsky.unspecced.getPostThreadV2.ThreadItem

function isOpChainPost(
  item: RawThreadItem,
  did: string,
): item is RawThreadItem & {
  value: app.bsky.unspecced.defs.ThreadItemPost
} {
  return (
    bsky.isType(app.bsky.unspecced.defs.threadItemPost, item.value) &&
    item.value.post.author.did === did
  )
}

function getParentUri(item: RawThreadItem): string | undefined {
  if (!bsky.isType(app.bsky.unspecced.defs.threadItemPost, item.value)) {
    return undefined
  }
  const record = item.value.post.record as {reply?: {parent?: {uri?: string}}}
  return record?.reply?.parent?.uri
}

/**
 * Locates the author's self-thread chain descending from the response anchor
 * (`depth === 0`), skipping non-author sibling replies at each level. Prefers
 * candidates flagged `opThread === true` when multiple same-author direct
 * children exist.
 */
function findChainIndices(
  thread: RawThreadItem[],
  anchorIndex: number,
  did: string,
): number[] {
  const chainIndices: number[] = []
  let parentIndex = anchorIndex

  while (parentIndex < thread.length) {
    const parent = thread[parentIndex]
    const targetDepth = parent.depth + 1
    let firstMatch = -1
    let opMatch = -1

    for (let j = parentIndex + 1; j < thread.length; j++) {
      const candidate = thread[j]
      if (candidate.depth <= parent.depth) break
      if (candidate.depth !== targetDepth) continue
      if (!isOpChainPost(candidate, did)) continue
      const candidateParentUri = getParentUri(candidate)
      if (candidateParentUri && candidateParentUri !== parent.uri) continue
      if (firstMatch === -1) firstMatch = j
      if (candidate.value.opThread && opMatch === -1) {
        opMatch = j
        break
      }
    }

    const nextIndex = opMatch !== -1 ? opMatch : firstMatch
    if (nextIndex === -1) break
    chainIndices.push(nextIndex)
    parentIndex = nextIndex
  }

  return chainIndices
}

/**
 * The endpoint caps the depth served per request, and linear-shaped fetches
 * descend the OP self-thread one level per post, so a long enough
 * self-thread arrives truncated. When the chain ends at the depth cap (or has
 * unhydrated replies under its tip alongside non-author replies), refetch
 * anchored at the deepest post and splice the continuation into the response,
 * repeating until the chain ends naturally or `maxFetches` is reached.
 */
export async function extendSelfThreadChain({
  thread,
  maxFetches = SELF_THREAD_CHAIN_MAX_FETCHES,
  fetchBelow,
}: {
  thread: RawThreadItem[]
  maxFetches?: number
  /** Fetches more levels anchored at the given post, without parents. */
  fetchBelow: (anchorUri: string) => Promise<RawThreadItem[]>
}): Promise<RawThreadItem[]> {
  const anchorIndex = thread.findIndex(item => item.depth === 0)
  if (anchorIndex === -1) return thread
  const anchor = thread[anchorIndex]
  if (!bsky.isType(app.bsky.unspecced.defs.threadItemPost, anchor.value)) {
    return thread
  }
  const did = anchor.value.post.author.did

  const initialChain = findChainIndices(thread, anchorIndex, did)
  if (initialChain.length === 0) return thread

  let result = thread
  let tipIndex = initialChain[initialChain.length - 1]

  for (let i = 0; i < maxFetches; i++) {
    const tip = result[tipIndex]
    const tipValue = tip?.value
    if (!tip || !bsky.isType(app.bsky.unspecced.defs.threadItemPost, tipValue)) {
      break
    }
    const hydratedChild = hasHydratedChild(result, tipIndex)
    const shouldFetch =
      tipValue.moreReplies > 0 ||
      (!hydratedChild && (tipValue.post.replyCount ?? 0) > 0)
    if (!shouldFetch) {
      break
    }

    const continuation = await fetchBelow(tip.uri)
    const contAnchorIndex = continuation.findIndex(item => item.depth === 0)
    if (contAnchorIndex === -1) break
    const contIndices = findChainIndices(continuation, contAnchorIndex, did)
    if (contIndices.length === 0) break

    const contItems = contIndices
      .map(idx => continuation[idx])
      .filter(item => item.uri !== tip.uri)
      .map(item => ({...item, depth: item.depth + tip.depth}))
    if (contItems.length === 0) break

    const settledTip: RawThreadItem = {
      ...tip,
      value: {
        ...tipValue,
        moreReplies: Math.max(0, tipValue.moreReplies - 1),
      },
    }
    result = [
      ...result.slice(0, tipIndex),
      settledTip,
      ...contItems,
      ...result.slice(tipIndex + 1),
    ]
    tipIndex += contItems.length
  }

  return result
}

/**
 * Whether the post at `index` has any hydrated child - an item directly
 * after it one level deeper. In a depth-first response a post's subtree
 * follows it immediately, so an absent or shallower next item means nothing
 * below this post was served.
 */
function hasHydratedChild(thread: RawThreadItem[], index: number): boolean {
  return thread[index + 1]?.depth === thread[index].depth + 1
}
