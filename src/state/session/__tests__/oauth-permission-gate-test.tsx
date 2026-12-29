import {Text} from 'react-native'
import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {fireEvent, render, screen, waitFor} from '@testing-library/react-native'

const mockLogin = jest.fn()
const mockRestore = jest.fn()
const mockReauthenticate = jest.fn()
const did = 'did:plc:alice'
let mockIsOauthSession = true
let mockOAuthSession: {getTokenInfo: () => Promise<{scope: string}>}

jest.mock('@colibri-social/lib', () => ({
  getMissingScopeSets: (scope: string) =>
    scope?.includes('permissionCommunity') ? [] : ['permissionCommunity'],
}))

jest.mock('#/state/session', () => ({
  useOAuthSession: () => mockOAuthSession,
  useSession: () => ({
    currentAccount: {did: 'did:plc:alice', isOauthSession: mockIsOauthSession},
  }),
  useSessionApi: () => ({
    resumeSession: mockLogin,
    reauthenticateAccount: mockReauthenticate,
  }),
}))
jest.mock('../oauth-client-adapter', () => ({
  restoreOAuthSession: (...args: unknown[]) => mockRestore(...args),
}))
jest.mock('../oauth-scopes', () => ({
  getOAuthScope: (permissions: import('../oauth-config').OAuthPermission[]) =>
    jest
      .requireActual<typeof import('../oauth-config')>('../oauth-config')
      .buildOAuthScope(undefined, undefined, permissions),
}))
let mockIsWeb = false
jest.mock('#/env', () => ({
  get IS_WEB() {
    return mockIsWeb
  },
}))
jest.mock('#/alf', () => ({
  atoms: {},
  web: (style: unknown) => style,
  useTheme: () => ({atoms: {}}),
}))
jest.mock('#/state/events', () => ({listenNetworkConfirmed: () => () => {}}))
jest.mock('#/features/colibri/state/feedCache', () => ({
  feedCacheFor: () => ({preload: jest.fn(), dispose: jest.fn()}),
}))
jest.mock('#/features/colibri/state/liveSync', () => ({
  mountLiveSync: () => () => {},
}))
jest.mock('#/features/colibri/runtime/createColibriRuntime', () => ({
  createColibriRuntime: ({account}: {account: {did: string}}) => ({
    did: account.did,
    client: {live: {on: () => () => {}, status: () => 'open'}},
    close: jest.fn(),
  }),
}))
jest.mock('#/components/Dialog', () => ({
  Handle: () => null,
  Close: () => null,
  ScrollableInner: ({children}: {children: React.ReactNode}) => {
    const {View} =
      jest.requireActual<typeof import('react-native')>('react-native')
    return <View testID="permission-dialog-surface">{children}</View>
  },
}))
jest.mock('#/components/Admonition', () => ({
  Admonition:
    jest.requireActual<typeof import('react-native')>('react-native').Text,
}))
jest.mock('#/components/Typography', () => ({
  Text: jest.requireActual<typeof import('react-native')>('react-native').Text,
}))
jest.mock('#/components/Loader', () => ({Loader: () => null}))
jest.mock('#/components/Button', () => ({
  Button:
    jest.requireActual<typeof import('react-native')>('react-native').Pressable,
  ButtonText:
    jest.requireActual<typeof import('react-native')>('react-native').Text,
}))

import {OAuthPermissionGate} from '#/components/dialogs/OAuthPermissionGate'
import {
  ColibriAuthGate,
  ColibriRuntimeHost,
  useColibriRuntime,
} from '#/features/colibri/runtime/provider'
import {type OAuthPermission} from '../oauth-config'

function showGate(standalone = false, permission: OAuthPermission = 'handle') {
  const i18n = setupI18n({locale: 'en', messages: {en: {}}})
  return render(
    <I18nProvider i18n={i18n}>
      <OAuthPermissionGate permission={permission} standalone={standalone}>
        <Text>handle editor</Text>
      </OAuthPermissionGate>
    </I18nProvider>,
  )
}

beforeEach(() => {
  jest.clearAllMocks()
  mockIsWeb = false
  mockIsOauthSession = true
  mockRestore.mockResolvedValue({
    getTokenInfo: () =>
      Promise.resolve({scope: 'atproto account:email?action=manage'}),
  })
  mockLogin.mockResolvedValue(undefined)
})

it('starts OAuth directly and retains previously approved optional access', async () => {
  let finishLogin!: (account: unknown) => void
  mockReauthenticate.mockReturnValue(
    new Promise(resolve => {
      finishLogin = resolve
    }),
  )
  showGate()
  fireEvent.press(await screen.findByText('Continue to authorization'))
  expect(mockReauthenticate).toHaveBeenCalledWith(
    {did, isOauthSession: true},
    {
      scope:
        'atproto transition:generic transition:email transition:chat.bsky identity:handle',
      directOAuth: true,
    },
  )
  expect(mockLogin).not.toHaveBeenCalled()
  expect(screen.queryByText('handle editor')).toBeNull()
  mockRestore.mockResolvedValue({
    getTokenInfo: () => Promise.resolve({scope: 'atproto identity:handle'}),
  })
  finishLogin({did, isOauthSession: true})
  await screen.findByText('handle editor')
  expect(mockLogin).toHaveBeenCalledTimes(1)
})

