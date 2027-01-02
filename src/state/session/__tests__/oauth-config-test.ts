import {
  buildOAuthScope,
  COLIBRI_OAUTH_SCOPE_TOKENS,
  createOAuthMetadata,
  DEFAULT_APPVIEW_AUDIENCE,
  hasOAuthAppViewScope,
  hasOAuthPermission,
  isNativeRedirectUrl,
  nativeRedirectUri,
  type OAuthPermission,
  OPTIONAL_OAUTH_SCOPES,
} from '../oauth-config'

const prodScope =
  'atproto transition:generic transition:email transition:chat.bsky'

it.each([false, true])(
  'preserves prod client identity and declares every requestable scope (native=%s)',
  native => {
    const metadata = createOAuthMetadata({
      baseUrl: 'https://witchsky.app',
      native,
    })
    expect(metadata.client_id).toBe(
      `https://witchsky.app/oauth-client-metadata${native ? '-native' : ''}.json`,
    )
    const permissions = Object.keys(OPTIONAL_OAUTH_SCOPES) as OAuthPermission[]
    const declared = metadata.scope.split(' ')
    for (const permission of permissions) {
      const requested = buildOAuthScope(undefined, undefined, [permission])
      expect(declared).toEqual(expect.arrayContaining(requested.split(' ')))
    }
    expect(metadata.redirect_uris).toEqual([
      native
        ? 'app.witchsky:/auth/callback'
        : 'https://witchsky.app/auth/web/callback',
    ])
  },
)

it('derives the native redirect scheme from the client_id host', () => {
  const metadata = createOAuthMetadata({
    baseUrl: 'https://app.puppykitty.racing',
    native: true,
  })
  expect(metadata.client_id).toBe(
    'https://app.puppykitty.racing/oauth-client-metadata-native.json',
  )
  expect(metadata.redirect_uris).toEqual([
    'racing.puppykitty.app:/auth/callback',
  ])
  expect(nativeRedirectUri('https://app.puppykitty.racing')).toBe(
    'racing.puppykitty.app:/auth/callback',
  )
  expect(() => nativeRedirectUri('http://localhost:8081')).toThrow()
})

it('matches current and legacy native redirect links', () => {
  const schemes = ['racing.puppykitty.app', 'app.witchsky']
  expect(
    isNativeRedirectUrl(
      'racing.puppykitty.app:/auth/callback?code=a&state=b',
      schemes,
    ),
  ).toBe(true)
  expect(
    isNativeRedirectUrl(
      'racing.puppykitty.app://auth/callback?code=a&state=b',
      schemes,
    ),
  ).toBe(true)
  expect(
    isNativeRedirectUrl('app.witchsky://auth/callback?code=a', schemes),
  ).toBe(true)
  expect(isNativeRedirectUrl('racing.puppykitty.app:/other', schemes)).toBe(
    false,
  )
  expect(isNativeRedirectUrl('https://app.puppykitty.racing/', schemes)).toBe(
    false,
  )
  expect(isNativeRedirectUrl('racing.puppykitty.app:/auth/callback', [])).toBe(
    false,
  )
})

it('keeps the default grant stable and adds requested optional access', () => {
  const baseUrl = 'https://canary.witchsky.app'
  const appview = 'did:web:api.blacksky.community#bsky_appview'
  const chat = 'did:web:chat.example.com#bsky_chat'
  expect(createOAuthMetadata({baseUrl, appview, chat})).toEqual(
    createOAuthMetadata({baseUrl}),
  )
  expect(buildOAuthScope(appview, chat)).toBe(prodScope)
  expect(buildOAuthScope(appview, chat, ['handle', 'email'])).toBe(
    `${prodScope} identity:handle`,
  )
})

it('advertises the Colibri permission scope in metadata and requests', () => {
  const metadata = createOAuthMetadata({baseUrl: 'https://witchsky.app'})
  expect(metadata.scope.split(' ')).toEqual(
    expect.arrayContaining([...COLIBRI_OAUTH_SCOPE_TOKENS]),
  )
  expect(buildOAuthScope(undefined, undefined, ['colibri'])).toBe(
    `${prodScope} ${COLIBRI_OAUTH_SCOPE_TOKENS.join(' ')}`,
  )
})

it('does not treat a transition grant as handle permission', () => {
  expect(hasOAuthPermission(prodScope, 'handle')).toBe(false)
  expect(hasOAuthPermission(`${prodScope} identity:handle`, 'handle')).toBe(
    true,
  )
  expect(hasOAuthPermission(prodScope, 'email')).toBe(true)
  expect(hasOAuthAppViewScope(prodScope, DEFAULT_APPVIEW_AUDIENCE)).toBe(true)
  expect(
    hasOAuthAppViewScope(prodScope, 'did:web:custom.example#bsky_appview'),
  ).toBe(true)
  expect(hasOAuthPermission('atproto', 'handle')).toBe(false)
  expect(hasOAuthPermission('atproto transition:generic', 'email')).toBe(false)
})

it('still recognizes existing granular grants', () => {
  expect(
    hasOAuthPermission('atproto account?attr=email&action=manage', 'email'),
  ).toBe(true)
  expect(hasOAuthPermission('atproto account:email', 'email')).toBe(false)
  expect(hasOAuthPermission('atproto identity?attr=handle', 'handle')).toBe(
    true,
  )
  const scope = `rpc:app.bsky.notification.listNotifications?aud=${encodeURIComponent(DEFAULT_APPVIEW_AUDIENCE)}`
  expect(hasOAuthAppViewScope(scope, DEFAULT_APPVIEW_AUDIENCE)).toBe(true)
  expect(
    hasOAuthAppViewScope(scope, 'did:web:custom.example#bsky_appview'),
  ).toBe(false)
})

it('rejects malformed service audiences', () => {
  for (const appview of [
    '*',
    'did:web:example.com',
    'did:web:example.com#bsky_appview identity:*',
  ]) {
    expect(() =>
      createOAuthMetadata({baseUrl: 'https://witchsky.app', appview}),
    ).toThrow()
  }
})

it('preserves subpath base URLs for GitHub Pages hosted metadata', () => {
  const metadata = createOAuthMetadata({
    baseUrl: 'https://breadguyyy.github.io/purrsky/',
    clientName: 'Purrsky Bread',
    native: true,
  })
  expect(metadata.client_id).toBe(
    'https://breadguyyy.github.io/purrsky/oauth-client-metadata-native.json',
  )
  expect(metadata.client_uri).toBe('https://breadguyyy.github.io/purrsky')
  expect(metadata.redirect_uris).toEqual(['io.github.breadguyyy:/auth/callback'])
})

it('checks forums and standard.site optional permissions', () => {
  expect(hasOAuthPermission(prodScope, 'forums')).toBe(false)
  expect(
    hasOAuthPermission(`${prodScope} include:at.redth.authParticipate`, 'forums'),
  ).toBe(true)
  expect(hasOAuthPermission(prodScope, 'standard')).toBe(true)
  expect(hasOAuthPermission('atproto', 'standard')).toBe(false)
  expect(
    hasOAuthPermission(`atproto ${OPTIONAL_OAUTH_SCOPES.standard}`, 'standard'),
  ).toBe(true)
})
