import {describe, expect, it} from '@jest/globals'

import {
  normalizeRedthCommunity,
  normalizeRedthPost,
  normalizeRedthThreadItem,
} from '../providers/atRedthForum'
import {
  getForumProvider,
  listBuiltInForumProviders,
  registerForumProvider,
} from '../providers/registry'
import {
  buildVisibleComments,
  formatCompactCount,
  formatForumScore,
} from '../threadTree'
import {type ForumCommentItem, type ForumProvider} from '../types'
import {
  buildRedthSpacePostUri,
  forumSpaceRef,
  forumVoteRkey,
  makeForumCommunityLink,
  makeForumThreadLink,
  parseForumUrl,
  parseSpacePostUri,
} from '../url'

describe('forums url helpers', () => {
  it('parses redth.at community URLs', () => {
    expect(
      parseForumUrl('https://redth.at/c/building-the-atmosphere.redth.at'),
    ).toEqual({
      kind: 'community',
      providerId: 'redthat',
      host: 'https://redth.at',
      community: 'building-the-atmosphere.redth.at',
    })
  })

  it('parses redth.at post URLs with trailing slash and #comments fragment', () => {
    expect(
      parseForumUrl(
        'https://redth.at/c/redthat-chatter.redth.at/did:plc:abc123/3n63xyz/#comments',
      ),
    ).toEqual({
      kind: 'post',
      providerId: 'redthat',
      host: 'https://redth.at',
      community: 'redthat-chatter.redth.at',
      author: 'did:plc:abc123',
      rkey: '3n63xyz',
    })
  })

  it('matches custom hosts when supplied', () => {
    expect(
      parseForumUrl('https://forum.example.org/c/rust/did:plc:dev/3kabc', [
        {providerId: 'custom:forum.example.org', host: 'https://forum.example.org'},
      ]),
    ).toEqual({
      kind: 'post',
      providerId: 'custom:forum.example.org',
      host: 'https://forum.example.org',
      community: 'rust',
      author: 'did:plc:dev',
      rkey: '3kabc',
    })
  })

  it('rejects non-forum URLs and unrelated paths', () => {
    expect(parseForumUrl('https://bsky.app/profile/alice.test')).toBeUndefined()
    expect(parseForumUrl('https://redth.at/articles')).toBeUndefined()
    expect(parseForumUrl('not-a-url')).toBeUndefined()
  })

  it('round-trips Space URIs and builds clean internal routes', () => {
    const uri = buildRedthSpacePostUri('did:plc:comm', 'did:plc:author', '3k123')
    expect(uri).toBe(
      'at:space/did:plc:comm/at.redth.forum/self/did:plc:author/at.redth.forum.post/3k123',
    )
    expect(parseSpacePostUri(uri)).toEqual({
      communityDid: 'did:plc:comm',
      spaceType: 'at.redth.forum',
      skey: 'self',
      authorDid: 'did:plc:author',
      collection: 'at.redth.forum.post',
      rkey: '3k123',
    })
    expect(
      makeForumCommunityLink({
        provider: 'redthat',
        community: 'building-the-atmosphere.redth.at',
        host: 'https://redth.at',
      }),
    ).toBe('/forums/redthat/c/building-the-atmosphere.redth.at')
    expect(
      makeForumThreadLink({
        provider: 'custom:alt.forum',
        community: 'general',
        author: 'did:plc:a',
        rkey: '3k1',
        host: 'https://alt.forum',
      }),
    ).toBe(
      '/forums/custom%3Aalt.forum/c/general/did%3Aplc%3Aa/3k1?host=https%3A%2F%2Falt.forum',
    )
  })
})

