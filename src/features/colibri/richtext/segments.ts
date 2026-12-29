import {type Facet} from '@colibri-social/sdk'

export type RichTextFeature = Facet['features'][number]

export type NormalizedFacet = {
  start: number
  end: number
  features: RichTextFeature[]
}

export type RichTextSegment = {
  start: number
  end: number
  text: string
  features: RichTextFeature[]
}

function featureKey(feature: RichTextFeature) {
  return JSON.stringify(feature)
}

/**
 * Merges facets with the same byte range, dedupes features, and sorts by
 * position. Colibri facets can overlap and repeat features; renderers need one
 * deterministic list.
 */
export function normalizeFacets(
  facets: readonly Facet[] | undefined,
): NormalizedFacet[] {
  const byRange = new Map<string, NormalizedFacet>()
  for (const facet of facets ?? []) {
    const start = facet.index.byteStart
    const end = facet.index.byteEnd
    if (end <= start) continue
    const key = `${start}:${end}`
    const existing = byRange.get(key) ?? {start, end, features: []}
    const seen = new Set(existing.features.map(featureKey))
    for (const feature of facet.features) {
      const id = featureKey(feature)
      if (seen.has(id)) continue
      seen.add(id)
      existing.features.push(feature)
    }
    byRange.set(key, existing)
  }
  return [...byRange.values()].sort(
    (left, right) => left.start - right.start || left.end - right.end,
  )
}

/**
 * Splits text by facet byte boundaries and attaches every feature that covers
 * each segment. Byte offsets are UTF-8, not UTF-16 code units.
 */
export function buildRichTextSegments(
  text: string,
  facets: readonly Facet[] | undefined,
): RichTextSegment[] {
  const bytes = new TextEncoder().encode(text)
  const normalized = normalizeFacets(facets)
  const boundaries = new Set<number>([0, bytes.length])
  for (const facet of normalized) {
    if (facet.start >= 0 && facet.start <= bytes.length) {
      boundaries.add(facet.start)
    }
    if (facet.end >= 0 && facet.end <= bytes.length) {
      boundaries.add(facet.end)
    }
  }
  const ordered = [...boundaries].sort((a, b) => a - b)
  const decoder = new TextDecoder()
  const segments: RichTextSegment[] = []
  for (let index = 0; index < ordered.length - 1; index++) {
    const start = ordered[index]
    const end = ordered[index + 1]
    if (end <= start) continue
    const features: RichTextFeature[] = []
    const seen = new Set<string>()
    for (const facet of normalized) {
      if (facet.start > start || facet.end < end) continue
      for (const feature of facet.features) {
        const id = featureKey(feature)
        if (seen.has(id)) continue
        seen.add(id)
        features.push(feature)
      }
    }
    segments.push({
      start,
      end,
      text: decoder.decode(bytes.slice(start, end)),
      features,
    })
  }
  return segments
}

export function kindOf(feature: RichTextFeature) {
  return feature.$type?.split('#')[1] ?? ''
}

/** Block features, strongest first. A range renders as only one of them. */
const BLOCK_KINDS = ['quote', 'codeblock', 'heading', 'list', 'subtext']

export function blockFeature(features: RichTextFeature[]) {
  for (const kind of BLOCK_KINDS) {
    const block = features.find(feature => kindOf(feature) === kind)
    if (block) return block
  }
  return undefined
}

export type RichTextGroup = {
  block: RichTextFeature | undefined
  segments: RichTextSegment[]
}

function textOf(group: RichTextGroup) {
  return group.segments.map(segment => segment.text).join('')
}

/**
 * Splits segments into the blocks they are laid out as. Marks inside a block
 * don't split it, and neighboring quote lines become one quote, because some
 * clients and bridges write a facet for every line.
 */
export function groupSegments(
  segments: readonly RichTextSegment[],
): RichTextGroup[] {
  const groups: RichTextGroup[] = []
  for (const segment of segments) {
    const block = blockFeature(segment.features)
    const last = groups[groups.length - 1]
    // Every segment of a facet shares its feature object.
    if (last && last.block === block) {
      last.segments.push(segment)
      continue
    }
    if (block && kindOf(block) === 'quote' && last) {
      const newline = !last.block && textOf(last) === '\n' ? last : undefined
      const quote = newline ? groups[groups.length - 2] : last
      if (quote?.block && kindOf(quote.block) === 'quote') {
        if (newline) {
          groups.pop()
          quote.segments.push(...newline.segments)
        }
        quote.segments.push(segment)
        continue
      }
    }
    groups.push({block, segments: [segment]})
  }

  // Blocks already start on their own row, so the newline that separates one
  // from plain text would show up as an empty line.
  return groups.flatMap((group, index) => {
    if (group.block) return [group]
    const afterBlock = !!groups[index - 1]?.block
    const beforeBlock = !!groups[index + 1]?.block
    if ((afterBlock || beforeBlock) && !textOf(group).trim()) return []
    const trimmed = group.segments.map(segment => ({...segment}))
    const first = trimmed[0]
    const final = trimmed[trimmed.length - 1]
    if (afterBlock) first.text = first.text.replace(/^\n/, '')
    if (beforeBlock) final.text = final.text.replace(/\n$/, '')
    return [{block: undefined, segments: trimmed}]
  })
}
