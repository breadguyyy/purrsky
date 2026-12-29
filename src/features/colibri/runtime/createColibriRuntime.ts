import {type OAuthSession} from '@atproto/oauth-client-browser'
import {COLLECTIONS} from '@colibri-social/lexicons'
import {
  colibri,
  type KvStore,
  spaceSkey,
} from '@colibri-social/lib'
import {
  type AttachmentView,
  type GifCategoryView,
  type GifView,
  type KeyValueStore,
  type MessageView,
  type NotificationView,
  type ProfileView,
} from '@colibri-social/sdk'
import {
  ColibriClient,
  type ColibriClientOptions,
} from '@colibri-social/sdk/client'
import {Federation} from '@colibri-social/sdk/federation'
import {kvQueue, Outbox, RateBudget} from '@colibri-social/sdk/outbox'
import {
  PreferencesGrant,
  PreferencesSpace,
  RemotePreferences,
} from '@colibri-social/sdk/preferences'
import {
  type ChannelCursor,
  ReadCursorWriter,
} from '@colibri-social/sdk/read-cursors'
import {onlineManager} from '@tanstack/react-query'

import {logger} from '#/logger'
import {listenNetworkConfirmed} from '#/state/events'
import {createOAuthTransport} from '#/state/session/oauth-client-adapter'
import {type SessionAccount} from '#/state/session/types'
import {IS_WEB} from '#/env'
import {createColibriKeyValueStore, createColibriKvStore} from './storage'
import {uploadColibriAttachment} from './uploads'

export type RegisterPushInput = {
  provider: 'webpush' | 'fcm' | 'apns'
  platform: 'web' | 'ios' | 'android' | 'macos'
  endpoint?: string
  p256dh?: string
  auth?: string
  token?: string
  environment?: 'sandbox' | 'production'
}

export type UnregisterPushInput = {
  provider: 'webpush' | 'fcm' | 'apns'
  endpoint?: string
  token?: string
}

export type ColibriRuntime = {
  did: string
  account: SessionAccount
  client: ColibriClient
  store: KeyValueStore
  kv: KvStore
  preferencesSpace: PreferencesSpace
  preferences: RemotePreferences
  federation: Federation
  readCursors: ReadCursorWriter
  outbox: Outbox
  close: () => void
  notifications: {
    list: (params?: {
      limit?: number
      cursor?: string
    }) => Promise<{notifications: NotificationView[]; cursor?: string}>
    getUnreadCount: () => Promise<number>
    updateSeen: (seenAt: string) => Promise<number>
    clear: (clearedAt: string) => Promise<{clearedAt: string; unread: number}>
    markReadFromNotification: (token: string) => Promise<void>
    registerPush: (input: RegisterPushInput) => Promise<void>
    unregisterPush: (input: UnregisterPushInput) => Promise<void>
  }
  profile: {
    get: (actor: string) => Promise<ProfileView>
    put: (record: Record<string, unknown>) => Promise<void>
    setStatus: (input: Record<string, unknown>) => Promise<void>
    setVoice: (voice: unknown) => Promise<void>
  }
  gifs: {
    categories: () => Promise<GifCategoryView[]>
    trending: (params?: {
      limit?: number
      cursor?: string
    }) => Promise<{gifs: GifView[]; cursor?: string}>
    search: (params: {
      q: string
      limit?: number
      cursor?: string
    }) => Promise<{gifs: GifView[]; cursor?: string}>
  }
  server: {
    describe: () => Promise<{features?: string[]}>
  }
  serviceAuth: (request: {
    aud: string
    lxm: string
    exp?: number
  }) => Promise<string>
}

export type CreateColibriRuntimeOptions = {
  account: SessionAccount
  oauthSession: OAuthSession
  /** Tests can skip opening the live socket and background loops. */
  connect?: boolean
  background?: boolean
}

const LIST_NODES_PATH = '/xrpc/social.colibri.beta.server.listNodes'

