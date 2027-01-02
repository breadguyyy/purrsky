import {describe, expect, it} from '@jest/globals'

import {emitStandardContent} from '../formats/emit'
import {spansToTextAndFacets, textAndFacetsToSpans} from '../formats/facets'
import {
  blocksToMarkdown,
  blocksToPlaintext,
  estimateReadingMinutes,
  markdownToBlocks,
} from '../formats/markdown'
import {
  normalizeDocumentRecord,
  normalizePublicationRecord,
  parseStandardDocumentContent,
} from '../formats/parse'
import {type ArticleBlock} from '../types'
import {
  detectPublicationFormat,
  joinCanonicalUrl,
  makeArticleComposerLink,
  makeArticleReaderLink,
  parseAtRecordUri,
  slugifyTitle,
} from '../url'

describe('articles url helpers', () => {
  it('parses valid AT record URIs and rejects invalid inputs', () => {
    expect(
      parseAtRecordUri(
        'at://did:plc:7ztoas5m6664r5bwab56byec/site.standard.document/3mv6tdsgyqs2d',
      ),
    ).toEqual({
      did: 'did:plc:7ztoas5m6664r5bwab56byec',
      collection: 'site.standard.document',
      rkey: '3mv6tdsgyqs2d',
    })
    expect(parseAtRecordUri('https://example.com/a/b')).toBeUndefined()
    expect(parseAtRecordUri('at://did:plc:abc/only-two')).toBeUndefined()
    expect(parseAtRecordUri('at://did:plc:abc//rkey')).toBeUndefined()
    expect(parseAtRecordUri(undefined)).toBeUndefined()
    expect(parseAtRecordUri('')).toBeUndefined()
  })

  it('detects Big 3 publication formats by host and falls back to markpub', () => {
    expect(detectPublicationFormat('https://alice.leaflet.pub')).toBe('leaflet')
    expect(detectPublicationFormat('https://leaflet.pub/p/test')).toBe('leaflet')
    expect(detectPublicationFormat('https://pckt.blog')).toBe('pckt')
    expect(detectPublicationFormat('https://notes.pckt.blog')).toBe('pckt')
    expect(detectPublicationFormat('https://offprint.app/blog')).toBe('offprint')
    expect(detectPublicationFormat('https://myblog.example')).toBe('markpub')
    expect(detectPublicationFormat(undefined)).toBe('markpub')
    expect(detectPublicationFormat('not a url')).toBe('markpub')
  })

  it('builds reader and composer links with encoded parameters', () => {
    expect(
      makeArticleReaderLink({
        did: 'did:plc:abc',
        rkey: 'rkey1',
        webUrl: 'https://alice.leaflet.pub/hello?x=1',
      }),
    ).toBe(
      '/articles/doc/did%3Aplc%3Aabc/rkey1?url=https%3A%2F%2Falice.leaflet.pub%2Fhello%3Fx%3D1',
    )
    expect(makeArticleReaderLink({did: 'did:plc:abc', rkey: 'rkey1'})).toBe(
      '/articles/doc/did%3Aplc%3Aabc/rkey1',
    )
    expect(makeArticleComposerLink()).toBe('/articles/new')
    expect(
      makeArticleComposerLink({
        publicationUri: 'at://did:plc:abc/site.standard.publication/pub1',
        editRkey: 'doc1',
      }),
    ).toBe(
      '/articles/new?publicationUri=at%3A%2F%2Fdid%3Aplc%3Aabc%2Fsite.standard.publication%2Fpub1&editRkey=doc1',
    )
  })

  it('slugifies titles and joins canonical URLs', () => {
    expect(slugifyTitle('Café & Notes: 2027!')).toBe('/cafe-notes-2027')
    expect(slugifyTitle('!!!', 'rkey99')).toBe('/rkey99')
    expect(slugifyTitle('!!!')).toBe('/post')
    expect(joinCanonicalUrl('https://example.com/', '/hello')).toBe(
      'https://example.com/hello',
    )
    expect(joinCanonicalUrl('https://example.com', 'hello')).toBe(
      'https://example.com/hello',
    )
    expect(joinCanonicalUrl('at://did:plc:abc/pub/1', '/hello')).toBeUndefined()
  })
})

