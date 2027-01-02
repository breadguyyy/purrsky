import {
  type ArticleBlock,
  type ArticleListItem,
  type StandardDocument,
  type StandardFormat,
  type StandardPublication,
} from '../types'
import {
  detectPublicationFormat,
  joinCanonicalUrl,
  parseAtRecordUri,
} from '../url'
import {textAndFacetsToSpans} from './facets'
import {
  blocksToPlaintext,
  estimateReadingMinutes,
  markdownToBlocks,
} from './markdown'

type UnknownRecord = Record<string, unknown>

function asRecord(value: unknown): UnknownRecord | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asHeadingLevel(value: unknown): 1 | 2 | 3 | 4 {
  const num = asNumber(value) ?? 2
  if (num <= 1) return 1
  if (num === 2) return 2
  if (num === 3) return 3
  return 4
}

/**
 * Extracts a blob CID from either JSON (`ref: {$link}`) or a parsed lex `Cid`.
 */
export function extractBlobCid(blob: unknown): string | undefined {
  const obj = asRecord(blob)
  if (!obj) return undefined
  const ref = obj.ref
  if (typeof ref === 'string') return ref
  const refObj = asRecord(ref)
  if (refObj && typeof refObj.$link === 'string') return refObj.$link
  if (ref && typeof ref === 'object' && typeof ref.toString === 'function') {
    const str = ref.toString()
    if (str && str !== '[object Object]') return str
  }
  if (typeof obj.cid === 'string') return obj.cid
  return undefined
}

export function pdsBlobUrl(
  pdsEndpoint: string,
  did: string,
  cid: string,
): string {
  const base = pdsEndpoint.replace(/\/+$/, '')
  return `${base}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`
}

function resolveImageSrc(
  blobOrSrc: unknown,
  did: string,
  pdsEndpoint: string,
): {src: string; blob?: UnknownRecord} | undefined {
  const blobObj = asRecord(blobOrSrc)
  if (blobObj) {
    const cid = extractBlobCid(blobObj)
    if (cid) {
      return {
        src: pdsBlobUrl(pdsEndpoint, did, cid),
        blob: blobObj,
      }
    }
  }
  if (typeof blobOrSrc === 'string') {
    if (blobOrSrc.startsWith('blob:')) {
      return {src: pdsBlobUrl(pdsEndpoint, did, blobOrSrc.slice(5))}
    }
    if (/^https?:\/\//i.test(blobOrSrc)) {
      return {src: blobOrSrc}
    }
  }
  return undefined
}

function parseAspectRatio(
  value: unknown,
): {width: number; height: number} | undefined {
  const obj = asRecord(value)
  const w = asNumber(obj?.width)
  const h = asNumber(obj?.height)
  if (w && h && w > 0 && h > 0) return {width: w, height: h}
  return undefined
}

function parseLeafletListItem(itemRaw: unknown): ArticleListItem | undefined {
  const item = asRecord(itemRaw)
  if (!item) return undefined
  const content = asRecord(item.content)
  const text = typeof content?.plaintext === 'string' ? content.plaintext : ''
  const children: ArticleListItem[] = []
  if (Array.isArray(item.children)) {
    for (const child of item.children) {
      const parsed = parseLeafletListItem(child)
      if (parsed) children.push(parsed)
    }
  }
  return {
    spans: textAndFacetsToSpans(text, content?.facets),
    ...(typeof item.checked === 'boolean' ? {checked: item.checked} : {}),
    ...(children.length > 0 ? {children} : {}),
  }
}

function parseGenericItemList(itemsRaw: unknown): ArticleListItem[] {
  if (!Array.isArray(itemsRaw)) return []
  const items: ArticleListItem[] = []
  for (const raw of itemsRaw) {
    const obj = asRecord(raw)
    if (!obj) continue
    const content = asRecord(obj.content) ?? obj
    const text =
      typeof content.plaintext === 'string'
        ? content.plaintext
        : typeof content.text === 'string'
          ? content.text
          : ''
    const facets = content.facets ?? obj.facets
    const children = Array.isArray(obj.children)
      ? parseGenericItemList(obj.children)
      : Array.isArray(obj.items)
        ? parseGenericItemList(obj.items)
        : []
    const checked =
      typeof obj.checked === 'boolean'
        ? obj.checked
        : typeof asRecord(obj.attrs)?.checked === 'boolean'
          ? (asRecord(obj.attrs)?.checked as boolean)
          : undefined
    items.push({
      spans: textAndFacetsToSpans(text, facets),
      ...(typeof checked === 'boolean' ? {checked} : {}),
      ...(children.length > 0 ? {children} : {}),
    })
  }
  return items
}