/**
 * The AppView only lets colibri.social read its responses from a browser, so
 * looking up faster nodes always fails here with a CORS error. Answering as a
 * server without nodes does makes the SDK use the main one, which is where it
 * ends up anyway.
 */
const fetchWithoutNodes: typeof fetch = (input, init) =>
  input instanceof URL && input.pathname === LIST_NODES_PATH
    ? Promise.resolve(new Response(null, {status: 404}))
    : fetch(input, init)

/**
 * Builds one Colibri client per signed-in OAuth account. The client's own
 * outbox is memory-only, so writes go through an Outbox backed by MMKV instead.
 */
export function createColibriRuntime({
  account,
  oauthSession,
  connect = true,
  background = true,
}: CreateColibriRuntimeOptions): ColibriRuntime {
  const did = account.did
  const store = createColibriKeyValueStore(did)
  const kv = createColibriKvStore(did)
  const transport = createOAuthTransport(oauthSession)
  const session = {
    did,
    accountHost: () =>
      account.pdsUrl ? new URL(account.pdsUrl).host : undefined,
    accountIssuer: () => oauthSession.serverMetadata.issuer,
    fetchHandler: transport.fetchHandler,
  }
  const agent = {
    did,
    fetchHandler: session.fetchHandler,
  } as unknown as ColibriClientOptions['agent']

  const client = new ColibriClient({
    agent,
    store,
    watch: 'all',
    ignoreSelf: false,
    catchUp: true,
    ...(IS_WEB ? {fetch: fetchWithoutNodes} : {}),
  })
  const preferencesSpace = new PreferencesSpace(
    client.transport,
    client.records.host,
  )
  const preferences = new RemotePreferences({
    transport: client.transport,
    records: client.records,
    space: preferencesSpace,
  })
  const federation = new Federation({
    transport: client.transport,
    records: client.records,
    space: preferencesSpace,
    host: client.records.host,
    store,
  })
  const grantMemoryKey = 'preferences-grant'
  const preferencesGrant = new PreferencesGrant({
    transport: client.transport,
    space: preferencesSpace,
    host: client.records.host,
    memory: {
      read: () => store.get(grantMemoryKey),
      write: expiresAt => store.set(grantMemoryKey, expiresAt),
    },
  })

  const readCursors = new ReadCursorWriter({
    hydrate: async community => {
      const result = await client.transport.query(
        colibri.channel.listUnreadStatus.main,
        {params: {community, limit: 100}},
      )
      const cursors: ChannelCursor[] = []
      for (const status of result.statuses) {
        const cursor = status.cursor
        const channel = spaceSkey(status.channel)
        if (!cursor || !channel) continue
        cursors.push({channel, cursor})
      }
      return cursors
    },
    persist: async (community, cursors) => {
      await preferencesSpace.write(() =>
        client.records.space.put(
          {
            space: preferencesSpace.space,
            collection: COLLECTIONS.channelRead,
            rkey: community,
          },
          {community, cursors},
        ),
      )
    },
    push: async (community, cursors) => {
      await client.transport.procedure(colibri.channel.putReadCursors.main, {
        body: {community, cursors},
      })
    },
  })

  /*
   * The SDK can't know who is signed in, so messages it returns from a write
   * carry a stand-in author without a name or picture until the live event
   * arrives. The last profile seen fills them in right away.
   */
  let viewer: ProfileView | undefined
  client.live.subscribe(event => {
    if (event.$type === 'viewerEvent') viewer = event.profile
  })
  const withAuthor = (message: MessageView): MessageView =>
    viewer && message.author.did === did
      ? {...message, author: viewer}
      : message

  const budget = new RateBudget()
  const outbox = new Outbox({
    budget,
    queue: kvQueue({owner: did, kv}),
    online: () => onlineManager.isOnline(),
    wake: nudge => listenNetworkConfirmed(nudge),
    target: {
      sendMessage: async input => withAuthor(await client.messages.send(input)),
      editMessage: async input => withAuthor(await client.messages.edit(input)),
      deleteMessage: input => client.messages.delete(input),
      react: input => client.messages.react(input),
      forwardMessage: async input =>
        withAuthor(await client.messages.forward(input)),
      deleteThread: ({thread}) => client.spaces.threads.delete({thread}),
      uploadBlob: async (file, options) => {
        const blobRef = options.space
          ? await client.records.upload(file, {space: options.space})
          : await client.records.repo.upload(file)
        const url =
          `colibri-upload:${blobRef.ref.$link}` as AttachmentView['url']
        client.uploads.attachments.remember(url, {
          blob: blobRef,
          name: file.name,
        })
        options.onProgress?.(1)
        return {
          url,
          name: file.name,
          mimeType: (file.type ||
            'application/octet-stream'),
          size: file.size,
        }
      },
    },
  })

  let closed = false
  const stopFederation = background ? federation.start() : () => {}
  const stopGrant = background ? preferencesGrant.start() : () => {}
  if (background) {
    void outbox.ready().catch(error => {
      logger.warn('colibri outbox failed to load', {safeMessage: String(error)})
    })
  }
  if (connect) {
    void client.connect().catch(error => {
      logger.debug('colibri live connection did not open yet', {
        safeMessage: String(error),
      })
    })
  }

  return {
    did,
    account,
    client,
    store,
    kv,
    preferencesSpace,
    preferences,
    federation,
    readCursors,
    outbox,
    close: () => {
      if (closed) return
      closed = true
      stopFederation()
      stopGrant()
      void readCursors.flush().catch(() => {})
      outbox.dispose()
      client.close()
    },
    notifications: {
      list: params =>
        client.transport.query(colibri.notification.listNotifications.main, {
          params: {limit: params?.limit ?? 50, cursor: params?.cursor},
        }),
      getUnreadCount: async () => {
        const result = await client.transport.query(
          colibri.notification.getUnreadCount.main,
        )
        return result.count
      },
      updateSeen: async seenAt => {
        const result = await client.transport.procedure(
          colibri.notification.updateSeen.main,
          {body: {seenAt}},
        )
        return result.unread
      },
      clear: clearedAt =>
        client.transport.procedure(colibri.notification.clear.main, {
          body: {clearedAt},
        }),
      markReadFromNotification: async token => {
        await client.transport.notifProcedure(
          colibri.notification.markReadFromNotification.main,
          {body: {token}},
        )
      },
      registerPush: async input => {
        await client.transport.notifProcedure(
          colibri.notification.registerPush.main,
          {body: input},
        )
      },
      unregisterPush: async input => {
        await client.transport.notifProcedure(
          colibri.notification.unregisterPush.main,
          {body: input},
        )
      },
    },
    profile: {
      get: async actor => {
        const result = await client.transport.query(
          colibri.actor.getProfile.main,
          {params: {actor}},
        )
        if (result.profile.did === did) viewer = result.profile
        return result.profile
      },
      put: async record => {
        await client.records.repo.put(COLLECTIONS.profile, 'self', record)
      },
      setStatus: async input => {
        await client.transport.procedure(colibri.actor.setStatus.main, {
          body: input,
        })
      },
      setVoice: async () => {
        // Voice presence is published by the voice signal socket. The SDK has
        // no separate presence procedure; keep this hook for callers.
      },
    },
    gifs: {
      categories: async () => {
        const result = await client.transport.query(
          colibri.embed.gifCategories.main,
        )
        return result.categories
      },
      trending: params =>
        client.transport.query(colibri.embed.trendingGifs.main, {
          params: {limit: params?.limit ?? 50, cursor: params?.cursor},
        }),
      search: params =>
        client.transport.query(colibri.embed.searchGifs.main, {
          params: {
            q: params.q,
            limit: params.limit ?? 50,
            cursor: params.cursor,
          },
        }),
    },
    server: {
      describe: () =>
        client.transport.query(colibri.server.describeServer.main),
    },
    serviceAuth: request => client.transport.serviceAuth(request),
  }
}

export {uploadColibriAttachment}
