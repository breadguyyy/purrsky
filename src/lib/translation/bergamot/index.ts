import {useCallback} from 'react'
import {useLingui} from '@lingui/react/macro'

import {codeToLanguageName} from '#/locale/helpers'
import {logger} from '#/logger'
import {type TranslationFunctionParams, type TranslationResult} from '../types'
import {guessLanguage} from '../utils'
import {requestTranslation} from './client'
import {TranslatorError} from './errors'
import {toModelLanguage} from './models'

/**
 * The language to translate from, which the engine has to be told. A confident
 * guess wins over the post's own tags, since those are often left on the
 * author's default. A guess that it is the target language already is no help:
 * the reader asked for a translation.
 */
export function pickSourceLanguage({
  text,
  expectedSourceLanguage,
  expectedTargetLanguage,
  possibleSourceLanguages = [],
}: TranslationFunctionParams): string | null {
  if (expectedSourceLanguage) return expectedSourceLanguage
  const target = toModelLanguage(expectedTargetLanguage)
  const isForeign = (language: string) => toModelLanguage(language) !== target
  const guess = guessLanguage(text)
  if (guess && isForeign(guess)) return guess
  return possibleSourceLanguages.find(isForeign) ?? null
}

/** Translates on the device with Mozilla's models. Errors are for display. */
export function useBergamotTranslate() {
  const {t: l, i18n} = useLingui()

  return useCallback(
    async (params: TranslationFunctionParams): Promise<TranslationResult> => {
      const source = pickSourceLanguage(params)
      if (!source) {
        throw new Error(l`Could not tell which language this is in.`)
      }
      const target = params.expectedTargetLanguage
      try {
        return {
          translatedText: await requestTranslation({
            text: params.text,
            source,
            target,
          }),
          sourceLanguage: source,
          targetLanguage: target,
        }
      } catch (e) {
        const code = e instanceof TranslatorError ? e.code : 'failed'
        if (code === 'unsupported') {
          const from = codeToLanguageName(source, i18n.locale)
          const to = codeToLanguageName(target, i18n.locale)
          throw new Error(
            l`On-device translation from ${from} to ${to} is not available.`,
          )
        }
        if (code === 'network') {
          throw new Error(
            l`Could not download the translation model. Check your connection and try again.`,
          )
        }
        logger.error('On-device translation failed', {safeMessage: e})
        throw new Error(l`Device failed to translate :(`)
      }
    },
    [i18n, l],
  )
}
