import {type MessageView} from '@colibri-social/sdk'

import {ColibriFeedCache} from './feedCache'
import {colibriEventBus} from './liveSync'

const community = 'did:plc:space'
const ref = (key: string) =>
  `at:space/${community}/social.colibri.beta.channel.text/${key}`

function message(channel: string, rkey: string): MessageView {
  return {
    uri: `${channel}/${rkey}` as never,
    rkey,
    channel: channel as never,
    author: {did: 'did:plc:bob'} as never,
    text: rkey,
    createdAt: '2026-01-01T00:00:00.000Z',
    attachments: [],
    reactions: [],
    labels: [],
  }
}

function setup(stored = new Map<string, string>()) {
  const list = jest.fn(({channel}: {channel: string}) =>
    Promise.resolve({items: [message(channel, '3aaa')], cursor: undefined}),
  )
  const runtime = {
    did: 'did:plc:alice',
    outbox: {
      entries: () => [],
      onChange: () => () => {},
      subscribe: () => () => {},
    },
    store: {
      get: (key: string) => stored.get(key),
      set: (key: string, value: string) => stored.set(key, value),
    },
    client: {messages: {list}},
  }
  const cache = new ColibriFeedCache(runtime as never)
  const visit = async (key: string) => {
    const feed = cache.get(community, ref(key))
    const release = cache.retain(feed)
    for (let i = 0; i < 3; i++) await Promise.resolve()
    release()
    return feed
  }
  return {cache, list, stored, visit}
}

it('shows a channel again without loading, with what arrived since', async () => {
  const {cache, list, visit} = setup()
  await visit('one')
  colibriEventBus.emit({
    type: 'message',
    channel: ref('one'),
    message: message(ref('one'), '3bbb'),
  })
  const again = await visit('one')
  expect(again.getSnapshot().messages.map(m => m.rkey)).toEqual([
    '3bbb',
    '3aaa',
  ])
  expect(list).toHaveBeenCalledTimes(1)
  cache.dispose()
})

it('drops old channels but not the most used ones', async () => {
  const {cache, list, visit} = setup()
  await visit('rare')
  for (let i = 0; i < 3; i++) await visit('daily')
  for (let i = 0; i < 20; i++) await visit(`c${i}`)
  list.mockClear()
  await visit('daily')
  expect(list).not.toHaveBeenCalled()
  await visit('rare')
  expect(list).toHaveBeenCalledTimes(1)
  cache.dispose()
})

it('loads the most used channels ahead on the next start', async () => {
  const first = setup()
  await first.visit('once')
  for (let i = 0; i < 3; i++) {
    for (const key of ['a', 'b', 'c', 'd', 'e']) await first.visit(key)
  }
  first.cache.dispose()

  const {cache, list} = setup(first.stored)
  cache.preload()
  expect(list.mock.calls.map(([{channel}]) => channel).sort()).toEqual(
    ['a', 'b', 'c', 'd', 'e'].map(ref),
  )
  cache.dispose()
})
