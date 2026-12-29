import {type MessageView} from '@colibri-social/sdk'

import {continuesGroup} from './messageGroups'

function message(minute: number, extra: object = {}) {
  return {
    author: {did: 'did:plc:alice', displayName: 'Alice'},
    createdAt: new Date(Date.UTC(2026, 0, 1, 12, minute)).toISOString(),
    ...extra,
  } as unknown as MessageView
}

function bridged(minute: number, remoteId: string) {
  return message(minute, {
    author: {did: 'did:plc:bridge', displayName: 'Sam', bridge: {remoteId}},
  })
}

it('groups messages one person sends within five minutes', () => {
  expect(continuesGroup(message(4), message(0))).toBe(true)
  expect(continuesGroup(message(5), message(0))).toBe(false)
  expect(continuesGroup(message(0), undefined)).toBe(false)
  expect(
    continuesGroup(message(1), message(0, {author: {did: 'did:plc:bob'}})),
  ).toBe(false)
})

it('shows the author again on replies and forwarded messages', () => {
  expect(continuesGroup(message(1, {parent: {}}), message(0))).toBe(false)
  expect(continuesGroup(message(1, {forward: {}}), message(0))).toBe(false)
})

it('keeps people apart who write through the same bridge', () => {
  expect(continuesGroup(bridged(1, 'a'), bridged(0, 'a'))).toBe(true)
  expect(continuesGroup(bridged(1, 'a'), bridged(0, 'b'))).toBe(false)
})
