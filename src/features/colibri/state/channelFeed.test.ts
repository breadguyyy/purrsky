import {type MessageView} from '@colibri-social/sdk'
import {type OutboxEvent} from '@colibri-social/sdk/outbox'

import {ColibriChannelFeed} from './channelFeed'
import {colibriEventBus} from './liveSync'
import {markAsRead} from './markRead'

const channel = 'at:space/did:plc:space/social.colibri.beta.channel.text/3chan'
const community = 'did:plc:space'

function message(rkey: string, text: string): MessageView {
  return {
    uri: `at:space/${community}/social.colibri.beta.channel.text/3chan/did:plc:alice/social.colibri.beta.message/${rkey}` as never,
    rkey,
    channel,
    author: {
      did: 'did:plc:alice' as never,
      handle: 'alice.test',
      displayName: 'Alice',
    } as never,
    text,
    facets: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    attachments: [],
    reactions: [],
    labels: [],
  }
}

function makeRuntime() {
  const outbox = {
    entries: () => [],
    onChange: () => () => {},
    subscribe: () => () => {},
    enqueue: jest.fn(() => ({seq: 1, settled: Promise.resolve({})})),
    retry: jest.fn(),
    discard: jest.fn(),
  }
  return {
    did: 'did:plc:alice',
    outbox,
    readCursors: {
      record: jest.fn(() => true),
    },
    client: {
      messages: {
        list: jest.fn(() => Promise.resolve({items: []})),
        index: {
          get: () => undefined,
          latest: () => undefined,
        },
      },
      live: {
        send: jest.fn(),
      },
    },
  }
}

it('inserts a live message into the channel feed', async () => {
  const runtime = makeRuntime()
  const feed = new ColibriChannelFeed(runtime as never, community, channel)
  feed.start()
  await Promise.resolve()
  await Promise.resolve()
  const incoming = message('3abc', 'hello live')
  colibriEventBus.emit({type: 'message', channel, message: incoming})
  expect(feed.getSnapshot().messages.map(entry => entry.rkey)).toEqual(['3abc'])
  expect(feed.getSnapshot().messages[0]?.text).toBe('hello live')
  feed.dispose()
})

it('only adds completed outbox messages to their destination channel', async () => {
  const otherChannel =
    'at:space/did:plc:space/social.colibri.beta.channel.text/3other'
  const listeners = new Set<(event: OutboxEvent) => void>()
  const base = makeRuntime()
  const runtime = {
    ...base,
    outbox: {
      ...base.outbox,
      subscribe: (listener: (event: OutboxEvent) => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    },
  }
  const first = new ColibriChannelFeed(runtime as never, community, channel)
  const second = new ColibriChannelFeed(
    runtime as never,
    community,
    otherChannel,
  )
  first.start()
  second.start()
  await Promise.resolve()
  await Promise.resolve()

  const emit = (event: OutboxEvent) => {
    for (const listener of listeners) listener(event)
  }
  try {
    emit({
      type: 'sent',
      entry: {seq: 1, op: {t: 'send', channel: otherChannel}},
      message: {...message('sent', 'other channel'), channel: otherChannel},
    } as unknown as OutboxEvent)
    expect(first.getSnapshot().messages).toEqual([])
    expect(second.getSnapshot().messages.map(item => item.rkey)).toEqual([
      'sent',
    ])

    emit({
      type: 'landedAfterDiscard',
      entry: {seq: 2, op: {t: 'forward', from: otherChannel, to: channel}},
      message: message('forwarded', 'forwarded here'),
    } as unknown as OutboxEvent)
    expect(first.getSnapshot().messages.map(item => item.rkey)).toEqual([
      'forwarded',
    ])
    expect(second.getSnapshot().messages.map(item => item.rkey)).toEqual([
      'sent',
    ])
  } finally {
    first.dispose()
    second.dispose()
  }
})

it('marks only the selected channel through the latest message placement', async () => {
  const runtime = makeRuntime()
  const moved = {...message('3old', 'moved'), placement: '3new'}
  const client = {
    ...runtime.client,
    messages: {
      ...runtime.client.messages,
      list: () => Promise.resolve({items: [moved]}),
    },
  }
  const read: string[] = []
  const stop = colibriEventBus.subscribe(event => {
    if (event.type === 'read') read.push(event.channel)
  })
  try {
    await markAsRead({...runtime, client} as never, community, channel)
    expect(runtime.readCursors.record).toHaveBeenCalledWith(
      community,
      '3chan',
      '3new',
    )
    expect(read).toEqual([channel])
  } finally {
    stop()
  }
})

it('keeps a failed channel unread without losing successful Space reads', async () => {
  const runtime = makeRuntime()
  const failed = `${channel}2`
  const alreadyRead = `${channel}3`
  const client = {
    transport: {
      query: () =>
        Promise.resolve({
          statuses: [
            {channel, hasUnread: true},
            {channel: failed, hasUnread: true},
            {channel: alreadyRead, hasUnread: false},
          ],
        }),
    },
    messages: {
      ...runtime.client.messages,
      list: ({channel: ref}: {channel: string}) =>
        ref === failed
          ? Promise.reject(new Error('unavailable'))
          : Promise.resolve({items: [message('3latest', 'latest')]}),
    },
  }
  const read: string[] = []
  const stop = colibriEventBus.subscribe(event => {
    if (event.type === 'read') read.push(event.channel)
  })
  try {
    await expect(
      markAsRead({...runtime, client} as never, community),
    ).rejects.toThrow('unavailable')
    expect(read).toEqual([channel])
    expect(runtime.readCursors.record.mock.calls).toEqual([
      [community, '3chan', '3latest'],
    ])
  } finally {
    stop()
  }
})
