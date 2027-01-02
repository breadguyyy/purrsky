import {describe, expect, it, jest} from '@jest/globals'
import {type I18n} from '@lingui/core'

import {cachedFormat} from '../cachedFormat'

function createMockI18n() {
  const listeners = new Map<string, Array<() => void>>()
  return {
    i18n: {
      on(event: string, listener: () => void) {
        const list = listeners.get(event) ?? []
        list.push(listener)
        listeners.set(event, list)
      },
    } as unknown as I18n,
    emit(event: string) {
      for (const listener of listeners.get(event) ?? []) {
        listener()
      }
    },
  }
}

describe('cachedFormat', () => {
  it('memoizes repeated calls for the same key and i18n instance', () => {
    const {i18n} = createMockI18n()
    const format = jest.fn(() => '1.2K')

    expect(cachedFormat(i18n, 'count:1234', format)).toBe('1.2K')
    expect(cachedFormat(i18n, 'count:1234', format)).toBe('1.2K')
    expect(format).toHaveBeenCalledTimes(1)
  })

  it('isolates caches across separate i18n instances', () => {
    const first = createMockI18n()
    const second = createMockI18n()
    const formatFirst = jest.fn(() => '1,234')
    const formatSecond = jest.fn(() => '1.234')

    expect(cachedFormat(first.i18n, 'exact:1234', formatFirst)).toBe('1,234')
    expect(cachedFormat(second.i18n, 'exact:1234', formatSecond)).toBe('1.234')
    expect(formatFirst).toHaveBeenCalledTimes(1)
    expect(formatSecond).toHaveBeenCalledTimes(1)
  })

  it('clears the cache when i18n emits change', () => {
    const {i18n, emit} = createMockI18n()
    let calls = 0
    const format = jest.fn(() => `val-${++calls}`)

    expect(cachedFormat(i18n, 'k', format)).toBe('val-1')
    expect(cachedFormat(i18n, 'k', format)).toBe('val-1')
    emit('change')
    expect(cachedFormat(i18n, 'k', format)).toBe('val-2')
    expect(format).toHaveBeenCalledTimes(2)
  })

  it('evicts the oldest entry when exceeding 2000 entries', () => {
    const {i18n} = createMockI18n()
    const firstFormat = jest.fn(() => 'first')

    expect(cachedFormat(i18n, 'key:0', firstFormat)).toBe('first')
    for (let i = 1; i <= 2000; i++) {
      cachedFormat(i18n, `key:${i}`, () => `v:${i}`)
    }

    // key:0 should have been evicted once key:2000 was inserted
    const recompute = jest.fn(() => 'recomputed')
    expect(cachedFormat(i18n, 'key:0', recompute)).toBe('recomputed')
    expect(recompute).toHaveBeenCalledTimes(1)

    // key:2000 should still be cached
    const skip = jest.fn(() => 'should-not-run')
    expect(cachedFormat(i18n, 'key:2000', skip)).toBe('v:2000')
    expect(skip).not.toHaveBeenCalled()
  })

  it('works safely when i18n.on is undefined', () => {
    const i18n = {} as I18n
    const format = jest.fn(() => '42')

    expect(cachedFormat(i18n, 'exact:42', format)).toBe('42')
    expect(cachedFormat(i18n, 'exact:42', format)).toBe('42')
    expect(format).toHaveBeenCalledTimes(1)
  })
})
