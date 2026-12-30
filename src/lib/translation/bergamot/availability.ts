import BergamotTranslator from '@bsky.app/expo-bergamot-translator'

/** The engine needs a 64-bit device, and Android 9 or later. */
export const IS_BERGAMOT_SUPPORTED: boolean =
  BergamotTranslator?.isAvailable ?? false
