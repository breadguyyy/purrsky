import * as persisted from '#/state/persisted'
import {isColibriScopeGranted} from '#/features/colibri/oauth'
import {account as accountStorage} from '#/storage'
import {
  hasOAuthPermission,
  hasOAuthSpaceScope,
  OAUTH_SCOPE,
  type OAuthPermission,
  OPTIONAL_OAUTH_SCOPES,
} from './oauth-config'
import {getOAuthScope} from './oauth-scopes'

const OPTIONAL_PERMISSION_KEYS = Object.keys(
  OPTIONAL_OAUTH_SCOPES,
) as OAuthPermission[]

function isOptionalPermissionKey(value: string): value is OAuthPermission {
  return value in OPTIONAL_OAUTH_SCOPES
}

export function extractOptionalOAuthPermissions(
  scope: string,
  did: string,
): OAuthPermission[] {
  return OPTIONAL_PERMISSION_KEYS.filter(key => {
    if (key === 'colibri') return isColibriScopeGranted(scope)
    if (key === 'drive') return hasOAuthSpaceScope(scope, did)
    return (
      !hasOAuthPermission(OAUTH_SCOPE, key) && hasOAuthPermission(scope, key)
    )
  })
}

export function rememberOAuthPermissions(did: string, scope: string): void {
  if (!did || !scope) return
  const granted = extractOptionalOAuthPermissions(scope, did)
  try {
    if (granted.length > 0) {
      accountStorage?.set?.([did, 'oauthPermissions'], granted)
    } else {
      accountStorage?.remove?.([did, 'oauthPermissions'])
    }
  } catch {
    // Ignore partial storage mocks in tests or transient storage errors.
  }
}

export function clearRememberedOAuthPermissions(did: string): void {
  if (!did) return
  try {
    accountStorage?.remove?.([did, 'oauthPermissions'])
  } catch {
    // Ignore partial storage mocks in tests or transient storage errors.
  }
}

export function getRememberedOAuthPermissions(
  identifier: string,
): OAuthPermission[] {
  const raw = identifier.trim()
  if (!raw) return []
  const normalized = raw.replace(/^@/, '').toLowerCase()
  let did: string | undefined
  if (normalized.startsWith('did:')) {
    did = raw
  } else {
    try {
      const accounts = persisted.get?.('session')?.accounts
      did = accounts?.find(
        a => a.did === raw || a.handle.toLowerCase() === normalized,
      )?.did
    } catch {
      did = undefined
    }
  }
  if (!did) return []
  try {
    const stored = accountStorage?.get?.([did, 'oauthPermissions'])
    if (!Array.isArray(stored)) return []
    return stored.filter(isOptionalPermissionKey)
  } catch {
    return []
  }
}

export function getOAuthScopeForIdentifier(
  identifier: string,
  extra: OAuthPermission[] = [],
): string {
  const merged = [
    ...new Set([...getRememberedOAuthPermissions(identifier), ...extra]),
  ]
  return getOAuthScope(merged)
}
