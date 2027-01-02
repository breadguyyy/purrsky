import {type StandardFormat} from './types'

export type AtRecordUriParts = {
  did: string
  collection: string
  rkey: string
}

/**
 * Pure URL and AT-URI helpers with zero React Native / storage imports so
 * feed embeds and forum cards can import safely in Jest tests.
 */
export function parseAtRecordUri(
  uri: string | undefined,
): AtRecordUriParts | undefined {
  if (typeof uri !== 'string' || !uri.startsWith('at://')) return undefined
  const parts = uri.slice('at://'.length).split('/')
  if (parts.length !== 3) return undefined
  const [did, collection, rkey] = parts
  if (!did || !collection || !rkey) return undefined
  return {did, collection, rkey}
}

export function makeArticleReaderLink({
  did,
  rkey,
  webUrl,
}: {
  did: string
  rkey: string
  webUrl?: string
}): string {
  const base = `/articles/doc/${encodeURIComponent(did)}/${encodeURIComponent(rkey)}`
  if (!webUrl) return base
  return `${base}?url=${encodeURIComponent(webUrl)}`
}

export function makeArticleComposerLink({
  publicationUri,
  editRkey,
}: {
  publicationUri?: string
  editRkey?: string
} = {}): string {
  const params = new URLSearchParams()
  if (publicationUri) params.set('publicationUri', publicationUri)
  if (editRkey) params.set('editRkey', editRkey)
  const qs = params.toString()
  return qs ? `/articles/new?${qs}` : '/articles/new'
}

export function detectPublicationFormat(
  url: string | undefined,
): StandardFormat {
  if (!url) return 'markpub'
  try {
    const host = new URL(url).hostname.toLowerCase()
    if (host === 'leaflet.pub' || host.endsWith('.leaflet.pub')) {
      return 'leaflet'
    }
    if (host === 'pckt.blog' || host.endsWith('.pckt.blog')) {
      return 'pckt'
    }
    if (host === 'offprint.app' || host.endsWith('.offprint.app')) {
      return 'offprint'
    }
    return 'markpub'
  } catch {
    return 'markpub'
  }
}

export function formatDisplayName(format: StandardFormat): string {
  switch (format) {
    case 'leaflet':
      return 'Leaflet'
    case 'pckt':
      return 'pckt'
    case 'offprint':
      return 'Offprint'
    case 'markpub':
      return 'Markdown'
  }
}

export function slugifyTitle(title: string, fallbackRkey?: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  if (slug) return `/${slug}`
  return fallbackRkey ? `/${fallbackRkey}` : '/post'
}

export function joinCanonicalUrl(
  siteUrl: string | undefined,
  path: string | undefined,
): string | undefined {
  if (!siteUrl || !/^https?:\/\//i.test(siteUrl)) return undefined
  const trimmedBase = siteUrl.replace(/\/+$/, '')
  if (!path) return trimmedBase
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${trimmedBase}${normalizedPath}`
}
