import {ColibriError} from '@colibri-social/lib'
import {
  memoryQueue,
  Outbox,
  type OutboxTarget,
} from '@colibri-social/sdk/outbox'

function makeTarget(overrides: Partial<OutboxTarget> = {}): OutboxTarget {
  return {
    sendMessage: jest.fn(() => Promise.resolve({}) as never),
    editMessage: jest.fn(() => Promise.resolve({}) as never),
    deleteMessage: jest.fn(() => Promise.resolve()),
    react: jest.fn(() => Promise.resolve()),
    forwardMessage: jest.fn(() => Promise.resolve({}) as never),
    deleteThread: jest.fn(() => Promise.resolve()),
    uploadBlob: jest.fn(() => Promise.resolve({}) as never),
    ...overrides,
  }
}

const sendOp = {
  t: 'send' as const,
  channel: 'at:space/did:plc:space/3chan' as never,
  rkey: '3abc',
  text: 'hello',
  files: [],
}

it('moves a queued send from pending to sent', async () => {
  const target = makeTarget()
  const outbox = new Outbox({target, queue: memoryQueue(), online: () => true})
  const events: string[] = []
  outbox.subscribe(event => events.push(event.type))
  try {
    const ticket = outbox.enqueue(sendOp)
    expect(outbox.pendingCount()).toBeGreaterThan(0)
    await ticket.settled
    expect(target.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: sendOp.channel,
        rkey: sendOp.rkey,
        text: sendOp.text,
      }),
    )
    expect(outbox.entries()).toHaveLength(0)
    expect(events).toContain('sent')
  } finally {
    outbox.dispose()
  }
})

it('keeps a failed send for retry or discard', async () => {
  const sendMessage = jest
    .fn()
    .mockRejectedValueOnce(new ColibriError({code: 'Forbidden'}))
    .mockResolvedValueOnce({})
  const target = makeTarget({sendMessage})
  const outbox = new Outbox({target, queue: memoryQueue(), online: () => true})
  try {
    const ticket = outbox.enqueue(sendOp)
    await expect(ticket.settled).rejects.toThrow()
    const failed = outbox.entries()[0]
    expect(failed?.failed).toBe(true)
    outbox.retry(failed.seq)
    await outbox.drain(1000)
    expect(sendMessage).toHaveBeenCalledTimes(2)
    expect(outbox.entries()).toHaveLength(0)
  } finally {
    outbox.dispose()
  }
})