describe('UTF-8 byte-indexed facets', () => {
  it('round-trips multi-byte emoji offsets across Leaflet, pckt, and Offprint', () => {
    const spans = [
      {text: 'Hi 🚀 '},
      {text: 'bold', marks: ['bold' as const]},
      {text: ' and '},
      {text: 'link', link: 'https://standard.site'},
      {text: ' ✨'},
    ]
    const enc = new TextEncoder()
    const prefixBytes = enc.encode('Hi 🚀 ').length
    const boldBytes = enc.encode('bold').length

    for (const dialect of ['leaflet', 'pckt', 'offprint'] as const) {
      const {plaintext, facets, issues} = spansToTextAndFacets(spans, dialect)
      expect(issues).toEqual([])
      expect(plaintext).toBe('Hi 🚀 bold and link ✨')
      expect(facets[0].index).toEqual({
        byteStart: prefixBytes,
        byteEnd: prefixBytes + boldBytes,
      })

      const parsed = textAndFacetsToSpans(plaintext, facets)
      expect(parsed.find(s => s.text === 'bold')?.marks).toContain('bold')
      expect(parsed.find(s => s.text === 'link')?.link).toBe(
        'https://standard.site',
      )
    }
  })

  it('normalizes dialect-specific facet feature aliases', () => {
    const text = 'hey @bob'
    const spans = textAndFacetsToSpans(text, [
      {
        index: {byteStart: 4, byteEnd: 8},
        features: [
          {$type: 'pub.leaflet.richtext.facet#emphasis'},
          {$type: 'app.bsky.richtext.facet#mention', did: 'did:plc:bob'},
        ],
      },
    ])
    expect(spans[1]).toEqual({
      text: '@bob',
      marks: ['italic'],
      mentionDid: 'did:plc:bob',
    })
  })
})

describe('markdown conversion', () => {
  it('parses and serializes headings, lists, quotes, code, images, and hr', () => {
    const md = [
      '# Hello **World**',
      '',
      'A paragraph with *italic*, ~~strike~~, `code`, and [link](https://example.com).',
      '',
      '> Quoted line',
      '',
      '- [x] Done task',
      '- [ ] Open task',
      '',
      '1. First',
      '2. Second',
      '',
      '```ts',
      'const x = 1',
      '```',
      '',
      '![Cover](https://example.com/a.png)',
      '',
      '---',
    ].join('\n')

    const blocks = markdownToBlocks(md)
    expect(blocks.map(b => b.kind)).toEqual([
      'heading',
      'paragraph',
      'blockquote',
      'list',
      'list',
      'code',
      'image',
      'hr',
    ])
    expect(blocksToMarkdown(blocks)).toContain('# Hello **World**')
    expect(blocksToMarkdown(blocks)).toContain('- [x] Done task')
    expect(blocksToPlaintext(blocks)).toContain('const x = 1')
    expect(estimateReadingMinutes('word '.repeat(450))).toBe(3)
    expect(estimateReadingMinutes('short')).toBe(1)
  })
})

