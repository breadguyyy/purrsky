import {type Client} from '@atproto/lex'

import {uploadBlob} from '#/lib/api'
import {com} from '#/lexicons'
import {emitStandardContent} from './formats/emit'
import {blocksToPlaintext, markdownToBlocks} from './formats/markdown'
import {
  normalizeDocumentRecord,
  normalizePublicationRecord,
} from './formats/parse'
import {
  type AuthorProfile,
  type ConversionIssue,
  type StandardDocument,
  type StandardFormat,
  type StandardPublication,
} from './types'
import {
  joinCanonicalUrl,
  parseAtRecordUri,
  slugifyTitle,
} from './url'

export const STANDARD_DOCUMENT_COLLECTION = 'site.standard.document'
export const STANDARD_PUBLICATION_COLLECTION = 'site.standard.publication'
export const STANDARD_SUBSCRIPTION_COLLECTION = 'site.standard.graph.subscription'
export const STANDARD_RECOMMEND_COLLECTION = 'site.standard.graph.recommend'

const PUBLIC_BSKY_API = 'https://public.api.bsky.app'
const pdsCache = new Map<string, string>()

type UnknownRecord = Record<string, unknown>

function asRecord(value: unknown): UnknownRecord | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

async function fetchJson(
  url: string,
  signal?: AbortSignal,
): Promise<UnknownRecord> {
  const response = await fetch(url, {
    method: 'GET',
    headers: {Accept: 'application/json'},
    signal,
  })
  const text = await response.text()
  let parsed: UnknownRecord | undefined
  if (text) {
    try {
      parsed = asRecord(JSON.parse(text))
    } catch {
      parsed = undefined
    }
  }
  if (!response.ok) {
    const message =
      asString(parsed?.message) ??
      asString(parsed?.error) ??
      `Request failed (${response.status})`
    throw new Error(message)
  }
  return parsed ?? {}
}

export async function resolveHandleDid(
  handleOrDid: string,
  signal?: AbortSignal,
): Promise<string> {
  const cleaned = handleOrDid.trim().replace(/^@/, '')
  if (cleaned.startsWith('did:')) return cleaned
  const url = `${PUBLIC_BSKY_API}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(cleaned)}`
  const data = await fetchJson(url, signal)
  const did = asString(data.did)
  if (!did) {
    throw new Error(`Could not resolve handle "${cleaned}"`)
  }
  return did
}

export async function resolvePdsEndpoint(
  did: string,
  signal?: AbortSignal,
): Promise<string> {
  const cached = pdsCache.get(did)
  if (cached) return cached

  let docUrl: string
  if (did.startsWith('did:plc:')) {
    docUrl = `https://plc.directory/${encodeURIComponent(did)}`
  } else if (did.startsWith('did:web:')) {
    const host = did.slice('did:web:'.length)
    docUrl = `https://${host}/.well-known/did.json`
  } else {
    throw new Error(`Unsupported DID method: ${did}`)
  }

  const doc = await fetchJson(docUrl, signal)
  const services = Array.isArray(doc.service) ? doc.service : []
  const pds = services
    .map(asRecord)
    .find(
      svc =>
        svc &&
        (svc.id === '#atproto_pds' ||
          svc.type === 'AtprotoPersonalDataServer') &&
        typeof svc.serviceEndpoint === 'string',
    )
  const endpoint = asString(pds?.serviceEndpoint)?.replace(/\/+$/, '')
  if (!endpoint) {
    throw new Error(`No PDS endpoint found for ${did}`)
  }
  pdsCache.set(did, endpoint)
  return endpoint
}

export async function fetchAuthorProfile(
  did: string,
  signal?: AbortSignal,
): Promise<AuthorProfile | undefined> {
  try {
    const data = await fetchJson(
      `${PUBLIC_BSKY_API}/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(did)}`,
      signal,
    )
    return {
      did: asString(data.did) ?? did,
      handle: asString(data.handle),
      displayName: asString(data.displayName),
      avatar: asString(data.avatar),
    }
  } catch {
    return undefined
  }
}

