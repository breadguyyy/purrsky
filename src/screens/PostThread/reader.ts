import {AtUri} from '@atproto/api'
import {type ModerationCause, ModerationUI} from '@bsky/sdk/moderation'

import {type ThreadItem} from '#/state/queries/usePostThread/types'

export type ThreadPostItem = Extract<ThreadItem, {type: 'threadPost'}>

/**
 * Reader has one author header. Keep account notices there so they don't
 * split selectable text runs. Blurs still gate every affected post.
 */
export function getReaderModeration(ui: ModerationUI, scope: 'author' | 'post') {
  if (scope === 'post' && !ui.alert && !ui.inform) return ui

  const include = (cause: ModerationCause) => {
    const author = cause.type === 'label' && cause.target !== 'content'
    return scope === 'author' ? author : !author
  }
  const result = new ModerationUI()
  result.alerts = ui.alerts.filter(include)
  result.informs = ui.informs.filter(include)
  if (scope === 'post') {
    result.blurs = ui.blurs
    result.filters = ui.filters
    result.noOverride = ui.noOverride
  }
  return result
}

/**
 * Find the start of the selected author's self-reply chain, stopping before
 * another participant's post. Missing same-author parents can be fetched by
 * re-anchoring there, then resolving again when that response arrives.
 */
export function getReaderRoot(items: ThreadItem[]): string | null {
  let current = items.find(
    (item): item is ThreadPostItem =>
      item.type === 'threadPost' && item.depth === 0,
  )
  if (!current) return null
  const did = current.value.post.author.did
  const visited = new Set<string>()
  while (!visited.has(current.uri)) {
    visited.add(current.uri)
    const parentUri = current.value.post.record.reply?.parent?.uri
    if (!parentUri) break
    const parent = items.find(
      (item): item is ThreadPostItem =>
        item.type === 'threadPost' && item.uri === parentUri,
    )
    if (!parent) {
      return new AtUri(parentUri).host === did ? parentUri : current.uri
    }
    if (parent.value.post.author.did !== did) break
    current = parent
  }
  return current.uri
}

/** Whether the selected post has a same-author parent or direct reply. */
export function hasReaderThread(items: ThreadItem[]): boolean {
  const anchor = items.find(
    (item): item is ThreadPostItem =>
      item.type === 'threadPost' && item.depth === 0,
  )
  if (!anchor) return false
  return (
    getReaderRoot(items) !== anchor.uri ||
    (anchor.value.opThreadPostCount ?? 0) > 1 ||
    items.some(
      item =>
        item.type === 'threadPost' &&
        item.depth === 1 &&
        item.value.post.author.did === anchor.value.post.author.did,
    )
  )
}

/**
 * Consecutive posts of the reader thread rendered as one list item. Plain
 * text posts in a row share a block, so their text reads, and can be
 * selected, as one continuous piece. A post with anything else (media, an
 * embed, a poll, moderation notices) gets a block of its own.
 */
export type ReaderBlockItem = {
  type: 'readerBlock'
  key: string
  /** The posts in this block, in thread order. */
  parts: ThreadPostItem[]
  /** Whether the posts are plain text, merged into one text run. */
  isTextRun: boolean
  /** The 1-based position of the block's first post in the reader thread. */
  startIndex: number
  /** Whether this is the last block, with nothing after it to read on to. */
  isThreadEnd?: boolean
}

export type ReaderItem = ThreadItem | ReaderBlockItem

function subtreeContainsUri(
  items: ThreadItem[],
  startIndex: number,
  targetUri: string,
): boolean {
  const root = items[startIndex]
  if (!root || !('depth' in root)) return false
  if (root.type === 'threadPost' && root.uri === targetUri) return true
  for (let i = startIndex + 1; i < items.length; i++) {
    const item = items[i]
    if (!('depth' in item)) continue
    if (item.depth <= root.depth) break
    if (item.type === 'threadPost' && item.uri === targetUri) return true
  }
  return false
}

/**
 * Transforms linear thread items into the reader view: the anchor (rendered
 * as just its author header) and the author's self-thread below it become
 * blocks of post bodies, so a multi-part thread reads as one post.
 * Interactions live in a floating bar for whichever post has focus.
 *
 * Items before the anchor (parents) pass through unchanged. If no chain is
 * found, the input is returned as-is.
 */
