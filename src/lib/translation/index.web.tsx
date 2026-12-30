import {useCallback} from 'react'

import {useGoogleTranslate} from '#/lib/hooks/useGoogleTranslate'
import {
  useMymemoryEmail,
  useTranslationServicePreference,
} from '#/state/preferences/translation-service-preference'
import {useBergamotTranslate} from './bergamot'
import {IS_BERGAMOT_SUPPORTED} from './bergamot/availability'
import {resolveTranslationEngine} from './engine'
import {translateWithMyMemory} from './mymemory'
import {TranslationStateProvider} from './state'
import {type TranslationFunctionParams, type TranslationResult} from './types'

export {useTranslate} from './state'
export * from './types'
export * from './utils'

/**
 * Web translation. Browsers have no translator of their own to call, so inline
 * translation takes Mozilla's models or MyMemory; with any other provider a
 * manual translation opens an external service.
 */
export function Provider({children}: React.PropsWithChildren<unknown>) {
  const googleTranslate = useGoogleTranslate()
  const provider = useTranslationServicePreference()
  const email = useMymemoryEmail()
  const translateWithBergamot = useBergamotTranslate()

  const resolveEngine = useCallback(
    (params: TranslationFunctionParams) =>
      params.forceGoogleTranslate
        ? 'none'
        : resolveTranslationEngine({
            isAuto: Boolean(params.isAuto),
            provider,
            isOnDeviceSupported: false,
            isBergamotSupported: IS_BERGAMOT_SUPPORTED,
          }),
    [provider],
  )

  const canTranslateInline = useCallback(
    (params: TranslationFunctionParams) => resolveEngine(params) !== 'none',
    [resolveEngine],
  )

  const translateInline = useCallback(
    (params: TranslationFunctionParams): Promise<TranslationResult> =>
      resolveEngine(params) === 'bergamot'
        ? translateWithBergamot(params)
        : translateWithMyMemory({
            text: params.text,
            targetLanguage: params.expectedTargetLanguage,
            sourceLanguage: params.expectedSourceLanguage,
            email,
          }),
    [email, resolveEngine, translateWithBergamot],
  )

  const openExternal = useCallback(
    (params: TranslationFunctionParams) =>
      googleTranslate(
        params.text,
        params.expectedTargetLanguage,
        params.expectedSourceLanguage,
      ),
    [googleTranslate],
  )

  return (
    <TranslationStateProvider
      canTranslateInline={canTranslateInline}
      translateInline={translateInline}
      openExternal={openExternal}>
      {children}
    </TranslationStateProvider>
  )
}
