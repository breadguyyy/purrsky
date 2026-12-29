import {type Facet} from '@colibri-social/sdk'

import {buildRichTextSegments, groupSegments} from './segments'

it('splits UTF-8 byte ranges for emoji and accented text', () => {
  const text = 'hi 😀 café'
  const bytes = new TextEncoder().encode(text)
  const emojiStart = 3
  const emojiEnd = emojiStart + new TextEncoder().encode('😀').length
  const facets: Facet[] = [
    {
      index: {byteStart: emojiStart, byteEnd: emojiEnd},
      features: [
        {$type: 'social.colibri.beta.richtext.facet#bold'},
        {$type: 'social.colibri.beta.richtext.facet#italic'},
      ],
    },
    {
      index: {byteStart: emojiStart, byteEnd: bytes.length},
      features: [{$type: 'social.colibri.beta.richtext.facet#italic'}],
    },
  ]
  const segments = buildRichTextSegments(text, facets)
  expect(segments.map(segment => segment.text).join('')).toBe(text)
  const emoji = segments.find(segment => segment.text === '😀')
  expect(emoji?.features.map(feature => feature.$type?.split('#')[1]).sort()).toEqual(
    ['bold', 'italic'],
  )
  const accented = segments.find(segment => segment.text.includes('é'))
  expect(accented?.features.map(feature => feature.$type?.split('#')[1])).toEqual([
    'italic',
  ])
})

it('merges duplicate facet ranges and ignores empty ranges', () => {
  const text = 'hello'
  const segments = buildRichTextSegments(text, [
    {
      index: {byteStart: 0, byteEnd: 5},
      features: [{$type: 'social.colibri.beta.richtext.facet#bold'}],
    },
    {
      index: {byteStart: 0, byteEnd: 5},
      features: [{$type: 'social.colibri.beta.richtext.facet#bold'}],
    },
    {
      index: {byteStart: 2, byteEnd: 2},
      features: [{$type: 'social.colibri.beta.richtext.facet#italic'}],
    },
  ])
  expect(segments).toHaveLength(1)
  expect(segments[0]?.features).toHaveLength(1)
})

describe('groupSegments', () => {
  /** Every match of a pattern gets its own facet of the given kind. */
  function facetsFor(text: string, marks: [RegExp, string][]): Facet[] {
    return marks.flatMap(([pattern, kind]) =>
      [...text.matchAll(pattern)].map(match => ({
        index: {byteStart: match.index, byteEnd: match.index + match[0].length},
        features: [
          {$type: `social.colibri.beta.richtext.facet#${kind}`} as never,
        ],
      })),
    )
  }
  function blocks(text: string, marks: [RegExp, string][]) {
    return groupSegments(
      buildRichTextSegments(text, facetsFor(text, marks)),
    ).map(group => [
      group.block?.$type?.split('#')[1],
      group.segments.map(segment => segment.text).join(''),
    ])
  }

  it('keeps a quote whole when part of it is formatted', () => {
    expect(
      blocks('one bold\ntwo', [
        [/one bold\ntwo/g, 'quote'],
        [/bold/g, 'bold'],
      ]),
    ).toEqual([['quote', 'one bold\ntwo']])
  })

  it('joins quote lines that each have their own facet', () => {
    expect(blocks('q1\nq2\nq3', [[/q\d/g, 'quote']])).toEqual([
      ['quote', 'q1\nq2\nq3'],
    ])
    expect(blocks('q1\nq2', [[/q\d\n?/g, 'quote']])).toEqual([
      ['quote', 'q1\nq2'],
    ])
  })

  it('leaves quotes apart when a blank line separates them', () => {
    expect(blocks('q1\n\nq2', [[/q\d/g, 'quote']])).toEqual([
      ['quote', 'q1'],
      ['quote', 'q2'],
    ])
  })

  it('adds no empty line between a quote and the text around it', () => {
    expect(blocks('before\nq1\nafter', [[/q\d/g, 'quote']])).toEqual([
      [undefined, 'before'],
      ['quote', 'q1'],
      [undefined, 'after'],
    ])
  })

  it('keeps list items separate', () => {
    expect(blocks('i1\ni2', [[/i\d/g, 'list']])).toEqual([
      ['list', 'i1'],
      ['list', 'i2'],
    ])
  })
})
