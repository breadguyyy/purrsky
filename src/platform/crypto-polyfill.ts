import {
  CryptoDigestAlgorithm,
  digest,
  getRandomValues,
  randomUUID,
} from 'expo-crypto'

/** Install the WebCrypto operations required by native dependencies. */
export function installNativeCrypto() {
  if (!globalThis.crypto) {
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: {getRandomValues, randomUUID},
    })
  }
  if (!globalThis.crypto.subtle) {
    Object.defineProperty(globalThis.crypto, 'subtle', {
      configurable: true,
      value: {
        digest(algorithm: AlgorithmIdentifier, data: BufferSource) {
          const name =
            typeof algorithm === 'string' ? algorithm : algorithm.name
          const normalized = name.toUpperCase()
          const supported = Object.values(CryptoDigestAlgorithm).find(
            value => value === normalized && value.startsWith('SHA-'),
          )
          if (!supported) {
            return Promise.reject(
              new Error(`Unsupported digest algorithm: ${name}`),
            )
          }
          return digest(supported, data)
        },
      },
    })
  }
}
