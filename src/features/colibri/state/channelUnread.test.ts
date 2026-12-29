import {QueryClient} from '@tanstack/react-query'

import {
  countUnreadMentions,
  isChannelUnread,
  setChannelUnread,
} from './channelUnread'
import {colibriKeys} from './keys'

const space = 'did:plc:space'
const text = `at:space/${space}/social.colibri.beta.channel.text/3text` as const
const other =
  `at:space/${space}/social.colibri.beta.channel.text/3other` as const
const voice =
  `at:space/${space}/social.colibri.beta.channel.voice/3voice` as const

function seed() {
  const queryClient = new QueryClient()
  const unread = [
    {channel: text, hasUnread: true, unreadMentions: 2},
    {channel: other, hasUnread: true, unreadMentions: 0},
  ]
  const all = colibriKeys.unreadChannels([space])
  const layout = colibriKeys.spaceLayout(space)
  queryClient.setQueryData(all, unread)
  queryClient.setQueryData(layout, {unread, channels: []})
  return {
    queryClient,
    all: () => queryClient.getQueryData(all),
    layout: () => queryClient.getQueryData(layout),
  }
}

it('counts mentions, not ordinary unread channels', () => {
  expect(countUnreadMentions(undefined)).toBe(0)
  expect(
    countUnreadMentions([
      {unreadMentions: 0},
      {unreadMentions: 2},
      {unreadMentions: 1},
    ]),
  ).toBe(3)
  expect(countUnreadMentions([{unreadMentions: 0}])).toBe(0)
})

it('clears a read channel everywhere and leaves the others unread', () => {
  const cache = seed()
  setChannelUnread(cache.queryClient, text, false)
  const expected = [
    {channel: text, hasUnread: false, unreadMentions: 0},
    {channel: other, hasUnread: true, unreadMentions: 0},
  ]
  expect(cache.all()).toEqual(expected)
  expect(countUnreadMentions(cache.all() as typeof expected)).toBe(0)
  expect(cache.layout()).toEqual({unread: expected, channels: []})
  cache.queryClient.clear()
})

it('ignores threads and other refs that are not listed channels', () => {
  const cache = seed()
  const before = cache.all()
  setChannelUnread(cache.queryClient, `${text}-thread`, true)
  expect(cache.all()).toBe(before)
  cache.queryClient.clear()
})

it('never counts a voice channel, whose chat cannot be opened', () => {
  const status = {hasUnread: true, unreadMentions: 0}
  expect(isChannelUnread({...status, channel: voice})).toBe(false)
  expect(isChannelUnread({...status, channel: text})).toBe(true)
})