export async function fetchPublicationByUri(
  publicationUri: string,
  signal?: AbortSignal,
): Promise<StandardPublication | undefined> {
  const parsed = parseAtRecordUri(publicationUri)
  if (!parsed) return undefined
  try {
    const pds = await resolvePdsEndpoint(parsed.did, signal)
    const url = `${pds}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(parsed.did)}&collection=${encodeURIComponent(parsed.collection)}&rkey=${encodeURIComponent(parsed.rkey)}`
    const data = await fetchJson(url, signal)
    return normalizePublicationRecord(
      asString(data.uri) ?? publicationUri,
      asString(data.cid),
      data.value,
      parsed.did,
      pds,
    )
  } catch {
    return undefined
  }
}

export async function fetchStandardDocument(
  did: string,
  rkey: string,
  signal?: AbortSignal,
): Promise<{document: StandardDocument; author?: AuthorProfile}> {
  const pds = await resolvePdsEndpoint(did, signal)
  const url = `${pds}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(did)}&collection=${STANDARD_DOCUMENT_COLLECTION}&rkey=${encodeURIComponent(rkey)}`
  const [data, author] = await Promise.all([
    fetchJson(url, signal),
    fetchAuthorProfile(did, signal),
  ])

  const value = asRecord(data.value) ?? {}
  const site = asString(value.site)
  const publication =
    site && site.startsWith('at://')
      ? await fetchPublicationByUri(site, signal)
      : undefined

  const docUri =
    asString(data.uri) ?? `at://${did}/${STANDARD_DOCUMENT_COLLECTION}/${rkey}`
  return {
    document: normalizeDocumentRecord(
      docUri,
      asString(data.cid),
      value,
      did,
      pds,
      publication,
    ),
    author,
  }
}

export async function fetchRepoPublications(
  did: string,
  signal?: AbortSignal,
): Promise<StandardPublication[]> {
  const pds = await resolvePdsEndpoint(did, signal)
  const url = `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${STANDARD_PUBLICATION_COLLECTION}&limit=50`
  const data = await fetchJson(url, signal)
  const records = Array.isArray(data.records) ? data.records : []
  return records
    .map(asRecord)
    .filter((rec): rec is UnknownRecord => Boolean(rec))
    .map(rec =>
      normalizePublicationRecord(
        asString(rec.uri) ?? '',
        asString(rec.cid),
        rec.value,
        did,
        pds,
      ),
    )
    .filter(pub => Boolean(pub.uri))
}

export async function fetchRepoDocuments(
  did: string,
  limit = 25,
  signal?: AbortSignal,
): Promise<StandardDocument[]> {
  const pds = await resolvePdsEndpoint(did, signal)
  const [docsRes, pubs] = await Promise.all([
    fetchJson(
      `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${STANDARD_DOCUMENT_COLLECTION}&limit=${limit}`,
      signal,
    ),
    fetchRepoPublications(did, signal).catch(() => [] as StandardPublication[]),
  ])
  const pubMap = new Map(pubs.map(p => [p.uri, p]))
  const records = Array.isArray(docsRes.records) ? docsRes.records : []
  return records
    .map(asRecord)
    .filter((rec): rec is UnknownRecord => Boolean(rec))
    .map(rec => {
      const value = asRecord(rec.value) ?? {}
      const site = asString(value.site)
      const pub = site ? pubMap.get(site) : undefined
      return normalizeDocumentRecord(
        asString(rec.uri) ?? '',
        asString(rec.cid),
        value,
        did,
        pds,
        pub,
      )
    })
    .filter(doc => Boolean(doc.uri))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
}

export type StandardGraphRecord = {
  recordUri: string
  rkey: string
  targetUri: string
  createdAt?: string
}

