import {colibri} from '@colibri-social/lib'

const mockFetchHandler = jest.fn()
const mockTransport = {
  did: 'did:plc:alice',
  fetchHandler(...args: unknown[]) {
    if (this !== mockTransport) {
      throw new Error('OAuth transport lost its receiver')
    }
    return mockFetchHandler(...args)
  },
}

jest.mock('#/state/session/oauth-client-adapter', () => ({
  createOAuthTransport: () => mockTransport,
}))
jest.mock('#/state/events', () => ({
  listenNetworkConfirmed: () => () => {},
}))
jest.mock('./storage', () => {
  const data = new Map<string, string>()
  const values = new Map<string, unknown>()
  return {
    createColibriKeyValueStore: () => ({
      get: (key: string) => data.get(key),
      set: (key: string, value: string) => data.set(key, value),
      delete: (key: string) => data.delete(key),
    }),
    createColibriKvStore: () => ({
      enabled: () => true,
      get: (_table: string, key: string) => Promise.resolve(values.get(key)),
      values: () => Promise.resolve([]),
      put: (_table: string, key: string, value: unknown) => {
        values.set(key, value)
        return Promise.resolve()
      },
      remove: (_table: string, key: string) => {
        values.delete(key)
        return Promise.resolve()
      },
      removeWhere: () => Promise.resolve(),
      clear: () => Promise.resolve(),
      evictOldest: () => Promise.resolve(),
      close: () => {},
    }),
  }
})

import {createColibriRuntime} from './createColibriRuntime'

beforeEach(() => {
  mockFetchHandler.mockReset()
  mockFetchHandler.mockImplementation((path: string) =>
    Promise.resolve({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: () =>
        Promise.resolve(
          JSON.stringify(
            path.includes('listCommunities')
              ? {communities: []}
              : path.includes('describeServer')
                ? {features: []}
                : {},
          ),
        ),
    }),
  )
  ;(globalThis as {fetch?: unknown}).fetch = jest.fn(() =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({nodes: []}),
      text: () => Promise.resolve(JSON.stringify({nodes: []})),
    }),
  )
})

it('routes AppView queries through the PDS with the Colibri proxy header', async () => {
  const runtime = createColibriRuntime({
    account: {
      did: 'did:plc:alice',
      handle: 'alice.test',
      isOauthSession: true,
    } as never,
    oauthSession: {
      did: 'did:plc:alice',
      serverMetadata: {issuer: 'https://alice.pds.example'},
    } as never,
    connect: false,
    background: false,
  })
  try {
    await runtime.client.transport.query(colibri.actor.listCommunities.main)
    const call = mockFetchHandler.mock.calls.find(([path]) =>
      String(path).includes('/xrpc/social.colibri.beta.actor.listCommunities'),
    ) as [string, {headers: Headers}] | undefined
    expect(call).toBeDefined()
    const [path, init] = call!
    expect(path).toContain('/xrpc/social.colibri.beta.actor.listCommunities')
    expect(init.headers.get('atproto-proxy')).toBe(
      'did:web:api.colibri.social#colibri_appview',
    )
  } finally {
    runtime.close()
  }
})