it.each(['cancelled', 'missing permission', 'wrong account'])(
  'keeps the action blocked after %s',
  async reason => {
    if (reason === 'missing permission')
      mockReauthenticate.mockResolvedValue({did, isOauthSession: true})
    else mockReauthenticate.mockRejectedValue(new Error(reason))
    showGate()
    fireEvent.press(await screen.findByText('Continue to authorization'))
    await waitFor(() => expect(mockReauthenticate).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(screen.getByText('Continue to authorization')).toBeTruthy(),
    )
    expect(mockLogin).not.toHaveBeenCalled()
    expect(screen.queryByText('handle editor')).toBeNull()
  },
)

it('accepts a legacy session chosen from the login form', async () => {
  mockReauthenticate.mockResolvedValue({did, isOauthSession: false})
  showGate()
  fireEvent.press(await screen.findByText('Continue to authorization'))
  await waitFor(() =>
    expect(mockLogin).toHaveBeenCalledWith({did, isOauthSession: false}),
  )
})

it('gives standalone permission prompts a proper dialog surface', async () => {
  showGate(true)
  await screen.findByText('Continue to authorization')
  expect(screen.getByTestId('permission-dialog-surface')).toBeTruthy()
})

it('prompts app-password accounts directly for Colibri without a loader', async () => {
  mockIsOauthSession = false
  showGate(false, 'colibri')
  expect(
    await screen.findByText('Continue to authorization'),
  ).toBeTruthy()
  expect(screen.queryByText('handle editor')).toBeNull()
  expect(mockRestore).not.toHaveBeenCalled()
  fireEvent.press(screen.getByText('Continue to authorization'))
  expect(mockReauthenticate).toHaveBeenCalledWith(
    {did, isOauthSession: false},
    {
      scope:
        'atproto transition:generic transition:email transition:chat.bsky blob:*/* repo:blue.moji.collection.item repo:blue.moji.packs.pack repo:blue.moji.packs.packitem rpc:social.colibri.beta.sync.subscribeEvents?aud=* rpc:social.colibri.beta.voice.subscribeSignals?aud=* rpc:social.colibri.beta.voice.moderate?aud=* rpc:social.colibri.labeler.linkExternalAccount?aud=* rpc:social.colibri.labeler.unlinkExternalAccount?aud=* include:social.colibri.beta.permissionAccount?aud=did:web:api.colibri.social#colibri_appview include:social.colibri.beta.permissionCommunity?aud=did:web:api.colibri.social#colibri_appview include:social.colibri.beta.permissionMessaging?aud=did:web:api.colibri.social#colibri_appview include:social.colibri.beta.permissionNotification?aud=did:web:api.colibri.social#colibri_appview include:social.colibri.beta.permissionPush?aud=did:web:api.colibri.social#colibri_notifs',
      directOAuth: true,
    },
  )
})

it('opens Spaces after granting Colibri on the same OAuth account without remounting', async () => {
  const i18n = setupI18n({locale: 'en', messages: {en: {}}})
  const client = new QueryClient()
  mockOAuthSession = {
    getTokenInfo: async () => ({scope: 'atproto transition:generic'}),
  }
  mockRestore.mockResolvedValue(mockOAuthSession)
  mockReauthenticate.mockResolvedValue({did, isOauthSession: true})

  function Spaces() {
    const {runtime} = useColibriRuntime()
    return <Text>{runtime ? `Spaces for ${runtime.did}` : 'No Spaces yet'}</Text>
  }

  function chat() {
    return (
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={client}>
          <ColibriRuntimeHost>
            <ColibriAuthGate>
              <Spaces />
            </ColibriAuthGate>
          </ColibriRuntimeHost>
        </QueryClientProvider>
      </I18nProvider>
    )
  }

  const {rerender} = render(chat())
  const authorize = await screen.findByText('Continue to authorization')
  const granted = {
    getTokenInfo: async () => ({scope: 'atproto permissionCommunity blob:*/*'}),
  }
  mockRestore.mockResolvedValue(granted)
  fireEvent.press(authorize)
  await waitFor(() => expect(mockLogin).toHaveBeenCalled())
  expect(screen.queryByText('No Spaces yet')).toBeNull()

  mockOAuthSession = granted
  rerender(chat())
  await screen.findByText(`Spaces for ${did}`)
})

it('requests explicit handle access for a saved transition grant', async () => {
  mockRestore.mockResolvedValue({
    getTokenInfo: () =>
      Promise.resolve({
        scope:
          'atproto transition:generic transition:email transition:chat.bsky',
      }),
  })
  mockReauthenticate.mockResolvedValue({did, isOauthSession: true})
  showGate()
  fireEvent.press(await screen.findByText('Continue to authorization'))
  expect(screen.queryByText('handle editor')).toBeNull()
  expect(mockReauthenticate).toHaveBeenCalledWith(
    {did, isOauthSession: true},
    {
      scope:
        'atproto transition:generic transition:email transition:chat.bsky identity:handle',
      directOAuth: true,
    },
  )
  await waitFor(() =>
    expect(
      screen.getByText('The requested permission was not granted.'),
    ).toBeTruthy(),
  )
  expect(mockLogin).not.toHaveBeenCalled()
})
