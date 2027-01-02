import {type OAuthSession} from '@atproto/oauth-client-expo'

import {getNativeOAuthClient} from './oauth-native-client'
import {createRetryingOAuthTransport} from './oauth-session-guard'

const restoreChains = new Map<string, Promise<unknown>>()

export function createOAuthTransport(session: OAuthSession) {
  return createRetryingOAuthTransport(session, restoreOAuthSession)
}

export function restoreOAuthSession(
  did: string,
  refresh: boolean | 'auto' = 'auto',
): Promise<OAuthSession> {
  const client = getNativeOAuthClient()
  const result = (restoreChains.get(did) ?? Promise.resolve()).then(() =>
    client.restore(did, refresh === 'auto' ? undefined : refresh),
  )
  const chain = result.catch(() => {})
  restoreChains.set(did, chain)
  void chain.then(() => {
    if (restoreChains.get(did) === chain) restoreChains.delete(did)
  })
  return result
}
