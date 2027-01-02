import {describe, expect, it} from '@jest/globals'

import {
  computeReplyCustomScore,
  DISLIKE_DEMOTE_THRESHOLD,
  DISLIKE_PENALTY_WEIGHT,
  getDemotedReplyRulesForPost,
  getDisplayCosine,
  makeReplyLabelRuleKey,
  makeReplyLabelRuleRkey,
  REPLY_SORT_PRESETS,
  resolveAtmosphereTarget,
  sortThreadReplyGroups,
} from '../pure'
import {type ForYouRankedReply, type ReplyLabelRule} from '../types'

function makeRanked(
  uri: string,
  overrides: Partial<ForYouRankedReply> = {},
): ForYouRankedReply {
  return {
    uri,
    score: 0.5,
    scored: true,
    likers_used: 3,
    author_used: true,
    ...overrides,
  }
}

describe('foryou reply scoring', () => {
  it('scores disliked replies to -1e6 and unscored replies to null', () => {
    expect(
      computeReplyCustomScore(
        makeRanked('at://a', {disliked: true}),
        REPLY_SORT_PRESETS.listnet.weights,
      ),
    ).toBe(-1e6)
    expect(
      computeReplyCustomScore(
        makeRanked('at://b', {scored: false}),
        REPLY_SORT_PRESETS.listnet.weights,
      ),
    ).toBeNull()
  })

  it('computes custom feature dot products and applies dislike cosine penalty', () => {
    const ranked = makeRanked('at://c', {
      dislike_cos: DISLIKE_DEMOTE_THRESHOLD + 0.1,
      features: {als_cos: 1.0, log1p_likes: 2.0},
    })
    const score = computeReplyCustomScore(ranked, {als_cos: 1.4, log1p_likes: 0.5})
    const expected = 1.4 * 1.0 + 0.5 * 2.0 - DISLIKE_PENALTY_WEIGHT * 0.1
    expect(score).toBeCloseTo(expected, 6)
    expect(getDisplayCosine(ranked)).toBe(1.0)
  })
})

describe('foryou reply grouping and sorting', () => {
  type Item = {
    type: string
    uri?: string
    depth?: number
    authorDid?: string
  }

  const getMeta = (item: Item) => item

  it('keeps parents/anchor/tail intact, pins root author, pushes collapsed/demoted down, and sorts by score', () => {
    const items: Item[] = [
      {type: 'threadPost', uri: 'parent', depth: -1, authorDid: 'did:p'},
      {type: 'threadPost', uri: 'anchor', depth: 0, authorDid: 'did:op'},
      {type: 'threadPost', uri: 'low', depth: 1, authorDid: 'did:low'},
      {type: 'threadPost', uri: 'low-child', depth: 2, authorDid: 'did:c1'},
      {type: 'threadPost', uri: 'demoted', depth: 1, authorDid: 'did:dem'},
      {type: 'threadPost', uri: 'collapsed', depth: 1, authorDid: 'did:col'},
      {type: 'threadPost', uri: 'collapsed-child', depth: 2, authorDid: 'did:c2'},
      {type: 'threadPost', uri: 'high', depth: 1, authorDid: 'did:high'},
      {type: 'threadPost', uri: 'tie-a', depth: 1, authorDid: 'did:ta'},
      {type: 'threadPost', uri: 'tie-b', depth: 1, authorDid: 'did:tb'},
      {type: 'threadPost', uri: 'op-reply', depth: 1, authorDid: 'did:op'},
      {type: 'readMore', uri: 'more'},
    ]

    const scoresByUri = new Map<string, number>([
      ['low', 0.1],
      ['high', 0.9],
      ['tie-a', 0.5],
      ['tie-b', 0.5],
      ['demoted', 0.99],
      ['collapsed', 0.95],
      ['op-reply', 0.0],
    ])
    const metaByUri = new Map<string, ForYouRankedReply>([
      ['collapsed', makeRanked('collapsed', {collapse: true})],
    ])

    const {sortedItems, collapsedChildCountByUri} = sortThreadReplyGroups({
      items,
      getMeta,
      scoresByUri,
      metaByUri,
      revealedUris: new Set(),
      rootAuthorDid: 'did:op',
      demotedUris: new Set(['demoted']),
      applyPersonalizedOrder: true,
    })

    expect(sortedItems.map(i => i.uri)).toEqual([
      'parent',
      'anchor',
      'op-reply',
      'high',
      'tie-a',
      'tie-b',
      'low',
      'low-child',
      'demoted',
      'collapsed',
      'more',
    ])
    expect(collapsedChildCountByUri.get('collapsed')).toBe(1)
  })
})

