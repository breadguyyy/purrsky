import {type ForumProvider, type ForumTarget} from '../types'
import {
  DEFAULT_REDTHAT_PROVIDER_ID,
  normalizeForumHost,
  parseForumUrl,
} from '../url'
import {createAtRedthForumProvider} from './atRedthForum'

const builtInProviders = new Map<string, ForumProvider>()

function ensureBuiltIns() {
  if (builtInProviders.size === 0) {
    const redthat = createAtRedthForumProvider()
    builtInProviders.set(redthat.id, redthat)
  }
}

export function registerForumProvider(provider: ForumProvider): void {
  ensureBuiltIns()
  builtInProviders.set(provider.id, provider)
}

export function listBuiltInForumProviders(): ForumProvider[] {
  ensureBuiltIns()
  return Array.from(builtInProviders.values())
}

export function getForumProvider(
  providerId: string,
  customHost?: string,
): ForumProvider | undefined {
  ensureBuiltIns()
  const existing = builtInProviders.get(providerId)
  if (existing) return existing

  const normalizedHost = customHost ? normalizeForumHost(customHost) : undefined
  if (normalizedHost && providerId.startsWith('custom:')) {
    return createAtRedthForumProvider({
      id: providerId,
      label: new URL(normalizedHost).hostname,
      defaultHost: normalizedHost,
    })
  }

  return undefined
}

export function getDefaultForumProvider(): ForumProvider {
  ensureBuiltIns()
  return builtInProviders.get(DEFAULT_REDTHAT_PROVIDER_ID)!
}

export function resolveForumTargetFromUrl(
  rawUrl: string,
  extraHosts?: ReadonlyArray<{providerId: string; host: string}>,
): ForumTarget | undefined {
  return parseForumUrl(rawUrl, extraHosts)
}
