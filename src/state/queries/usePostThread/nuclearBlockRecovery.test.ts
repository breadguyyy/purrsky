import {
  appendDetachedReplies,
  fetchDetachedReplies,
  fetchSeveredParents,
  prependRecoveredParents,
} from './nuclearBlockRecovery'
import {swapInAnonThread} from './swapInAnonThread'

const mockFetchPostAnon = jest.fn()
const mockFetchThreadAnon = jest.fn()

jest.mock('#/state/queries/see-through-blocks', () => ({
  fetchPostAnon: (...args: unknown[]) => mockFetchPostAnon(...args),
  fetchThreadAnon: (...args: unknown[]) => mockFetchThreadAnon(...args),
}))

jest.mock('#/env', () => ({
  APP_NAME: 'Purrsky Bread',
}))

const POST = 'app.bsky.unspecced.defs#threadItemPost'
const BLOCKED = 'app.bsky.unspecced.defs#threadItemBlocked'

function makePost(uri: string, parentUri?: string) {
  return {
    $type: 'app.bsky.feed.defs#postView',
    uri,
    cid: 'bafy',
    author: {did: uri.split('/')[2] ?? 'did:plc:author', handle: 'u.test'},
    record: {
      $type: 'app.bsky.feed.post',
      text: uri,
      createdAt: '2026-01-01T00:00:00.000Z',
      ...(parentUri
        ? {reply: {parent: {uri: parentUri, cid: 'p'}, root: {uri: parentUri, cid: 'r'}}}
        : {}),
    },
    indexedAt: '2026-01-01T00:00:00.000Z',
  } as never
}

function makeItem(uri: string, depth: number, parentUri?: string, moreParents = false) {
  return {
    uri,
    depth,
    value: {
      $type: POST,
      post: makePost(uri, parentUri),
      opThread: false,
      moreParents,
      moreReplies: 0,
      hiddenByThreadgate: false,
      mutedByViewer: false,
    },
  } as never
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('fetchSeveredParents & prependRecoveredParents', () => {
  it('walks across stacked anonymous blocks and falls back to fetchPostAnon', async () => {
    const p2 = 'at://did:plc:b/app.bsky.feed.post/2'
    const p1 = 'at://did:plc:a/app.bsky.feed.post/1'
    const p0 = 'at://did:plc:r/app.bsky.feed.post/0'

    mockFetchThreadAnon.mockImplementation(async (_c, uri: string) => {
      if (uri === p2) {
        return {
          thread: [
            {uri: p1, depth: -1, value: {$type: BLOCKED, author: {did: 'did:plc:a'}}},
            makeItem(p2, 0, p1),
          ],
        }
      }
      if (uri === p1) {
        return {thread: [{uri: p1, depth: 0, value: {$type: BLOCKED, author: {did: 'did:plc:a'}}}]}
      }
      return {thread: [makeItem(p0, 0)]}
    })
    mockFetchPostAnon.mockResolvedValueOnce(makePost(p1, p0))

    const recovered = await fetchSeveredParents({
      client: {} as never,
      slingshot: 'https://slingshot.microcosm.blue',
      startParentUri: p2,
      existingUris: new Set(['at://did:plc:c/app.bsky.feed.post/3']),
    })

    expect(recovered.parents.map(p => p.uri)).toEqual([p0, p1, p2])
    expect(recovered.moreParents).toBe(false)

    const current = swapInAnonThread(
      [makeItem('at://did:plc:c/app.bsky.feed.post/3', 0, p2)],
      undefined,
    )
    const merged = prependRecoveredParents(current, recovered)
    expect(merged.thread.map(i => [i.uri, i.depth])).toEqual([
      [p0, -3],
      [p1, -2],
      [p2, -1],
      ['at://did:plc:c/app.bsky.feed.post/3', 0],
    ])
    expect(merged.swapped).toEqual(new Set([p0, p1, p2]))
  })

  it('guards against cycles and respects maxHops', async () => {
    const a = 'at://did:plc:a/app.bsky.feed.post/a'
    const b = 'at://did:plc:b/app.bsky.feed.post/b'
    mockFetchThreadAnon.mockImplementation(async (_c, uri: string) => ({
      thread: [makeItem(uri, 0, uri === a ? b : a)],
    }))

    const recovered = await fetchSeveredParents({
      client: {} as never,
      slingshot: 'https://slingshot.microcosm.blue',
      startParentUri: a,
      existingUris: new Set(),
      maxHops: 5,
    })
    expect(recovered.parents.map(p => p.uri)).toEqual([b, a])
  })
})

describe('fetchDetachedReplies & appendDetachedReplies', () => {
  const originalFetch = global.fetch

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('hydrates missing direct replies on small complete threads', async () => {
    const anchor = 'at://did:plc:op/app.bsky.feed.post/root'
    const replyUri = 'at://did:plc:blocker/app.bsky.feed.post/r1'
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        total: 1,
        linking_records: [
          {did: 'did:plc:blocker', collection: 'app.bsky.feed.post', rkey: 'r1'},
        ],
        cursor: null,
      }),
    }) as never
    const client = {
      call: jest.fn().mockResolvedValue({posts: [makePost(replyUri, anchor)]}),
    }

    const detached = await fetchDetachedReplies({
      constellationInstance: 'https://constellation.microcosm.blue/',
      client: client as never,
      anchor,
      anchorAuthorDid: 'did:plc:op',
      existingUris: new Set([anchor]),
      isCompleteThread: true,
      anchorWasBlocked: false,
    })

    expect(detached.map(p => p.uri)).toEqual([replyUri])
    expect(global.fetch).toHaveBeenCalledTimes(1)

    const merged = appendDetachedReplies(
      swapInAnonThread([makeItem(anchor, 0)], undefined),
      detached,
    )
    expect(merged.thread.map(i => [i.uri, i.depth])).toEqual([
      [anchor, 0],
      [replyUri, 1],
    ])
    expect(merged.swapped).toEqual(new Set([replyUri]))
  })

  it('filters to blocking DIDs on viral/paginated threads', async () => {
    const anchor = 'at://did:plc:op/app.bsky.feed.post/root'
    const blockedUri = 'at://did:plc:blocker/app.bsky.feed.post/r1'
    const normalUri = 'at://did:plc:other/app.bsky.feed.post/r2'
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          total: 500,
          linking_records: [
            {did: 'did:plc:blocker', collection: 'app.bsky.feed.post', rkey: 'r1'},
            {did: 'did:plc:other', collection: 'app.bsky.feed.post', rkey: 'r2'},
          ],
          cursor: 'next',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          total: 1,
          linking_records: [
            {did: 'did:plc:blocker', collection: 'app.bsky.graph.block', rkey: 'b1'},
          ],
          cursor: null,
        }),
      })
    global.fetch = mockFetch as never
    const client = {
      call: jest.fn().mockResolvedValue({posts: [makePost(blockedUri, anchor)]}),
    }

    const detached = await fetchDetachedReplies({
      constellationInstance: 'https://constellation.microcosm.blue',
      client: client as never,
      anchor,
      anchorAuthorDid: 'did:plc:op',
      existingUris: new Set([anchor]),
      isCompleteThread: false,
      anchorWasBlocked: false,
    })

    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(client.call).toHaveBeenCalledWith(expect.anything(), {
      uris: [blockedUri],
    })
    expect(detached.map(p => p.uri)).toEqual([blockedUri])
    expect(detached.map(p => p.uri)).not.toContain(normalUri)
  })
})
