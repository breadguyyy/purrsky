export class StaleOAuthSessionKeyError extends Error {
  constructor(did: string) {
    super(`OAuth session key changed for ${did}`)
    this.name = 'StaleOAuthSessionKeyError'
  }
}

type KeyLike = {
  bareJwk?: unknown
  jwk?: unknown
  kid?: string
}

type StoredSessionLike = {
  dpopKey?: KeyLike
}

type SessionGetterLike = {
  getStored: (sub: string) => Promise<StoredSessionLike | undefined>
  getSession: (sub: string, refresh?: boolean | 'auto') => Promise<unknown>
  delStored: (sub: string, cause?: unknown) => Promise<unknown>
}

type GuardableSessionLike = {
  server?: {dpopKey?: KeyLike}
  sessionGetter?: SessionGetterLike
}

const guardedClients = new WeakSet<object>()

export function dpopKeyFingerprint(key: KeyLike | undefined): string | undefined {
  if (!key) return undefined
  const material = key.bareJwk ?? key.jwk
  if (material !== undefined) {
    return JSON.stringify(material)
  }
  return key.kid
}

/**
 * Prevent a retained `OAuthSession` holding an older DPoP key from refreshing
 * with or deleting a newer session stored under the same DID after reauth.
 */
export function guardOAuthSession<T extends object>(session: T): T {
  const candidate = session as GuardableSessionLike
  const expectedKey = dpopKeyFingerprint(candidate.server?.dpopKey)
  const rawGetter = candidate.sessionGetter
  if (!expectedKey || !rawGetter || typeof rawGetter.getStored !== 'function') {
    return session
  }

  const guardedGetter: SessionGetterLike = Object.create(rawGetter)
  guardedGetter.getSession = async (
    sub: string,
    refresh?: boolean | 'auto',
  ) => {
    const stored = await rawGetter.getStored(sub)
    const storedKey = dpopKeyFingerprint(stored?.dpopKey)
    if (stored && storedKey !== expectedKey) {
      if (refresh === false) return stored
      throw new StaleOAuthSessionKeyError(sub)
    }
    return rawGetter.getSession(sub, refresh)
  }
  guardedGetter.delStored = async (sub: string, cause?: unknown) => {
    const stored = await rawGetter.getStored(sub)
    const storedKey = dpopKeyFingerprint(stored?.dpopKey)
    if (stored && storedKey !== expectedKey) {
      return
    }
    return rawGetter.delStored(sub, cause)
  }

  candidate.sessionGetter = guardedGetter
  return session
}

export function guardOAuthClient<T extends object>(client: T): T {
  if (guardedClients.has(client)) {
    return client
  }
  const target = client as {createSession?: (...args: any[]) => any}
  if (typeof target.createSession === 'function') {
    const originalCreateSession = target.createSession.bind(target)
    target.createSession = (...args: any[]) =>
      guardOAuthSession(originalCreateSession(...args))
  }
  guardedClients.add(client)
  return client
}

type TransportSessionLike = {
  did: `did:${string}:${string}`
  server?: {dpopKey?: KeyLike}
  fetchHandler: (pathname: string, init?: RequestInit) => Promise<Response>
}

export function createRetryingOAuthTransport<S extends TransportSessionLike>(
  session: S,
  restore: (did: S['did'], refresh: boolean | 'auto') => Promise<S>,
) {
  return {
    did: session.did,
    async fetchHandler(
      pathname: string,
      init?: RequestInit,
    ): Promise<Response> {
      // Another tab or reauth flow replaces both tokens and the DPoP key.
      // Always pull the latest stored session so requests sign with the active key.
      const current = await restore(session.did, false)
      const currentKey = dpopKeyFingerprint(current.server?.dpopKey)
      try {
        const response = await current.fetchHandler(pathname, init)
        const isReadableStreamBody =
          typeof ReadableStream !== 'undefined' &&
          init?.body instanceof ReadableStream
        if (response.status === 401 && !isReadableStreamBody) {
          const latest = await restore(session.did, false)
          const latestKey = dpopKeyFingerprint(latest.server?.dpopKey)
          if (currentKey && latestKey !== currentKey) {
            return latest.fetchHandler(pathname, init)
          }
        }
        return response
      } catch (err) {
        if (err instanceof StaleOAuthSessionKeyError) {
          const latest = await restore(session.did, false)
          return latest.fetchHandler(pathname, init)
        }
        throw err
      }
    },
  }
}