function parseLeafletBlock(
  raw: unknown,
  did: string,
  pdsEndpoint: string,
): ArticleBlock | undefined {
  const wrapper = asRecord(raw)
  const block = asRecord(wrapper?.block) ?? wrapper
  const type = asString(block?.$type)
  if (!block || !type) return undefined

  if (type === 'pub.leaflet.blocks.text') {
    const plaintext = typeof block.plaintext === 'string' ? block.plaintext : ''
    if (!plaintext) return undefined
    return {
      kind: 'paragraph',
      spans: textAndFacetsToSpans(plaintext, block.facets),
    }
  }
  if (type === 'pub.leaflet.blocks.header') {
    const plaintext = typeof block.plaintext === 'string' ? block.plaintext : ''
    return {
      kind: 'heading',
      level: asHeadingLevel(block.level),
      spans: textAndFacetsToSpans(plaintext, block.facets),
    }
  }
  if (type === 'pub.leaflet.blocks.blockquote') {
    const plaintext = typeof block.plaintext === 'string' ? block.plaintext : ''
    return {
      kind: 'blockquote',
      spans: textAndFacetsToSpans(plaintext, block.facets),
    }
  }
  if (type === 'pub.leaflet.blocks.code') {
    const code =
      typeof block.plaintext === 'string'
        ? block.plaintext
        : typeof block.code === 'string'
          ? block.code
          : ''
    return {kind: 'code', code, language: asString(block.language)}
  }
  if (
    type === 'pub.leaflet.blocks.unorderedList' ||
    type === 'pub.leaflet.blocks.orderedList'
  ) {
    const children = Array.isArray(block.children) ? block.children : []
    const items = children
      .map(parseLeafletListItem)
      .filter((x): x is ArticleListItem => Boolean(x))
    return {
      kind: 'list',
      ordered: type === 'pub.leaflet.blocks.orderedList',
      items,
    }
  }
  if (type === 'pub.leaflet.blocks.horizontalRule') {
    return {kind: 'hr'}
  }
  if (type === 'pub.leaflet.blocks.image') {
    const resolved = resolveImageSrc(block.image, did, pdsEndpoint)
    if (!resolved) return undefined
    return {
      kind: 'image',
      src: resolved.src,
      alt: typeof block.alt === 'string' ? block.alt : '',
      blob: resolved.blob,
      aspectRatio: parseAspectRatio(block.aspectRatio),
    }
  }
  if (type === 'pub.leaflet.blocks.website') {
    const uri = asString(block.src) ?? asString(block.uri)
    if (!uri) return undefined
    const preview = resolveImageSrc(block.previewImage, did, pdsEndpoint)
    return {
      kind: 'website',
      uri,
      title: asString(block.title),
      description: asString(block.description),
      thumb: preview?.src,
    }
  }
  if (type === 'pub.leaflet.blocks.bskyPost') {
    const ref = asRecord(block.postRef)
    const uri = asString(ref?.uri)
    if (!uri) return undefined
    return {kind: 'bskyPost', uri, cid: asString(ref?.cid)}
  }
  if (type === 'pub.leaflet.blocks.math') {
    return {
      kind: 'code',
      code: typeof block.tex === 'string' ? block.tex : '',
      language: 'latex',
    }
  }
  if (type === 'pub.leaflet.blocks.button') {
    const uri = asString(block.url)
    if (!uri) return undefined
    return {kind: 'website', uri, title: asString(block.text) ?? uri}
  }

  return {
    kind: 'unknown',
    type,
    fallbackText: asString(block.plaintext) ?? asString(block.text),
  }
}

