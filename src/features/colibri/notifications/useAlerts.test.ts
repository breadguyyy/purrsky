jest.mock('expo-notifications', () => ({}))
jest.mock('../runtime/provider', () => ({useColibriRuntime: jest.fn()}))
jest.mock('../navigation', () => ({openColibriNotification: jest.fn()}))

import {DEFAULT_PREFERENCES} from '@colibri-social/sdk/preferences'

import {shouldAlertColibriNotification} from './useAlerts'

const type = 'at:space/did:plc:space/social.colibri.beta.channel'
const channel = `${type}.text/3chan`
const thread = `${type}.thread/3thread`

function alerts(notification: object, viewingChannel?: string) {
  return shouldAlertColibriNotification(
    {
      kind: 'mention',
      author: {did: 'did:plc:bob'},
      community: 'did:plc:space',
      channel,
      indexedAt: new Date().toISOString(),
      ...notification,
    } as never,
    {
      preferences: {...DEFAULT_PREFERENCES, notificationLevel: 'all'},
      ownDid: 'did:plc:alice',
      onlineState: 'online',
      viewingChannel,
    },
  )
}

it('stays quiet only for the channel or thread on screen', () => {
  expect(alerts({}, channel)).toBe(false)
  expect(alerts({})).toBe(true)
  expect(alerts({thread}, thread)).toBe(false)
  expect(alerts({thread}, channel)).toBe(true)
  expect(alerts({}, thread)).toBe(true)
})

it('stays quiet about voice channel chatter, but not mentions in it', () => {
  const voice = `${type}.voice/3voice`
  expect(alerts({channel: voice, kind: 'message'})).toBe(false)
  expect(alerts({channel: voice, kind: 'mention'})).toBe(true)
})
