import {mergeAnonPosts, swapInAnonThread} from './swapInAnonThread'

const BLOCKED = 'app.bsky.unspecced.defs#threadItemBlocked'
const POST = 'app.bsky.unspecced.defs#threadItemPost'

function blocked(uri: string, depth: number) {
  return {
    uri,
    depth,
    value: {$type: BLOCKED, author: {did: 'did:plc:alice'}},
  } as never
}

function post(uri: string, depth: number) {
  return {uri, depth, value: {$type: POST, post: {uri}}} as never
}

describe('swapInAnonThread', () => {
  it('is a no-op without an anonymous thread', () => {
    const thread = [blocked('a', 0), post('b', 0)]
    const result = swapInAnonThread(thread, undefined)
    expect(result.thread).toBe(thread)
    expect(result.swapped.size).toBe(0)
  })

  it('replaces a blocked item and keeps its signed-in depth', () => {
    const result = swapInAnonThread(
      [blocked('a', -2), post('b', 0)],
      [post('a', 0)],
    )
    expect(result.thread[0].value.$type).toBe(POST)
    expect(result.thread[0].depth).toBe(-2)
    expect(result.swapped).toEqual(new Set(['a']))
  })

  it('leaves a blocked item alone when the anonymous read lacks it', () => {
    const result = swapInAnonThread([blocked('a', 0)], [post('b', 0)])
    expect(result.thread[0].value.$type).toBe(BLOCKED)
    expect(result.swapped.size).toBe(0)
  })

  it('does not replace a normal post', () => {
    const result = swapInAnonThread([post('a', 0)], [post('a', 0)])
    expect(result.thread[0].value.$type).toBe(POST)
    expect(result.swapped.size).toBe(0)
  })
})

describe('mergeAnonPosts', () => {
  const postView = (uri: string) =>
    ({
      uri,
      cid: 'bafy',
      author: {did: 'did:plc:alice', handle: 'alice.test'},
      record: {$type: 'app.bsky.feed.post', text: 'hi', createdAt: 'x'},
      indexedAt: 'x',
    }) as never

  /** Horrible in-thread hiding: still blocked anonymously, readable by uri. */
  it('rebuilds an item the anonymous thread could not unblock', () => {
    const current = swapInAnonThread([blocked('a', -1)], undefined)
    const result = mergeAnonPosts(current, [postView('a')])
    expect(result.thread[0].value.$type).toBe(POST)
    expect(result.thread[0].depth).toBe(-1)
    expect(result.swapped).toEqual(new Set(['a']))
  })

  it('leaves the tombstone when the post cannot be read either', () => {
    const current = swapInAnonThread([blocked('a', -1)], undefined)
    const result = mergeAnonPosts(current, [])
    expect(result.thread[0].value.$type).toBe(BLOCKED)
    expect(result.swapped.size).toBe(0)
  })

  it('keeps uris already swapped from the anonymous thread', () => {
    const current = swapInAnonThread([blocked('a', 0)], [post('a', 0)])
    const result = mergeAnonPosts(current, [postView('b')])
    expect(result.swapped).toEqual(new Set(['a']))
    expect(result.thread[0].value.$type).toBe(POST)
  })
})

function postWithParent(uri: string, depth: number, parentUri?: string) {
  return {
    uri,
    depth,
    value: {
      $type: POST,
      post: {
        uri,
        record: parentUri ? {reply: {parent: {uri: parentUri}}} : {},
      },
    },
  } as never
}

describe('swapInAnonThread nuclear-block merging', () => {
  it('restores missing ancestors while preserving signed-in parents', () => {
    const signedIn = [post('p1', -1), post('anchor', 0)]
    const anon = [post('root', -2), post('p1', -1), post('anchor', 0)]
    const result = swapInAnonThread(signedIn, anon)
    expect(result.thread.map(i => [i.uri, i.depth])).toEqual([
      ['root', -2],
      ['p1', -1],
      ['anchor', 0],
    ])
    expect(result.thread[1]).toBe(signedIn[0])
    expect(result.swapped).toEqual(new Set(['root']))
  })

  it('splices missing depth-1 and nested depth-2+ reply subtrees', () => {
    const signedIn = [
      postWithParent('anchor', 0),
      postWithParent('r1', 1, 'anchor'),
    ]
    const anon = [
      postWithParent('anchor', 0),
      postWithParent('r1', 1, 'anchor'),
      postWithParent('r1a', 2, 'r1'),
      postWithParent('r1b', 3, 'r1a'),
      postWithParent('r2', 1, 'anchor'),
      postWithParent('r2a', 2, 'r2'),
    ]
    const result = swapInAnonThread(signedIn, anon)
    expect(result.thread.map(i => [i.uri, i.depth])).toEqual([
      ['anchor', 0],
      ['r1', 1],
      ['r1a', 2],
      ['r1b', 3],
      ['r2', 1],
      ['r2a', 2],
    ])
    expect(result.swapped).toEqual(new Set(['r1a', 'r1b', 'r2', 'r2a']))
  })

  it('adjusts spliced subtree depths relative to existing parent depth', () => {
    const signedIn = [
      postWithParent('anchor', 0),
      postWithParent('r1', 2, 'anchor'),
    ]
    const anon = [
      postWithParent('anchor', 0),
      postWithParent('r1', 1, 'anchor'),
      postWithParent('r1a', 2, 'r1'),
    ]
    const result = swapInAnonThread(signedIn, anon)
    expect(result.thread.map(i => [i.uri, i.depth])).toEqual([
      ['anchor', 0],
      ['r1', 2],
      ['r1a', 3],
    ])
    expect(result.swapped).toEqual(new Set(['r1a']))
  })
})
