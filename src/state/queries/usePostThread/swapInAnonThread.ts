import {type app} from '#/lexicons'

type ThreadItems = app.bsky.unspecced.getPostThreadV2.ThreadItem[]
type PostView = app.bsky.feed.defs.PostView

const BLOCKED = 'app.bsky.unspecced.defs#threadItemBlocked'
const POST = 'app.bsky.unspecced.defs#threadItemPost'

function getReplyParentUri(item: ThreadItems[number]): string | undefined {
  if (item.value.$type !== POST) return undefined
  const record = item.value.post.record as
    | {reply?: {parent?: {uri?: string}}}
    | undefined
  return record?.reply?.parent?.uri
}

/**
 * Replace blocked items with the same item from an anonymous thread response.
 *
 * Blocks are computed from `viewer`, so the anonymous response carries a real
 * `threadItemPost` where the signed-in one carries `threadItemBlocked`. Only
 * matches by uri; anything without an anonymous counterpart is left alone so
 * the normal tombstone still renders.
 *
 * Also returns the uris that were swapped, so the renderer can label them.
 */
export function swapInAnonThread(
  thread: ThreadItems,
  anonThread: ThreadItems | undefined,
): {thread: ThreadItems; swapped: Set<string>} {
  const swapped = new Set<string>()
  if (!thread.length || !anonThread?.length) return {thread, swapped}

  const anonByUri = new Map(anonThread.map(item => [item.uri, item]))
  const replaced = thread.map(item => {
    if (item.value.$type !== BLOCKED) {
      return item
    }
    const replacement = anonByUri.get(item.uri)
    if (!replacement || replacement.value.$type !== POST) {
      return item
    }
    swapped.add(item.uri)
    return {...replacement, depth: item.depth}
  })

  let parents = replaced.filter(item => item.depth < 0)
  const anchorItems = replaced.filter(item => item.depth === 0)
  const replies = replaced.filter(item => item.depth > 0)
  const presentUris = new Set(replaced.map(item => item.uri))

  // Restore missing ancestors (depth < 0)
  const anonParents = anonThread.filter(
    item => item.depth < 0 && item.value.$type === POST,
  )
  if (anonParents.some(item => !presentUris.has(item.uri))) {
    const existingParentsByUri = new Map(parents.map(item => [item.uri, item]))
    const mergedParents: ThreadItems = []
    for (const anonParent of anonParents) {
      const existing = existingParentsByUri.get(anonParent.uri)
      if (existing && existing.value.$type !== BLOCKED) {
        mergedParents.push(existing)
        existingParentsByUri.delete(anonParent.uri)
      } else {
        mergedParents.push(anonParent)
        swapped.add(anonParent.uri)
        presentUris.add(anonParent.uri)
        existingParentsByUri.delete(anonParent.uri)
      }
    }
    for (const leftover of existingParentsByUri.values()) {
      mergedParents.push(leftover)
    }
    parents = mergedParents
  }

  // Restore missing reply subtrees (depth > 0)
  for (let i = 0; i < anonThread.length; i++) {
    const anonItem = anonThread[i]
    if (anonItem.depth <= 0) continue
    if (anonItem.value.$type !== POST || presentUris.has(anonItem.uri)) continue

    // Extract the contiguous pre-order DFS subtree starting at i
    const subtree: ThreadItems = [anonItem]
    let j = i + 1
    while (j < anonThread.length && anonThread[j].depth > anonItem.depth) {
      const child = anonThread[j]
      if (child.value.$type === POST && !presentUris.has(child.uri)) {
        subtree.push(child)
      }
      j++
    }
    i = j - 1

    if (anonItem.depth === 1) {
      for (const node of subtree) {
        replies.push(node)
        presentUris.add(node.uri)
        swapped.add(node.uri)
      }
    } else {
      const parentUri = getReplyParentUri(anonItem)
      if (!parentUri) continue
      const pIdx = replies.findIndex(r => r.uri === parentUri)
      if (pIdx === -1) continue

      const parentDepth = replies[pIdx].depth
      let endIdx = pIdx
      while (endIdx + 1 < replies.length && replies[endIdx + 1].depth > parentDepth) {
        endIdx++
      }
      const delta = parentDepth + 1 - anonItem.depth
      const adjusted = subtree.map(node => ({...node, depth: node.depth + delta}))
      replies.splice(endIdx + 1, 0, ...adjusted)
      for (const node of adjusted) {
        presentUris.add(node.uri)
        swapped.add(node.uri)
      }
    }
  }

  return {thread: [...parents, ...anchorItems, ...replies], swapped}
}

/**
 * Last resort for items the anonymous thread also reports as blocked.
 *
 * The AppView hides a post in a thread when its author blocks the person being
 * replied to. That is not a viewer block, so no cookie-free read of the thread
 * brings it back, but the record itself is still served directly. Rebuilds the
 * thread item from those PostViews, keeping the original depth.
 */
export function mergeAnonPosts(
  current: {thread: ThreadItems; swapped: Set<string>},
  anonPosts: PostView[],
): {thread: ThreadItems; swapped: Set<string>} {
  const swapped = new Set(current.swapped)
  if (!anonPosts.length) return {thread: current.thread, swapped}

  const byUri = new Map(anonPosts.map(post => [post.uri, post]))
  const next = current.thread.map(item => {
    if (item.value.$type !== BLOCKED) return item
    const post = byUri.get(item.uri)
    if (!post) return item
    swapped.add(item.uri)
    return {
      ...item,
      value: {
        $type: POST,
        post,
        opThread: false,
        moreParents: false,
        moreReplies: 0,
        hiddenByThreadgate: false,
        mutedByViewer: false,
      },
    }
  })
  return {thread: next as ThreadItems, swapped}
}