describe('foryou Personal Space label rules', () => {
  it('derives deterministic dual FNV-1a rkeys and distinguishes self from labelers', () => {
    const rkey1 = makeReplyLabelRuleRkey('did:plc:lbl', 'bot')
    const rkey2 = makeReplyLabelRuleRkey('did:plc:lbl', 'bot')
    const selfRkey = makeReplyLabelRuleRkey(undefined, 'bot')
    expect(rkey1).toBe(rkey2)
    expect(rkey1.startsWith('rlr-')).toBe(true)
    expect(rkey1).not.toBe(selfRkey)
  })

  it('matches author, post, and self labels while ignoring negated labels', () => {
    const botRule: ReplyLabelRule = {
      rkey: makeReplyLabelRuleRkey('did:plc:bottags', 'bot'),
      labelerDid: 'did:plc:bottags',
      label: 'bot',
      action: 'demote',
      createdAt: '2027-01-01T00:00:00.000Z',
    }
    const selfNsfwRule: ReplyLabelRule = {
      rkey: makeReplyLabelRuleRkey(undefined, 'nsfw'),
      label: 'nsfw',
      action: 'demote',
      createdAt: '2027-01-01T00:00:00.000Z',
    }
    const rulesByKey = new Map<string, ReplyLabelRule>([
      [makeReplyLabelRuleKey('did:plc:bottags', 'bot'), botRule],
      [makeReplyLabelRuleKey(undefined, 'nsfw'), selfNsfwRule],
    ])

    const matched = getDemotedReplyRulesForPost(
      {
        author: {
          did: 'did:plc:alice',
          labels: [
            {src: 'did:plc:bottags', val: 'bot'},
            {src: 'did:plc:bottags', val: 'bot', neg: true},
          ],
        },
        labels: [
          {src: 'did:plc:alice', val: 'nsfw'},
          {src: 'did:plc:other', val: 'nsfw'},
        ],
      },
      rulesByKey,
    )
    expect(matched.map(r => r.label).sort()).toEqual(['bot', 'nsfw'])

    const negatedOnly = getDemotedReplyRulesForPost(
      {
        author: {
          did: 'did:plc:bob',
          labels: [{src: 'did:plc:bottags', val: 'bot', neg: true}],
        },
      },
      rulesByKey,
    )
    expect(negatedOnly).toEqual([])
  })
})

describe('foryou Atmosphere target router', () => {
  it('routes articles, posts, events, tangled repos, and fallback records properly', () => {
    expect(
      resolveAtmosphereTarget(
        'at://did:plc:w/site.standard.document/3k1',
        {url: 'https://w.leaflet.pub/3k1'},
        'writer.bsky.social',
      ),
    ).toEqual({
      kind: 'article',
      to: '/articles/doc/did%3Aplc%3Aw/3k1?url=https%3A%2F%2Fw.leaflet.pub%2F3k1',
    })
    expect(
      resolveAtmosphereTarget(
        'at://did:plc:w/pub.leaflet.document/3k2',
        undefined,
        'writer.bsky.social',
      ),
    ).toEqual({
      kind: 'article',
      to: '/articles/doc/did%3Aplc%3Aw/3k2',
    })
    expect(
      resolveAtmosphereTarget(
        'at://did:plc:a/app.bsky.feed.post/3k3',
        undefined,
        'alice.test',
      ),
    ).toEqual({
      kind: 'post',
      to: '/profile/alice.test/post/3k3',
    })
    expect(
      resolveAtmosphereTarget(
        'at://did:plc:dev/sh.tangled.repo/3k4',
        {name: 'purrsky'},
        'dev.test',
      ),
    ).toEqual({
      kind: 'external',
      url: 'https://tangled.sh/@dev.test/purrsky',
    })
    expect(
      resolveAtmosphereTarget(
        'at://did:plc:x/buzz.bookhive.book/3k5',
        {title: 'Dune'},
        'reader.test',
      ),
    ).toEqual({
      kind: 'external',
      url: 'https://pdsls.dev/at://did:plc:x/buzz.bookhive.book/3k5',
    })
  })
})
