/*
 * Kept import-free, like collections.ts, so that route and link parsing can use
 * it without pulling in the rest of the feature.
 */

export type PackRef = {name: string; rkey: string}

const RKEY_RE = /^[a-zA-Z0-9._:~-]{1,512}$/

export function packPath(name: string, rkey: string) {
  return `/profile/${name}/emoji-pack/${rkey}`
}

/** The page Colibri shares a pack with. It reads the same records we do. */
export function colibriPackUrl(did: string, rkey: string) {
  return `https://colibri.social/emoji/${did}/${rkey}`
}

/**
 * Pack links we can render: our own `/profile/<name>/emoji-pack/<rkey>` route,
 * and the pages other apps give the same records, which are moji.blue's
 * `/packs/<name>/<rkey>` and Colibri's `/emoji/<did>/<rkey>`.
 */
export function parsePackUrl(url: string): PackRef | undefined {
  let urlp: URL
  try {
    urlp = new URL(url)
  } catch {
    return
  }
  if (urlp.protocol !== 'https:' && urlp.protocol !== 'http:') return
  let parts: string[]
  try {
    parts = urlp.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return
  }
  let ref: PackRef | undefined
  if (
    parts.length === 4 &&
    parts[0] === 'profile' &&
    parts[2] === 'emoji-pack'
  ) {
    ref = {name: parts[1], rkey: parts[3]}
  } else if (parts.length === 3 && isPackPage(urlp.hostname, parts[0])) {
    ref = {name: parts[1], rkey: parts[2]}
  }
  if (!ref || !RKEY_RE.test(ref.rkey)) return
  if (!ref.name.startsWith('did:') && !ref.name.includes('.')) return
  return ref
}

function isPackPage(hostname: string, section: string) {
  return (
    (hostname === 'moji.blue' && section === 'packs') ||
    (hostname === 'colibri.social' && section === 'emoji')
  )
}
