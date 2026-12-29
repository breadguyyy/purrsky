import {buildScopes} from '@colibri-social/lib'

import {
  COLIBRI_APPVIEW_DID,
  COLIBRI_OAUTH_SCOPE_TOKENS,
} from '#/state/session/oauth-config'
import {isColibriScopeGranted} from './oauth'

it('matches the SDK scope list without atproto', () => {
  expect([...COLIBRI_OAUTH_SCOPE_TOKENS]).toEqual(
    buildScopes(COLIBRI_APPVIEW_DID).filter(token => token !== 'atproto'),
  )
})

it('accepts a full Colibri grant', () => {
  expect(
    isColibriScopeGranted(buildScopes(COLIBRI_APPVIEW_DID).join(' ')),
  ).toBe(true)
})

it('rejects a grant missing a permission set or blob access', () => {
  const scope = buildScopes(COLIBRI_APPVIEW_DID).join(' ')
  expect(
    isColibriScopeGranted(
      scope.replace(
        `include:social.colibri.beta.permissionCommunity?aud=${COLIBRI_APPVIEW_DID}#colibri_appview`,
        '',
      ),
    ),
  ).toBe(false)
  expect(
    isColibriScopeGranted(
      scope.replace('blob:*/*', '').replace('atproto', ''),
    ),
  ).toBe(false)
  expect(isColibriScopeGranted(undefined)).toBe(false)
})