function parsePcktOrOffprintBlock(
  raw: unknown,
  did: string,
  pdsEndpoint: string,
): ArticleBlock | undefined {
  const block = asRecord(raw)
  const type = asString(block?.$type)
  if (!block || !type) return undefined
  const attrs = asRecord(block.attrs)

  // Paragraph / Text
  if (
    type === 'blog.pckt.block.text' ||
    type === 'app.offprint.block.text' ||
    type === 'blog.pckt.block.paragraph'
  ) {
    const plaintext = typeof block.plaintext === 'string' ? block.plaintext : ''
    if (!plaintext) return undefined
    return {
      kind: 'paragraph',
      spans: textAndFacetsToSpans(plaintext, block.facets),
    }
  }
  // Heading
  if (type === 'blog.pckt.block.heading' || type === 'app.offprint.block.heading') {
    const plaintext = typeof block.plaintext === 'string' ? block.plaintext : ''
    return {
      kind: 'heading',
      level: asHeadingLevel(block.level ?? attrs?.level),
      spans: textAndFacetsToSpans(plaintext, block.facets),
    }
  }
  // Blockquote
  if (
    type === 'blog.pckt.block.blockquote' ||
    type === 'app.offprint.block.blockquote'
  ) {
    if (Array.isArray(block.content)) {
      const joined = block.content
        .map(c => asString(asRecord(c)?.plaintext) ?? '')
        .filter(Boolean)
        .join('\n')
      return {kind: 'blockquote', spans: [{text: joined}]}
    }
    const plaintext = typeof block.plaintext === 'string' ? block.plaintext : ''
    return {
      kind: 'blockquote',
      spans: textAndFacetsToSpans(plaintext, block.facets),
    }
  }
  // Callout
  if (type === 'app.offprint.block.callout') {
    const plaintext = typeof block.plaintext === 'string' ? block.plaintext : ''
    return {
      kind: 'callout',
      title: asString(block.title),
      spans: textAndFacetsToSpans(plaintext, block.facets),
    }
  }
  // Code
  if (
    type === 'blog.pckt.block.codeBlock' ||
    type === 'app.offprint.block.codeBlock'
  ) {
    const code =
      typeof block.plaintext === 'string'
        ? block.plaintext
        : typeof block.code === 'string'
          ? block.code
          : ''
    return {
      kind: 'code',
      code,
      language: asString(block.language) ?? asString(attrs?.language),
    }
  }
  // Lists
  if (
    type === 'blog.pckt.block.bulletList' ||
    type === 'blog.pckt.block.orderedList' ||
    type === 'blog.pckt.block.taskList' ||
    type === 'app.offprint.block.bulletList' ||
    type === 'app.offprint.block.orderedList' ||
    type === 'app.offprint.block.taskList'
  ) {
    const rawItems = block.content ?? block.items ?? block.children
    return {
      kind: 'list',
      ordered: type.endsWith('.orderedList'),
      items: parseGenericItemList(rawItems),
    }
  }
  // Horizontal rule
  if (
    type === 'blog.pckt.block.horizontalRule' ||
    type === 'app.offprint.block.horizontalRule'
  ) {
    return {kind: 'hr'}
  }
  // Image
  if (type === 'blog.pckt.block.image' || type === 'app.offprint.block.image') {
    const resolved =
      resolveImageSrc(attrs?.blob, did, pdsEndpoint) ??
      resolveImageSrc(block.image, did, pdsEndpoint) ??
      resolveImageSrc(attrs?.src, did, pdsEndpoint) ??
      resolveImageSrc(block.src, did, pdsEndpoint)
    if (!resolved) return undefined
    const width = asNumber(attrs?.naturalWidth) ?? asNumber(attrs?.width)
    const height = asNumber(attrs?.naturalHeight) ?? asNumber(attrs?.height)
    const ratio =
      parseAspectRatio(block.aspectRatio) ??
      (width && height && width > 0 && height > 0
        ? {width, height}
        : undefined)
    return {
      kind: 'image',
      src: resolved.src,
      alt:
        typeof attrs?.alt === 'string'
          ? attrs.alt
          : typeof block.alt === 'string'
            ? block.alt
            : '',
      blob: resolved.blob,
      aspectRatio: ratio,
    }
  }
  // Website / bookmark
  if (
    type === 'blog.pckt.block.website' ||
    type === 'app.offprint.block.webBookmark' ||
    type === 'app.offprint.block.website'
  ) {
    const uri =
      asString(block.src) ??
      asString(block.href) ??
      asString(block.uri) ??
      asString(attrs?.src)
    if (!uri) return undefined
    const thumb =
      resolveImageSrc(block.previewImage, did, pdsEndpoint)?.src ??
      asString(block.thumb)
    return {
      kind: 'website',
      uri,
      title: asString(block.title),
      description: asString(block.description),
      thumb,
    }
  }
  // Bluesky post embed
  if (
    type === 'blog.pckt.block.blueskyEmbed' ||
    type === 'app.offprint.block.blueskyPost'
  ) {
    const ref = asRecord(block.postRef)
    const uri = asString(ref?.uri) ?? asString(block.uri)
    if (!uri) return undefined
    return {kind: 'bskyPost', uri, cid: asString(ref?.cid)}
  }
  // Button
  if (type === 'app.offprint.block.button' || type === 'blog.pckt.block.button') {
    const uri = asString(block.url) ?? asString(block.href)
    if (!uri) return undefined
    return {kind: 'website', uri, title: asString(block.text) ?? uri}
  }

  return {
    kind: 'unknown',
    type,
    fallbackText: asString(block.plaintext) ?? asString(block.text),
  }
}

