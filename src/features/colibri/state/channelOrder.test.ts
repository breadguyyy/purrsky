import {type CategoryView, type ChannelView} from '@colibri-social/sdk'
import {expect, test} from '@jest/globals'

import {groupChannels, pickTextChannel} from './channelOrder'

function channel(
  key: string,
  category?: string,
  kind = 'text',
  canRead = true,
) {
  const type = `social.colibri.beta.channel.${kind}`
  return {
    space: `at:space/did:plc:space/${type}/${key}`,
    type,
    name: key,
    category,
    viewer: {canRead, canPost: true},
  } as unknown as ChannelView
}

function category(rkey: string, channels: ChannelView[]) {
  return {rkey, name: rkey, channels} as unknown as CategoryView
}

const names = (list: ChannelView[]) => list.map(entry => entry.name)

test('lists uncategorized channels first and categories in display order', () => {
  const general = channel('general', 'community')
  const spaces = channel('spaces', 'community')
  const fresh = channel('fresh', 'community')
  const rules = channel('rules')
  const dangling = channel('dangling', 'deleted')
  const {uncategorized, groups} = groupChannels({
    categories: [category('community', [spaces, general])],
    channels: [general, spaces, fresh, rules, dangling],
  })

  expect(names(uncategorized)).toEqual(['rules', 'dangling'])
  expect(groups.map(group => names(group.channels))).toEqual([
    ['spaces', 'general', 'fresh'],
  ])
})

test('never opens a voice or unreadable channel automatically', () => {
  const layout = {
    categories: [],
    channels: [
      channel('call', undefined, 'voice'),
      channel('secret', undefined, 'text', false),
      channel('first'),
      channel('second'),
    ],
  }

  expect(pickTextChannel(layout, 'call')).toBe('first')
  expect(pickTextChannel(layout, 'secret')).toBe('first')
  expect(pickTextChannel(layout, 'second')).toBe('second')
})
