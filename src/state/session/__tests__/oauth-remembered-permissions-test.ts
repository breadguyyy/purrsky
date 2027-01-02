import {beforeEach, describe, expect, it, jest} from '@jest/globals'

const mockStore = new Map<string, unknown>()
let mockAccounts: Array<{did: string; handle: string}> = []

jest.mock('@colibri-social/lib', () => ({
  getMissingScopeSets: (scope: string) =>
    scope?.includes('permissionCommunity') ? [] : ['permissionCommunity'],
}))
jest.mock('#/state/persisted', () => ({
  get: (key: string) =>
    key === 'session' ? {accounts: mockAccounts} : undefined,
}))
jest.mock('#/storage', () => ({
  account: {
    get: ([did, key]: [string, string]) => mockStore.get(`${did}:${key}`),
    set: ([did, key]: [string, string], value: unknown) => {
      mockStore.set(`${did}:${key}`, value)
    },
    remove: ([did, key]: [string, string]) => {
      mockStore.delete(`${did}:${key}`)
    },
  },
}))
jest.mock('../oauth-scopes', () => ({
  getOAuthScope: (permissions: import('../oauth-config').OAuthPermission[]) =>
    jest
      .requireActual<typeof import('../oauth-config')>('../oauth-config')
      .buildOAuthScope(undefined, undefined, permissions),
}))

import {OAUTH_SCOPE, OPTIONAL_OAUTH_SCOPES} from '../oauth-config'
import {
  clearRememberedOAuthPermissions,
  extractOptionalOAuthPermissions,
  getOAuthScopeForIdentifier,
  getRememberedOAuthPermissions,
  rememberOAuthPermissions,
} from '../oauth-remembered-permissions'

const DID = 'did:plc:abcdefghijklmnopqrstuvwx'

beforeEach(() => {
  mockStore.clear()
  mockAccounts = [{did: DID, handle: 'alice.bsky.social'}]
})

describe('oauth-remembered-permissions', () => {
  it('extracts optional permissions not already implied by the base scope', () => {
    const scope = `${OAUTH_SCOPE} ${OPTIONAL_OAUTH_SCOPES.colibri} ${OPTIONAL_OAUTH_SCOPES.drive} identity:handle`
    const extracted = extractOptionalOAuthPermissions(scope, DID)
    expect(extracted).toContain('colibri')
    expect(extracted).toContain('drive')
    expect(extracted).toContain('handle')
    expect(extracted).not.toContain('email')
    expect(extracted).not.toContain('standard')
  })

  it('remembers and resolves permissions by DID, handle, and @handle', () => {
    rememberOAuthPermissions(DID, `${OAUTH_SCOPE} ${OPTIONAL_OAUTH_SCOPES.colibri}`)

    expect(getRememberedOAuthPermissions(DID)).toEqual(['colibri'])
    expect(getRememberedOAuthPermissions('alice.bsky.social')).toEqual([
      'colibri',
    ])
    expect(getRememberedOAuthPermissions('@ALICE.BSKY.SOCIAL')).toEqual([
      'colibri',
    ])
  })

  it('builds a combined scope with remembered and extra permissions', () => {
    rememberOAuthPermissions(DID, `${OAUTH_SCOPE} ${OPTIONAL_OAUTH_SCOPES.colibri}`)

    const scope = getOAuthScopeForIdentifier('@alice.bsky.social', ['handle'])
    expect(scope).toContain('identity:handle')
    expect(scope).toContain('include:social.colibri.beta.permissionCommunity')
  })

  it('clears stored permissions on removal or empty grant update', () => {
    rememberOAuthPermissions(DID, `${OAUTH_SCOPE} ${OPTIONAL_OAUTH_SCOPES.colibri}`)
    expect(getRememberedOAuthPermissions(DID)).toEqual(['colibri'])

    clearRememberedOAuthPermissions(DID)
    expect(getRememberedOAuthPermissions(DID)).toEqual([])

    rememberOAuthPermissions(DID, `${OAUTH_SCOPE} ${OPTIONAL_OAUTH_SCOPES.colibri}`)
    rememberOAuthPermissions(DID, OAUTH_SCOPE)
    expect(getRememberedOAuthPermissions(DID)).toEqual([])
  })
})