describe('standard.site format parsing and emitting', () => {
  const sampleBlocks: ArticleBlock[] = [
    {kind: 'heading', level: 2, spans: [{text: 'Section'}]},
    {
      kind: 'paragraph',
      spans: [
        {text: 'Read '},
        {text: 'more', marks: ['bold'], link: 'https://standard.site'},
      ],
    },
    {kind: 'callout', title: 'Note', spans: [{text: 'Careful'}]},
    {
      kind: 'image',
      src: 'https://example.com/ext.png',
      alt: 'External pic',
    },
    {kind: 'unknown', type: 'org.custom.widget', fallbackText: 'fallback'},
  ]

  it('emits Leaflet, pckt, Offprint, and Markpub with accurate conversion issues', () => {
    const leaflet = emitStandardContent(sampleBlocks, 'leaflet')
    expect(leaflet.content.$type).toBe('pub.leaflet.content')
    expect(leaflet.issues.some(i => i.blockKind === 'callout')).toBe(true)
    expect(leaflet.issues.some(i => i.blockKind === 'image')).toBe(true)
    expect(leaflet.issues.some(i => i.severity === 'unsupported')).toBe(true)

    const pckt = emitStandardContent(sampleBlocks, 'pckt')
    expect(pckt.content.$type).toBe('blog.pckt.content')
    expect(pckt.issues.some(i => i.blockKind === 'callout')).toBe(true)

    const offprint = emitStandardContent(sampleBlocks, 'offprint')
    expect(offprint.content.$type).toBe('app.offprint.content')
    expect(offprint.issues.some(i => i.blockKind === 'callout')).toBe(false)
    expect(offprint.issues.some(i => i.blockKind === 'image')).toBe(true)

    const markpub = emitStandardContent(
      [
        ...sampleBlocks,
        {
          kind: 'image',
          src: 'https://pds/blob',
          alt: 'Blob pic',
          blob: {$type: 'blob', ref: {$link: 'bafkrei123'}},
        },
      ],
      'markpub',
    )
    expect(markpub.content.$type).toBe('at.markpub.markdown')
    expect(markpub.issues.some(i => i.blockKind === 'image')).toBe(true)
    expect(markpub.issues.some(i => i.blockKind === 'org.custom.widget')).toBe(
      true,
    )
  })

  it('round-trips emitted blocks through parseStandardDocumentContent', () => {
    const cleanBlocks: ArticleBlock[] = [
      {kind: 'heading', level: 1, spans: [{text: 'Title'}]},
      {
        kind: 'paragraph',
        spans: [
          {text: 'Hello '},
          {text: 'ATProto', marks: ['bold']},
          {text: ' 🚀'},
        ],
      },
      {kind: 'code', code: 'echo hi', language: 'sh'},
      {kind: 'hr'},
      {
        kind: 'list',
        ordered: false,
        items: [{spans: [{text: 'Item one'}]}],
      },
      {
        kind: 'website',
        uri: 'https://standard.site',
        title: 'Standard.site',
      },
      {
        kind: 'bskyPost',
        uri: 'at://did:plc:abc/app.bsky.feed.post/123',
        cid: 'bafy123',
      },
    ]

    for (const format of ['leaflet', 'pckt', 'offprint', 'markpub'] as const) {
      const {content} = emitStandardContent(cleanBlocks, format)
      const parsed = parseStandardDocumentContent({
        did: 'did:plc:test',
        pdsEndpoint: 'https://pds.example',
        content,
      })
      expect(parsed.format).toBe(format)
      expect(parsed.blocks.length).toBeGreaterThanOrEqual(5)
    }
  })

  it('normalizes publication and document records including textContent fallback', () => {
    const pub = normalizePublicationRecord(
      'at://did:plc:abc/site.standard.publication/self',
      'bafypub',
      {url: 'https://notes.pckt.blog'},
      'did:plc:abc',
      'https://pds.example',
    )
    expect(pub.name).toBe('https://notes.pckt.blog')
    expect(pub.format).toBe('pckt')

    const doc = normalizeDocumentRecord(
      'at://did:plc:abc/site.standard.document/doc1',
      'bafydoc',
      {
        site: pub.uri,
        title: 'Fallback Post',
        path: '/fallback-post',
        textContent: 'First para\n\nSecond para',
        publishedAt: '2026-12-01T00:00:00.000Z',
      },
      'did:plc:abc',
      'https://pds.example',
      pub,
    )
    expect(doc.canonicalUrl).toBe('https://notes.pckt.blog/fallback-post')
    expect(doc.blocks).toHaveLength(2)
    expect(doc.blocks[0].kind).toBe('paragraph')
  })
})
