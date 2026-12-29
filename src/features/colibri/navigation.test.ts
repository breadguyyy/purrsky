import {router} from '#/routes'
import {colibriNotificationPath} from './notificationPath'

it('matches Colibri routes under Chat', () => {
  expect(router.matchPath('/chat')[0]).toBe('ColibriHome')
  expect(router.matchPath('/chat/did:plc:space')[0]).toBe('ColibriSpace')
  expect(router.matchPath('/chat/did:plc:space/3abc')[0]).toBe('ColibriChannel')
  expect(
    router.matchPath('/chat/did:plc:space/3abc/thread/3def')[0],
  ).toBe('ColibriThread')
  expect(router.matchPath('/chat/dm')[0]).toBe('ColibriDirectMessages')
  expect(router.matchPath('/chat/dm/abc')[0]).toBe('ColibriDirectMessages')
  expect(router.matchPath('/chat/did:plc:space/manage/overview')[0]).toBe(
    'ColibriAdmin',
  )
  expect(
    router.matchPath('/chat/did:plc:space/manage/roles/3abc')[0],
  ).toBe('ColibriAdmin')
  expect(router.matchPath('/chat/new')[0]).toBe('ColibriCreateSpace')
  expect(router.matchPath('/chat/invite/did:plc:space/3abc')[0]).toBe(
    'ColibriInvite',
  )
  expect(router.matchPath('/messages')[0]).toBe('Messages')
})

it('routes a Colibri push payload to its channel or thread', () => {
  const channel = 'at:space/did:plc:space/social.colibri.beta.channel.text/3abc'
  const thread = 'at:space/did:plc:space/social.colibri.beta.channel.thread/3def'
  const message =
    'at:space/did:plc:space/social.colibri.beta.message/3ghi/did:plc:alice/social.colibri.beta.message/3ghi'
  expect(colibriNotificationPath({channelUri: channel})).toBe(
    '/chat/did:plc:space/3abc',
  )
  expect(
    colibriNotificationPath({channelUri: channel, threadUri: thread}),
  ).toBe('/chat/did:plc:space/3abc/thread/3def')
  expect(
    colibriNotificationPath({
      channelUri: channel,
      threadUri: thread,
      messageUri: message,
    }),
  ).toBe('/chat/did:plc:space/3abc/thread/3def?message=3ghi')
})
