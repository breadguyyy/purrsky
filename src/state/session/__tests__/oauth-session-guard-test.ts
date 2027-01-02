import {describe, expect, it, jest} from '@jest/globals'

import {
  createRetryingOAuthTransport,
  guardOAuthClient,
  guardOAuthSession,
  StaleOAuthSessionKeyError,
} from '../oauth-session-guard'

function makeSessionFixture({
  did = 'did:plc:alice',
  initialKey = {kty: 'EC', crv: 'P-256', x: 'old-x', y: 'old-y'},
  storedKey,
}: {
  did?: string
  initialKey?: Record<string, string>
  storedKey?: Record<string, string>
}) {
  let activeStored: {dpopKey: {bareJwk: Record<string, string>}} | undefined = {
    dpopKey: {bareJwk: storedKey ?? initialKey},
  }
  const rawGetSession = jest.fn(
    async (_sub: string, _refresh?: boolean | 'auto') => ({
      tokenSet: {access_token: 'tok'},
      dpopKey: activeStored?.dpopKey,
    }),
  )
  const rawDelStored = jest.fn(async (_sub: string, _cause?: unknown) => {
    activeStored = undefined
  })
  const rawGetStored = jest.fn(async (_sub: string) => activeStored)

  const session = {
    did,
    server: {dpopKey: {bareJwk: initialKey}},
    sessionGetter: {
      getStored: rawGetStored,
      getSession: rawGetSession,
      delStored: rawDelStored,
    },
    fetchHandler: jest.fn(async () => new Response('ok', {status: 200})),
  }

  return {
    session,
    rawGetSession,
    rawDelStored,
    rawGetStored,
    setStoredKey(next: Record<string, string> | undefined) {
      activeStored = next ? {dpopKey: {bareJwk: next}} : undefined
    },
  }
}

describe('guardOAuthSession', () => {
  it('throws StaleOAuthSessionKeyError on refresh once stored DPoP key changes while allowing refresh=false reads', async () => {
    const fixture = makeSessionFixture({})
    const guarded = guardOAuthSession(fixture.session)

    fixture.setStoredKey({kty: 'EC', crv: 'P-256', x: 'new-x', y: 'new-y'})

    await expect(
      guarded.sessionGetter.getSession('did:plc:alice', 'auto'),
    ).rejects.toBeInstanceOf(StaleOAuthSessionKeyError)
    await expect(
      guarded.sessionGetter.getSession('did:plc:alice', true),
    ).rejects.toBeInstanceOf(StaleOAuthSessionKeyError)
    expect(fixture.rawGetSession).not.toHaveBeenCalled()

    const readOnly = await guarded.sessionGetter.getSession(
      'did:plc:alice',
      false,
    )
    expect(readOnly).toEqual({
      dpopKey: {bareJwk: {kty: 'EC', crv: 'P-256', x: 'new-x', y: 'new-y'}},
    })
  })

  it('prevents a stale session from deleting a newer session stored under a rotated DPoP key', async () => {
    const fixture = makeSessionFixture({})
    const guarded = guardOAuthSession(fixture.session)

    fixture.setStoredKey({kty: 'EC', crv: 'P-256', x: 'new-x', y: 'new-y'})
    await guarded.sessionGetter.delStored('did:plc:alice', new Error('401'))
    expect(fixture.rawDelStored).not.toHaveBeenCalled()

    // Deleting when keys still match works normally.
    fixture.setStoredKey({kty: 'EC', crv: 'P-256', x: 'old-x', y: 'old-y'})
    await guarded.sessionGetter.delStored('did:plc:alice', new Error('401'))
    expect(fixture.rawDelStored).toHaveBeenCalledTimes(1)
  })

  it('guards every session created by guardOAuthClient idempotently', async () => {
    const fixture = makeSessionFixture({})
    const client = {
      createSession: () => fixture.session,
    }
    guardOAuthClient(client)
    guardOAuthClient(client)
    const session = client.createSession()
    fixture.setStoredKey({kty: 'EC', crv: 'P-256', x: 'rotated', y: 'rotated'})
    await expect(
      session.sessionGetter.getSession('did:plc:alice', 'auto'),
    ).rejects.toBeInstanceOf(StaleOAuthSessionKeyError)
  })
})

describe('createRetryingOAuthTransport', () => {
  type FakeSession = {
    did: 'did:plc:alice'
    server: {dpopKey: {bareJwk: {x: string}}}
    fetchHandler: (pathname: string, init?: RequestInit) => Promise<Response>
  }

  it('retries once with the rotated session when an in-flight call returns 401 after key rotation', async () => {
    const oldSession: FakeSession = {
      did: 'did:plc:alice',
      server: {dpopKey: {bareJwk: {x: 'old'}}},
      fetchHandler: jest.fn<FakeSession['fetchHandler']>(
        async () => new Response('unauth', {status: 401}),
      ),
    }
    const newSession: FakeSession = {
      did: 'did:plc:alice',
      server: {dpopKey: {bareJwk: {x: 'new'}}},
      fetchHandler: jest.fn<FakeSession['fetchHandler']>(
        async () => new Response('ok', {status: 200}),
      ),
    }
    const restore = jest
      .fn<
        (did: string, refresh: boolean | 'auto') => Promise<FakeSession>
      >()
      .mockResolvedValueOnce(oldSession)
      .mockResolvedValueOnce(newSession)

    const transport = createRetryingOAuthTransport(oldSession, restore)
    const res = await transport.fetchHandler('/xrpc/test')
    expect(res.status).toBe(200)
    expect(oldSession.fetchHandler).toHaveBeenCalledTimes(1)
    expect(newSession.fetchHandler).toHaveBeenCalledTimes(1)
    expect(restore).toHaveBeenCalledWith('did:plc:alice', false)
  })

  it('retries once with the latest session when StaleOAuthSessionKeyError is thrown', async () => {
    const oldSession: FakeSession = {
      did: 'did:plc:alice',
      server: {dpopKey: {bareJwk: {x: 'old'}}},
      fetchHandler: jest.fn<FakeSession['fetchHandler']>(async () => {
        throw new StaleOAuthSessionKeyError('did:plc:alice')
      }),
    }
    const newSession: FakeSession = {
      did: 'did:plc:alice',
      server: {dpopKey: {bareJwk: {x: 'new'}}},
      fetchHandler: jest.fn<FakeSession['fetchHandler']>(
        async () => new Response('ok', {status: 200}),
      ),
    }
    const restore = jest
      .fn<
        (did: string, refresh: boolean | 'auto') => Promise<FakeSession>
      >()
      .mockResolvedValueOnce(oldSession)
      .mockResolvedValueOnce(newSession)

    const transport = createRetryingOAuthTransport(oldSession, restore)
    const res = await transport.fetchHandler('/xrpc/test')
    expect(res.status).toBe(200)
    expect(newSession.fetchHandler).toHaveBeenCalledTimes(1)
  })

  it('does not retry a 401 when the DPoP key did not change', async () => {
    const session: FakeSession = {
      did: 'did:plc:alice',
      server: {dpopKey: {bareJwk: {x: 'same'}}},
      fetchHandler: jest.fn<FakeSession['fetchHandler']>(
        async () => new Response('unauth', {status: 401}),
      ),
    }
    const restore = jest
      .fn<
        (did: string, refresh: boolean | 'auto') => Promise<FakeSession>
      >()
      .mockResolvedValue(session)

    const transport = createRetryingOAuthTransport(session, restore)
    const res = await transport.fetchHandler('/xrpc/test')
    expect(res.status).toBe(401)
    expect(session.fetchHandler).toHaveBeenCalledTimes(1)
  })
})