async function listGraphRecords(
  did: string,
  collection: string,
  targetField: string,
  signal?: AbortSignal,
): Promise<StandardGraphRecord[]> {
  const pds = await resolvePdsEndpoint(did, signal)
  const url = `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${encodeURIComponent(collection)}&limit=100`
  const data = await fetchJson(url, signal)
  const records = Array.isArray(data.records) ? data.records : []
  const out: StandardGraphRecord[] = []
  for (const raw of records) {
    const rec = asRecord(raw)
    const val = asRecord(rec?.value)
    const recordUri = asString(rec?.uri)
    const targetUri = asString(val?.[targetField])
    if (!recordUri || !targetUri) continue
    const parsed = parseAtRecordUri(recordUri)
    out.push({
      recordUri,
      rkey: parsed?.rkey ?? '',
      targetUri,
      createdAt: asString(val?.createdAt),
    })
  }
  return out
}

export function fetchUserSubscriptions(
  did: string,
  signal?: AbortSignal,
): Promise<StandardGraphRecord[]> {
  return listGraphRecords(
    did,
    STANDARD_SUBSCRIPTION_COLLECTION,
    'publication',
    signal,
  )
}

export function fetchUserRecommendations(
  did: string,
  signal?: AbortSignal,
): Promise<StandardGraphRecord[]> {
  return listGraphRecords(
    did,
    STANDARD_RECOMMEND_COLLECTION,
    'document',
    signal,
  )
}

export async function togglePublicationSubscription(
  client: Client,
  {
    publicationUri,
    existingRecordUri,
  }: {publicationUri: string; existingRecordUri?: string},
): Promise<{subscribed: boolean; recordUri?: string}> {
  if (existingRecordUri) {
    const parsed = parseAtRecordUri(existingRecordUri)
    if (!parsed) throw new Error('Invalid subscription record URI')
    await client.call(com.atproto.repo.deleteRecord, {
      repo: client.assertDid,
      collection: STANDARD_SUBSCRIPTION_COLLECTION,
      rkey: parsed.rkey,
    })
    return {subscribed: false}
  }
  const res = await client.call(com.atproto.repo.createRecord, {
    repo: client.assertDid,
    collection: STANDARD_SUBSCRIPTION_COLLECTION,
    record: {
      $type: STANDARD_SUBSCRIPTION_COLLECTION,
      publication: publicationUri,
      createdAt: new Date().toISOString(),
    } as any,
  })
  return {subscribed: true, recordUri: res.uri}
}

export async function toggleDocumentRecommendation(
  client: Client,
  {
    documentUri,
    existingRecordUri,
  }: {documentUri: string; existingRecordUri?: string},
): Promise<{recommended: boolean; recordUri?: string}> {
  if (existingRecordUri) {
    const parsed = parseAtRecordUri(existingRecordUri)
    if (!parsed) throw new Error('Invalid recommendation record URI')
    await client.call(com.atproto.repo.deleteRecord, {
      repo: client.assertDid,
      collection: STANDARD_RECOMMEND_COLLECTION,
      rkey: parsed.rkey,
    })
    return {recommended: false}
  }
  const res = await client.call(com.atproto.repo.createRecord, {
    repo: client.assertDid,
    collection: STANDARD_RECOMMEND_COLLECTION,
    record: {
      $type: STANDARD_RECOMMEND_COLLECTION,
      document: documentUri,
      createdAt: new Date().toISOString(),
    } as any,
  })
  return {recommended: true, recordUri: res.uri}
}

export async function createStandardPublication(
  client: Client,
  {
    name,
    url,
    description,
  }: {name: string; url: string; description?: string},
): Promise<{uri: string; cid: string}> {
  const normalizedUrl = /^https?:\/\//i.test(url.trim())
    ? url.trim().replace(/\/+$/, '')
    : `https://${url.trim().replace(/\/+$/, '')}`
  const res = await client.call(com.atproto.repo.createRecord, {
    repo: client.assertDid,
    collection: STANDARD_PUBLICATION_COLLECTION,
    record: {
      $type: STANDARD_PUBLICATION_COLLECTION,
      name: name.trim(),
      url: normalizedUrl,
      ...(description?.trim() ? {description: description.trim()} : {}),
    } as any,
  })
  return {uri: res.uri, cid: res.cid}
}

export async function uploadArticleImageBlob(
  client: Client,
  bytes: Uint8Array,
  mimeType: string,
): Promise<Record<string, unknown>> {
  const {blob} = await uploadBlob(
    client,
    new Blob([new Uint8Array(bytes)], {type: mimeType}),
    mimeType,
  )
  return blob as unknown as Record<string, unknown>
}

