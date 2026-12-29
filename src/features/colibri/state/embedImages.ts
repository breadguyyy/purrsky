/**
 * Hosts whose images are loaded directly. Colibri's image proxy keeps the
 * viewer's address from a link's own site, but these are ones this app talks to
 * anyway. The proxy fetches the original again on every request, and hangs more
 * often than not on images from colibri.social, where the previews of invites
 * and emoji packs come from.
 */
const DIRECT_HOSTS = new Set([
  'colibri.social',
  'cdn.bsky.app',
  'static.klipy.com',
])

/** Where to load a preview's image from, best first. */
export function embedImageSources(url: string): string[] {
  try {
    const proxied = new URL(url)
    if (!proxied.pathname.endsWith('/social.colibri.beta.embed.getImage')) {
      return [url]
    }
    const original = new URL(proxied.searchParams.get('url') ?? '')
    return original.protocol === 'https:' && DIRECT_HOSTS.has(original.hostname)
      ? [original.toString(), url]
      : [url]
  } catch {
    return [url]
  }
}