export function buildReaderThread(
  items: ThreadItem[],
  {
    isPlainText = () => false,
    preferredUri,
  }: {
    /**
     * Whether a post is plain text that can merge with its neighbours into
     * one text run.
     */
    isPlainText?: (item: ThreadPostItem) => boolean
    /**
     * Originally opened post URI. When a self-thread branches, prefer the
     * branch containing this post.
     */
    preferredUri?: string
  } = {},
): {
  items: ReaderItem[]
  /** Every post of the reader thread, anchor first. Empty without a chain. */
  parts: ThreadPostItem[]
} {
  const noChain = {items: items as ReaderItem[], parts: []}

  const anchorIndex = items.findIndex(
    item => item.type === 'threadPost' && item.depth === 0,
  )
  if (anchorIndex === -1) return noChain

  const anchor = items[anchorIndex] as ThreadPostItem
  const anchorDid = anchor.value.post.author.did

  const chain: ThreadPostItem[] = []
  let parentIndex = anchorIndex

  while (parentIndex < items.length) {
    const parent = items[parentIndex] as ThreadPostItem
    const targetDepth = parent.depth + 1
    const candidates: Array<{index: number; item: ThreadPostItem}> = []

    for (let j = parentIndex + 1; j < items.length; j++) {
      const item = items[j]
      if (!('depth' in item)) continue
      if (item.depth <= parent.depth) break
      if (item.depth !== targetDepth) continue
      if (
        item.type !== 'threadPost' ||
        item.value.post.author.did !== anchorDid
      ) {
        continue
      }
      const parentUri = item.value.post.record.reply?.parent?.uri
      if (parentUri && parentUri !== parent.uri) continue
      candidates.push({index: j, item})
    }

    if (candidates.length === 0) break

    let chosen = candidates[0]
    if (candidates.length > 1) {
      const preferredMatch = preferredUri
        ? candidates.find(c => subtreeContainsUri(items, c.index, preferredUri))
        : undefined
      const opMatch = candidates.find(c => c.item.value.opThread)
      chosen = preferredMatch ?? opMatch ?? candidates[0]
    }

    chain.push(chosen.item)
    parentIndex = chosen.index
  }

  if (chain.length === 0) return noChain

  const parts = [anchor, ...chain]
  const result: ReaderItem[] = items.slice(0, anchorIndex + 1)

  let block: ReaderBlockItem | undefined
  parts.forEach((part, i) => {
    const plain = isPlainText(part)
    if (block && block.isTextRun && plain) {
      block.parts.push(part)
      return
    }
    block = {
      type: 'readerBlock',
      key: `readerBlock:${part.uri}`,
      parts: [part],
      isTextRun: plain,
      startIndex: i + 1,
    }
    result.push(block)
  })

  /*
   * Find a "read more" belonging to the tip of the chain so the reader can
   * continue loading downwards even when sibling replies exist after it.
   */
  const tip = chain[chain.length - 1]
  let readMoreItem: ThreadItem | undefined
  if (items[parentIndex + 1]?.type === 'readMore') {
    readMoreItem = items[parentIndex + 1]
  } else {
    for (let j = parentIndex + 1; j < items.length; j++) {
      const item = items[j]
      if (!('depth' in item)) continue
      if (item.depth <= tip.depth) break
      if (item.type === 'readMore' && item.depth === tip.depth + 1) {
        readMoreItem = item
        break
      }
    }
  }
  const lastItem = result.at(-1)
  if (readMoreItem) {
    result.push(readMoreItem)
  } else if (lastItem?.type === 'readerBlock') {
    lastItem.isThreadEnd = true
  }

  return {items: result, parts}
}

/**
 * How many posts the reader thread has, including any the appview hasn't
 * returned yet, as far as it says.
 */
export function getReaderThreadCount(parts: ThreadPostItem[]) {
  return parts.reduce(
    (count, part) => Math.max(count, part.value.opThreadPostCount ?? 0),
    parts.length,
  )
}
