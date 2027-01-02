import {
  type ConversionIssue,
  type InlineMark,
  type InlineSpan,
} from '../types'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

type RawFacet = {
  index?: {byteStart?: number; byteEnd?: number}
  features?: Array<Record<string, unknown>>
}

const KNOWN_MARKS: Readonly<Record<string, InlineMark>> = {
  bold: 'bold',
  strong: 'bold',
  italic: 'italic',
  emphasis: 'italic',
  code: 'code',
  inlineCode: 'code',
  strikethrough: 'strikethrough',
  underline: 'underline',
  highlight: 'highlight',
}

function parseFacetFeature(
  feature: Record<string, unknown>,
  target: {
    marks: Set<InlineMark>
    link?: string
    mentionDid?: string
    atUri?: string
  },
) {
  const type = typeof feature.$type === 'string' ? feature.$type : ''
  const hashIdx = type.indexOf('#')
  const kind = hashIdx >= 0 ? type.slice(hashIdx + 1) : ''

  if (kind in KNOWN_MARKS) {
    target.marks.add(KNOWN_MARKS[kind])
    return
  }
  if (kind === 'link' && typeof feature.uri === 'string') {
    target.link = feature.uri
    return
  }
  if (
    (kind === 'didMention' || kind === 'mention') &&
    typeof feature.did === 'string'
  ) {
    target.mentionDid = feature.did
    return
  }
  if (kind === 'atMention') {
    if (typeof feature.atURI === 'string') target.atUri = feature.atURI
    else if (typeof feature.atUri === 'string') target.atUri = feature.atUri
    else if (typeof feature.uri === 'string') target.atUri = feature.uri
  }
}

/**
 * Converts plaintext + ATProto UTF-8 byte-indexed facets from any of the Big 3
 * (`pub.leaflet`, `blog.pckt`, `app.offprint`) or `app.bsky` into normalized
 * inline spans.
 */
export function textAndFacetsToSpans(
  plaintext: string,
  facets: unknown,
): InlineSpan[] {
  if (!plaintext) return []
  if (!Array.isArray(facets) || facets.length === 0) {
    return [{text: plaintext}]
  }

  const bytes = encoder.encode(plaintext)
  const validFacets: Array<{
    start: number
    end: number
    features: Array<Record<string, unknown>>
  }> = []
  const boundaries = new Set<number>([0, bytes.length])

  for (const item of facets as RawFacet[]) {
    const rawStart = item?.index?.byteStart
    const rawEnd = item?.index?.byteEnd
    if (
      typeof rawStart !== 'number' ||
      typeof rawEnd !== 'number' ||
      !Array.isArray(item.features)
    ) {
      continue
    }
    const start = Math.max(0, Math.min(bytes.length, Math.floor(rawStart)))
    const end = Math.max(0, Math.min(bytes.length, Math.floor(rawEnd)))
    if (end <= start) continue
    validFacets.push({start, end, features: item.features})
    boundaries.add(start)
    boundaries.add(end)
  }

  if (validFacets.length === 0) {
    return [{text: plaintext}]
  }

  const sorted = Array.from(boundaries).sort((a, b) => a - b)
  const spans: InlineSpan[] = []

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i]
    const end = sorted[i + 1]
    if (end <= start) continue
    const sliceText = decoder.decode(bytes.subarray(start, end))
    if (!sliceText) continue

    const state: {
      marks: Set<InlineMark>
      link?: string
      mentionDid?: string
      atUri?: string
    } = {marks: new Set()}

    for (const facet of validFacets) {
      if (facet.start <= start && facet.end >= end) {
        for (const feature of facet.features) {
          if (feature && typeof feature === 'object') {
            parseFacetFeature(feature, state)
          }
        }
      }
    }

    const span: InlineSpan = {text: sliceText}
    if (state.marks.size > 0) span.marks = Array.from(state.marks)
    if (state.link) span.link = state.link
    if (state.mentionDid) span.mentionDid = state.mentionDid
    if (state.atUri) span.atUri = state.atUri
    spans.push(span)
  }

  return spans
}

const DIALECT_PREFIX: Record<'leaflet' | 'pckt' | 'offprint', string> = {
  leaflet: 'pub.leaflet.richtext.facet',
  pckt: 'blog.pckt.richtext.facet',
  offprint: 'app.offprint.richtext.facet',
}

const DIALECT_MARKS: Record<
  'leaflet' | 'pckt' | 'offprint',
  Partial<Record<InlineMark, string>>
> = {
  leaflet: {
    bold: 'bold',
    italic: 'italic',
    code: 'code',
    strikethrough: 'strikethrough',
    underline: 'underline',
    highlight: 'highlight',
  },
  pckt: {
    bold: 'bold',
    italic: 'italic',
    code: 'code',
    strikethrough: 'strikethrough',
    underline: 'underline',
    highlight: 'highlight',
  },
  offprint: {
    bold: 'bold',
    italic: 'italic',
    code: 'code',
    strikethrough: 'strikethrough',
    underline: 'underline',
    highlight: 'highlight',
  },
}

/**
 * Emits plaintext + UTF-8 byte-indexed facets using the target dialect's
 * native `$type` feature names.
 */
export function spansToTextAndFacets(
  spans: readonly InlineSpan[],
  dialect: 'leaflet' | 'pckt' | 'offprint',
): {plaintext: string; facets: Array<Record<string, unknown>>; issues: ConversionIssue[]} {
  const prefix = DIALECT_PREFIX[dialect]
  const markMap = DIALECT_MARKS[dialect]
  const issues: ConversionIssue[] = []
  const facets: Array<Record<string, unknown>> = []
  const parts: string[] = []
  let byteOffset = 0

  for (const span of spans) {
    if (!span.text) continue
    const spanBytes = encoder.encode(span.text)
    const byteStart = byteOffset
    const byteEnd = byteOffset + spanBytes.length
    parts.push(span.text)
    byteOffset = byteEnd

    const features: Array<Record<string, unknown>> = []
    if (span.marks) {
      for (const mark of span.marks) {
        const mapped = markMap[mark]
        if (mapped) {
          features.push({$type: `${prefix}#${mapped}`})
        } else {
          issues.push({
            severity: 'lossy',
            blockKind: `mark:${mark}`,
            message: `${dialect} does not support ${mark} formatting`,
          })
        }
      }
    }
    if (span.link) {
      features.push({$type: `${prefix}#link`, uri: span.link})
    }
    if (span.mentionDid) {
      features.push({$type: `${prefix}#didMention`, did: span.mentionDid})
    }
    if (span.atUri) {
      features.push({$type: `${prefix}#atMention`, atURI: span.atUri})
    }

    if (features.length > 0) {
      facets.push({
        index: {byteStart, byteEnd},
        features,
      })
    }
  }

  return {
    plaintext: parts.join(''),
    facets,
    issues,
  }
}

export function spansToPlaintext(spans: readonly InlineSpan[]): string {
  return spans.map(s => s.text).join('')
}
