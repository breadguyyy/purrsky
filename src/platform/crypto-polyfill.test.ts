import {installNativeCrypto} from './crypto-polyfill'

jest.mock('expo-crypto', () => {
  const {webcrypto} = jest.requireActual('node:crypto')
  return {
    CryptoDigestAlgorithm: {SHA256: 'SHA-256', MD5: 'MD5'},
    getRandomValues: (array: Uint8Array) => webcrypto.getRandomValues(array),
    randomUUID: () => webcrypto.randomUUID(),
    digest: (algorithm: string, data: BufferSource) =>
      webcrypto.subtle.digest(algorithm, data),
  }
})

const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto')

afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'crypto', original)
  else Reflect.deleteProperty(globalThis, 'crypto')
})

it('provides native randomness and SHA-256 when crypto is absent', async () => {
  Reflect.deleteProperty(globalThis, 'crypto')
  installNativeCrypto()
  const bytes = new TextEncoder().encode('abc')
  const result = await crypto.subtle.digest({name: 'sha-256'}, bytes)
  expect(Buffer.from(result).toString('hex')).toBe(
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  )
  const random = new Uint8Array(8)
  expect(crypto.getRandomValues(random)).toBe(random)
  await expect(crypto.subtle.digest('MD5', bytes)).rejects.toThrow()
})

it('preserves an existing crypto implementation', () => {
  const existing = {getRandomValues: jest.fn(), subtle: {digest: jest.fn()}}
  Object.defineProperty(globalThis, 'crypto', {configurable: true, value: existing})
  installNativeCrypto()
  expect(globalThis.crypto).toBe(existing)
  expect(globalThis.crypto.subtle).toBe(existing.subtle)
})
