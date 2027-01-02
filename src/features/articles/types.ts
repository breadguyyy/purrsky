export type StandardFormat = 'leaflet' | 'pckt' | 'offprint' | 'markpub'

export type InlineMark =
  | 'bold'
  | 'italic'
  | 'code'
  | 'strikethrough'
  | 'underline'
  | 'highlight'

export type InlineSpan = {
  text: string
  marks?: InlineMark[]
  link?: string
  mentionDid?: string
  atUri?: string
}

export type ArticleListItem = {
  spans: InlineSpan[]
  checked?: boolean
  children?: ArticleListItem[]
}

export type ArticleBlock =
  | {kind: 'heading'; level: 1 | 2 | 3 | 4; spans: InlineSpan[]}
  | {kind: 'paragraph'; spans: InlineSpan[]}
  | {kind: 'blockquote'; spans: InlineSpan[]}
  | {kind: 'callout'; title?: string; spans: InlineSpan[]}
  | {kind: 'code'; code: string; language?: string}
  | {kind: 'list'; ordered: boolean; items: ArticleListItem[]}
  | {kind: 'hr'}
  | {
      kind: 'image'
      src: string
      alt: string
      blob?: Record<string, unknown>
      aspectRatio?: {width: number; height: number}
    }
  | {
      kind: 'website'
      uri: string
      title?: string
      description?: string
      thumb?: string
    }
  | {kind: 'bskyPost'; uri: string; cid?: string}
  | {kind: 'unknown'; type: string; fallbackText?: string}

export type ConversionIssue = {
  severity: 'lossy' | 'unsupported'
  blockKind: string
  message: string
}

export type AuthorProfile = {
  did: string
  handle?: string
  displayName?: string
  avatar?: string
}

export type StandardPublication = {
  uri: string
  cid?: string
  did: string
  rkey: string
  name: string
  url: string
  description?: string
  icon?: string
  format: StandardFormat
}

export type StandardDocument = {
  uri: string
  cid?: string
  did: string
  rkey: string
  site: string
  title: string
  description?: string
  path?: string
  canonicalUrl?: string
  coverUrl?: string
  tags: string[]
  publishedAt: string
  updatedAt?: string
  bskyPostRef?: {uri: string; cid: string}
  contentType?: string
  format: StandardFormat
  blocks: ArticleBlock[]
  textContent: string
  readingMinutes: number
  publication?: StandardPublication
}
