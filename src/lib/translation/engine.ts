import {type TranslationState} from './types'

export type TranslationEngine = 'on-device' | 'bergamot' | 'mymemory' | 'none'

/**
 * Picks the inline engine for one translation call. Manual taps keep the
 * existing behaviour: on-device where it exists, otherwise the configured
 * link-out provider. Automatic translation needs an engine that works
 * everywhere, so it uses MyMemory (and the daily quota) instead. Bergamot does
 * both itself, so that no text leaves the device once it is chosen. The choice
 * can be synced to a device that cannot run it, which then acts as if there was
 * none.
 */
export function resolveTranslationEngine({
  isAuto,
  provider,
  isOnDeviceSupported,
  isBergamotSupported,
}: {
  isAuto: boolean
  provider: string
  isOnDeviceSupported: boolean
  isBergamotSupported: boolean
}): TranslationEngine {
  if (provider === 'bergamot' && isBergamotSupported) return 'bergamot'
  if (provider === 'mymemory') return 'mymemory'
  if (isAuto) return 'mymemory'
  return isOnDeviceSupported ? 'on-device' : 'none'
}

/**
 * Automatic translations fail quietly: the post goes back to looking idle so
 * its Translate link is available, and it is not retried on the next scroll.
 */
export function isSilentlyFailed(state: TranslationState | undefined) {
  return state?.status === 'error' && state.silent === true
}
