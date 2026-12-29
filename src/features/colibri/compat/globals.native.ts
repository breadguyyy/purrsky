import RNFile from 'react-native/Libraries/Blob/File'

/**
 * Colibri's attachment download and forward helpers construct a `File` from a
 * fetched Blob. React Native exposes `Blob` but not a global `File`, so fill
 * that gap before the runtime is used.
 */
const globalScope = globalThis as typeof globalThis & {File?: typeof File}
if (!globalScope.File) {
  globalScope.File = RNFile as unknown as typeof File
}
