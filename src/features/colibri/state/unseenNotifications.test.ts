import {UnseenNotifications} from './unseenNotifications'

const notification = (id: string, channel: string, extra: object = {}) =>
  ({id, channel, ...extra}) as Parameters<UnseenNotifications['add']>[0]

it('counts what reading a channel clears, and only once', () => {
  const unseen = new UnseenNotifications()
  unseen.replace([
    notification('1', 'general'),
    notification('2', 'general', {seenAt: '2026-01-01T00:00:00Z'}),
    notification('3', 'general', {thread: 'thread'}),
  ])
  unseen.add(notification('4', 'general'))
  unseen.add(notification('4', 'general'))

  expect(unseen.read('general')).toBe(2)
  expect(unseen.read('general')).toBe(0)
  expect(unseen.read('thread')).toBe(1)
})