export function parseStandardDocumentContent({
  did,
  pdsEndpoint,
  content,
  textContent,
}: {
  did: string
  pdsEndpoint: string
  content: unknown
  textContent?: string
}): {format: StandardFormat; contentType?: string; blocks: ArticleBlock[]} {
  const obj = asRecord(content)
  const contentType = asString(obj?.$type)

  if (obj && contentType === 'pub.leaflet.content') {
    const blocks: ArticleBlock[] = []
    const pages = Array.isArray(obj.pages) ? obj.pages : []
    for (const page of pages) {
      const pageObj = asRecord(page)
      const pageBlocks = Array.isArray(pageObj?.blocks) ? pageObj.blocks : []
      for (const rawBlock of pageBlocks) {
        const parsed = parseLeafletBlock(rawBlock, did, pdsEndpoint)
        if (parsed) blocks.push(parsed)
      }
    }
    return {format: 'leaflet', contentType, blocks}
  }

  if (obj && contentType === 'blog.pckt.content') {
    const items = Array.isArray(obj.items) ? obj.items : []
    const blocks = items
      .map(item => parsePcktOrOffprintBlock(item, did, pdsEndpoint))
      .filter((x): x is ArticleBlock => Boolean(x))
    return {format: 'pckt', contentType, blocks}
  }

  if (obj && contentType === 'app.offprint.content') {
    const items = Array.isArray(obj.items) ? obj.items : []
    const blocks = items
      .map(item => parsePcktOrOffprintBlock(item, did, pdsEndpoint))
      .filter((x): x is ArticleBlock => Boolean(x))
    return {format: 'offprint', contentType, blocks}
  }

  if (obj && contentType === 'at.markpub.markdown') {
    const textObj = asRecord(obj.text)
    const rawMd =
      (typeof textObj?.markdown === 'string' ? textObj.markdown : undefined) ??
      (typeof obj.markdown === 'string' ? obj.markdown : undefined) ??
      (typeof obj.text === 'string' ? obj.text : undefined) ??
      ''
    return {format: 'markpub', contentType, blocks: markdownToBlocks(rawMd)}
  }

  // Fallback to plaintext paragraphs if present
  const fallbackBlocks: ArticleBlock[] = textContent
    ? textContent
        .split(/\n{2,}/)
        .map(p => p.trim())
        .filter(Boolean)
        .map(p => ({kind: 'paragraph', spans: [{text: p}]}))
    : []

  return {format: 'markpub', contentType, blocks: fallbackBlocks}
}

export function normalizePublicationRecord(
  uri: string,
  cid: string | undefined,
  value: unknown,
  did: string,
  pdsEndpoint: string,
): StandardPublication {
  const obj = asRecord(value) ?? {}
  const parsedUri = parseAtRecordUri(uri)
  const url = asString(obj.url) ?? ''
  const iconCid = extractBlobCid(obj.icon)
  return {
    uri,
    cid,
    did: parsedUri?.did ?? did,
    rkey: parsedUri?.rkey ?? '',
    name: asString(obj.name) ?? (url || did),
    url,
    description: asString(obj.description),
    icon: iconCid ? pdsBlobUrl(pdsEndpoint, parsedUri?.did ?? did, iconCid) : undefined,
    format: detectPublicationFormat(url),
  }
}

export function normalizeDocumentRecord(
  uri: string,
  cid: string | undefined,
  value: unknown,
  did: string,
  pdsEndpoint: string,
  publication?: StandardPublication,
): StandardDocument {
  const obj = asRecord(value) ?? {}
  const parsedUri = parseAtRecordUri(uri)
  const ownerDid = parsedUri?.did ?? did
  const rawTextContent = asString(obj.textContent)
  const parsedContent = parseStandardDocumentContent({
    did: ownerDid,
    pdsEndpoint,
    content: obj.content,
    textContent: rawTextContent,
  })

  const site = asString(obj.site) ?? ''
  const path = asString(obj.path)
  const canonicalUrl = joinCanonicalUrl(
    publication?.url ?? (/^https?:\/\//i.test(site) ? site : undefined),
    path,
  )
  const coverCid = extractBlobCid(obj.coverImage)
  const postRefObj = asRecord(obj.bskyPostRef)
  const postRefUri = asString(postRefObj?.uri)
  const postRefCid = asString(postRefObj?.cid)
  const textContent = rawTextContent ?? blocksToPlaintext(parsedContent.blocks)

  return {
    uri,
    cid,
    did: ownerDid,
    rkey: parsedUri?.rkey ?? '',
    site,
    title: asString(obj.title) ?? '(untitled)',
    description: asString(obj.description),
    path,
    canonicalUrl,
    coverUrl: coverCid ? pdsBlobUrl(pdsEndpoint, ownerDid, coverCid) : undefined,
    tags: Array.isArray(obj.tags)
      ? obj.tags.filter((t): t is string => typeof t === 'string' && t.length > 0)
      : [],
    publishedAt: asString(obj.publishedAt) ?? new Date(0).toISOString(),
    updatedAt: asString(obj.updatedAt),
    bskyPostRef:
      postRefUri && postRefCid ? {uri: postRefUri, cid: postRefCid} : undefined,
    contentType: parsedContent.contentType,
    format: parsedContent.format,
    blocks: parsedContent.blocks,
    textContent,
    readingMinutes: estimateReadingMinutes(textContent),
    publication,
  }
}