describe('at.redth.forum normalizers', () => {
  it('normalizes communities', () => {
    const result = normalizeRedthCommunity(
      {
        did: 'did:plc:comm1',
        handle: 'dev.redth.at',
        name: 'Dev',
        description: 'ATProto builders',
        topics: [{name: 'Project'}, {name: 'Question'}],
        join: 'open',
        posts: 42,
        people: 101,
        nsfw: false,
      },
      'redthat',
      'https://redth.at',
    )
    expect(result.topics).toEqual(['Project', 'Question'])
    expect(result.postCount).toBe(42)
    expect(result.memberCount).toBe(101)
    expect(result.join).toBe('open')
  })

  it('normalizes images, link, and article embeds on posts', () => {
    const base = {
      uri: 'at:space/did:plc:c/at.redth.forum/self/did:plc:a/at.redth.forum.post/3k9',
      cid: 'bafycid',
      author: {did: 'did:plc:a', handle: 'alice.test'},
      community: {did: 'did:plc:c', handle: 'c.redth.at', name: 'C', nsfw: true},
      record: {
        title: 'Hello',
        topic: 'News',
        topics: ['News', 'Meta'],
        labels: {values: [{val: 'nudity'}]},
        createdAt: '2027-01-01T00:00:00.000Z',
      },
      pinned: true,
      ups: 10,
      downs: 3,
      comments: 5,
    }

    const withImages = normalizeRedthPost(
      {
        ...base,
        embed: {
          $type: 'at.redth.forum.defs#imagesView',
          images: [
            {
              thumb: 'https://img/thumb.jpg',
              fullsize: 'https://img/full.jpg',
              alt: 'demo',
              aspectRatio: {width: 800, height: 600},
            },
          ],
        },
      },
      'redthat',
      'https://redth.at',
    )
    expect(withImages.score).toBe(7)
    expect(withImages.pinned).toBe(true)
    expect(withImages.nsfw).toBe(true)
    expect(withImages.hasSelfLabels).toBe(true)
    expect(withImages.topics).toEqual(['News', 'Meta'])
    expect(withImages.embed?.kind).toBe('images')
    expect(withImages.webUrl).toBe(
      'https://redth.at/c/c.redth.at/did%3Aplc%3Aa/3k9',
    )

    const withLink = normalizeRedthPost(
      {
        ...base,
        embed: {
          $type: 'at.redth.forum.defs#linkView',
          uri: 'https://example.com',
          title: 'Example',
        },
      },
      'redthat',
      'https://redth.at',
    )
    expect(withLink.embed).toEqual({
      kind: 'link',
      uri: 'https://example.com',
      title: 'Example',
      description: undefined,
      thumb: undefined,
    })

    const withArticle = normalizeRedthPost(
      {
        ...base,
        embed: {
          $type: 'at.redth.forum.defs#articleView',
          article: 'at://did:plc:writer/site.standard.document/3ka',
          uri: 'https://writer.leaflet.pub/3ka',
          title: 'Long form post',
          publication: {
            uri: 'at://did:plc:writer/site.standard.publication/self',
            name: 'Writer Blog',
          },
        },
      },
      'redthat',
      'https://redth.at',
    )
    expect(withArticle.embed?.kind).toBe('article')
  })

  it('normalizes regular and missing comments', () => {
    const comment = normalizeRedthThreadItem({
      depth: 1,
      comment: {
        $type: 'at.redth.forum.defs#commentView',
        uri: 'at:space/c/t/s/a/col/1',
        cid: 'cid1',
        author: {did: 'did:plc:a', handle: 'a.test'},
        record: {
          text: 'Nice post',
          createdAt: '2027-01-01T00:00:00.000Z',
          reply: {
            parent: {uri: 'parent-uri'},
            root: {uri: 'root-uri'},
          },
        },
        ups: 4,
        downs: 1,
      },
    })
    expect(comment.depth).toBe(1)
    expect(comment.comment?.score).toBe(3)
    expect(comment.comment?.parentUri).toBe('parent-uri')

    const missing = normalizeRedthThreadItem({
      depth: 0,
      comment: {
        $type: 'at.redth.forum.defs#missingComment',
        uri: 'missing-1',
        reason: 'removed',
      },
    })
    expect(missing.missing).toEqual({uri: 'missing-1', reason: 'removed'})
  })
})

describe('threadTree helpers', () => {
  it('collapses nested descendants while preserving siblings', () => {
    const items: ForumCommentItem[] = [
      {depth: 0, uri: 'a'},
      {depth: 1, uri: 'a1'},
      {depth: 2, uri: 'a1i'},
      {depth: 1, uri: 'a2'},
      {depth: 0, uri: 'b'},
    ]
    const collapsed = buildVisibleComments(items, new Set(['a']))
    expect(collapsed).toEqual([
      {item: {depth: 0, uri: 'a'}, collapsed: true, hiddenDescendants: 3},
      {item: {depth: 0, uri: 'b'}, collapsed: false, hiddenDescendants: 0},
    ])

    const innerCollapsed = buildVisibleComments(items, new Set(['a1']))
    expect(innerCollapsed.map(row => row.item.uri)).toEqual([
      'a',
      'a1',
      'a2',
      'b',
    ])
    expect(innerCollapsed[1].hiddenDescendants).toBe(1)
  })

  it('formats compact counts and negative scores', () => {
    expect(formatForumScore(1250, 10)).toBe('1.2k')
    expect(formatForumScore(2, 9)).toBe('-7')
    expect(formatCompactCount(42)).toBe('42')
    expect(formatCompactCount(15400)).toBe('15k')
  })
})

describe('provider registry', () => {
  it('supports registering a second agnostic provider', () => {
    const mockProvider: ForumProvider = {
      id: 'mock-board',
      label: 'Mock Board',
      defaultHost: 'https://mock.board',
      capabilities: {
        voting: 'none',
        nestedComments: true,
        topics: false,
        sorts: ['new'],
        commentSorts: ['new'],
        supportsCommunityDiscovery: false,
        supportsCustomHost: false,
        supportsAuthWrite: false,
      },
      matchesUrl: () => null,
      buildWebUrl: () => undefined,
      listCommunities: async () => ({communities: []}),
      listPosts: async () => ({posts: []}),
      getThread: async () => {
        throw new Error('not implemented')
      },
      resolvePostUri: async () => 'at://mock',
    }
    registerForumProvider(mockProvider)
    expect(getForumProvider('mock-board')?.label).toBe('Mock Board')
    expect(
      listBuiltInForumProviders().some(p => p.id === 'redthat'),
    ).toBe(true)
    expect(
      listBuiltInForumProviders().some(p => p.id === 'mock-board'),
    ).toBe(true)
  })
})

describe('forum Space URI helpers', () => {
  it('builds valid at.redth.forum Space refs and rejects non-DIDs', () => {
    expect(forumSpaceRef('did:plc:community123')).toBe(
      'at:space/did:plc:community123/at.redth.forum/self',
    )
    expect(() => forumSpaceRef('not-a-did')).toThrow()
  })

  it('derives vote rkeys as <authorDid>:<rkey> per at.redth.forum.vote lexicon', () => {
    expect(
      forumVoteRkey(
        'at:space/did:plc:comm/at.redth.forum/self/did:plc:alice/at.redth.forum.post/3k9post',
      ),
    ).toBe('did:plc:alice:3k9post')
    expect(
      forumVoteRkey(
        'at:space/did:plc:comm/at.redth.forum/self/did:plc:bob/at.redth.forum.comment/3k9cmt',
      ),
    ).toBe('did:plc:bob:3k9cmt')
    expect(forumVoteRkey('https://redth.at/c/meta')).toBeUndefined()
    expect(parseSpacePostUri(undefined)).toBeUndefined()
    expect(parseSpacePostUri('')).toBeUndefined()
  })
})