export async function publishStandardDocument(
  client: Client,
  input: {
    editRkey?: string
    title: string
    description?: string
    bodyMarkdown: string
    tags?: string[]
    site: string
    publication?: StandardPublication
    targetFormat: StandardFormat
    path?: string
    coverBlob?: Record<string, unknown>
    crossPostToBsky?: boolean
    publishedAt?: string
  },
): Promise<{
  uri: string
  cid: string
  issues: ConversionIssue[]
  bskyPostUri?: string
}> {
  const blocks = markdownToBlocks(input.bodyMarkdown)
  const {content, issues} = emitStandardContent(blocks, input.targetFormat)
  const textContent = blocksToPlaintext(blocks)
  const now = new Date().toISOString()
  const path = input.path?.trim()
    ? input.path.trim().startsWith('/')
      ? input.path.trim()
      : `/${input.path.trim()}`
    : slugifyTitle(input.title, input.editRkey)

  const record: Record<string, unknown> = {
    $type: STANDARD_DOCUMENT_COLLECTION,
    site: input.site,
    title: input.title.trim(),
    path,
    publishedAt: input.publishedAt ?? now,
    updatedAt: now,
    content,
    ...(textContent ? {textContent} : {}),
    ...(input.description?.trim() ? {description: input.description.trim()} : {}),
    ...(input.tags && input.tags.length > 0 ? {tags: input.tags} : {}),
    ...(input.coverBlob ? {coverImage: input.coverBlob} : {}),
  }

  let docUri: string
  let docCid: string

  if (input.editRkey) {
    const res = await client.call(com.atproto.repo.putRecord, {
      repo: client.assertDid,
      collection: STANDARD_DOCUMENT_COLLECTION,
      rkey: input.editRkey,
      record: record as any,
    })
    docUri = res.uri
    docCid = res.cid
  } else {
    const res = await client.call(com.atproto.repo.createRecord, {
      repo: client.assertDid,
      collection: STANDARD_DOCUMENT_COLLECTION,
      record: record as any,
    })
    docUri = res.uri
    docCid = res.cid
  }

  let bskyPostUri: string | undefined
  if (input.crossPostToBsky) {
    const canonicalUrl =
      joinCanonicalUrl(
        input.publication?.url ??
          (/^https?:\/\//i.test(input.site) ? input.site : undefined),
        path,
      ) ?? `https://bsky.app/profile/${client.assertDid}`
    const associatedRefs: Array<{uri: string; cid: string}> = [
      {uri: docUri, cid: docCid},
    ]
    if (input.publication?.uri && input.publication?.cid) {
      associatedRefs.push({
        uri: input.publication.uri,
        cid: input.publication.cid,
      })
    }
    const postRes = await client.call(com.atproto.repo.createRecord, {
      repo: client.assertDid,
      collection: 'app.bsky.feed.post',
      record: {
        $type: 'app.bsky.feed.post',
        text: input.description?.trim()
          ? `${input.title.trim()}\n\n${input.description.trim()}`.slice(0, 300)
          : input.title.trim().slice(0, 300),
        createdAt: now,
        embed: {
          $type: 'app.bsky.embed.external',
          external: {
            uri: canonicalUrl,
            title: input.title.trim(),
            description: input.description?.trim() ?? '',
            ...(input.coverBlob ? {thumb: input.coverBlob} : {}),
            associatedRefs,
          },
        },
      } as any,
    })
    bskyPostUri = postRes.uri

    const parsedDoc = parseAtRecordUri(docUri)
    if (parsedDoc) {
      await client
        .call(com.atproto.repo.putRecord, {
          repo: client.assertDid,
          collection: STANDARD_DOCUMENT_COLLECTION,
          rkey: parsedDoc.rkey,
          record: {
            ...record,
            bskyPostRef: {uri: postRes.uri, cid: postRes.cid},
          } as any,
        })
        .catch(() => {})
    }
  }

  return {uri: docUri, cid: docCid, issues, bskyPostUri}
}
