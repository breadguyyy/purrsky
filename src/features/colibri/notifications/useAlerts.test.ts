jest.mock('expo-notifications', () => ({}))
jest.mock('../runtime/provider', () => ({useColibriRuntime: jest.fn()}))
jest.mock('../navigation', () => ({openColibriNotification: jest.fn()}))

import {toDatetimeString} from '@atproto/syntax'
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '@colibri-social/sdk/preferences'

import {shouldAlertColibriNotification} from './useAlerts'

const type = 'at:space/did:plc:space/social.colibri.beta.channel'
const channel = `${type}.text/3chan`
const thread = `${type}.thread/3thread`

function alerts(
  notification: object,
  viewingChannel?: string,
  preferences?: Partial<Preferences>,
) {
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
      preferences: {
        ...DEFAULT_PREFERENCES,
        notificationLevel: 'all',
        ...preferences,
      },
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

it('silences a muted channel and its threads without silencing siblings', () => {
  const muted: Partial<Preferences> = {
    mutes: [
      {
        subject: {kind: 'channel', channel},
        createdAt: toDatetimeString('2026-01-01T00:00:00Z'),
      },
    ],
  }
  expect(alerts({}, undefined, muted)).toBe(false)
  expect(alerts({thread}, undefined, muted)).toBe(false)
  expect(alerts({channel: `${type}.text/other`}, undefined, muted)).toBe(true)
})

it('silences the whole Space but leaves other Spaces alone', () => {
  const muted = {spaceLevels: {'did:plc:space': 'nothing'}} as const
  expect(alerts({thread}, undefined, muted)).toBe(false)
  expect(alerts({community: 'did:plc:elsewhere'}, undefined, muted)).toBe(true)
})

it('stays quiet about voice channel chatter, but not mentions in it', () => {
  const voice = `${type}.voice/3voice`
  expect(alerts({channel: voice, kind: 'message'})).toBe(false)
  expect(alerts({channel: voice, kind: 'mention'})).toBe(true)
})
