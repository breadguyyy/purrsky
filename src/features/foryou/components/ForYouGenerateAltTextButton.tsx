import {useCallback, useState} from 'react'
import {ActivityIndicator, View} from 'react-native'
import {EncodingType, readAsStringAsync} from 'expo-file-system/legacy'
import {Trans, useLingui} from '@lingui/react/macro'

import {useLanguagePrefs} from '#/state/preferences'
import {usePdsClient, useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {CircleInfo_Stroke2_Corner0_Rounded as CircleInfoIcon} from '#/components/icons/CircleInfo'
import {Sparkle_Stroke2_Corner0_Rounded as SparkleIcon} from '#/components/icons/Sparkle'
import {SimpleInlineLinkText} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {ForYouApiError, fyGenerateAltText} from '../api'
import {FORYOU_ORIGIN} from '../pure'
import {useForYouStore} from '../state/store'

export function ForYouGenerateAltTextButton({
  imagePath,
  disabled,
  onGenerated,
}: {
  imagePath: string
  disabled?: boolean
  onGenerated: (text: string) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {hasSession} = useSession()
  const pdsClient = usePdsClient()
  const langPrefs = useLanguagePrefs()
  const store = useForYouStore()

  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [subscribeUrl, setSubscribeUrl] = useState<string | null>(null)

  const handlePress = useCallback(async () => {
    if (!hasSession || isLoading) return
    setIsLoading(true)
    setError(null)
    setSubscribeUrl(null)
    try {
      let base64: string
      let mimeType: string
      if (IS_WEB) {
        const response = await fetch(imagePath)
        const blob = await response.blob()
        mimeType = blob.type || 'image/jpeg'
        const buffer = await blob.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        let binary = ''
        for (let i = 0; i < bytes.length; i++) {
          binary += String.fromCharCode(bytes[i])
        }
        base64 = btoa(binary)
      } else {
        base64 = await readAsStringAsync(imagePath, {
          encoding: EncodingType.Base64,
        })
        const ext = imagePath.split('.').pop()?.toLowerCase()
        mimeType =
          ext === 'png'
            ? 'image/png'
            : ext === 'webp'
              ? 'image/webp'
              : 'image/jpeg'
      }

      const res = await fyGenerateAltText(pdsClient, {
        image: base64,
        mimeType,
        lang: langPrefs.primaryLanguage || 'en',
      })
      if (res.altText) {
        onGenerated(res.altText)
      } else {
        setError(l`No alt text returned.`)
      }
    } catch (err) {
      if (
        err instanceof ForYouApiError &&
        err.code === 'TurboSubscriptionRequired'
      ) {
        setError(l`AI alt text generation requires For You Turbo.`)
        setSubscribeUrl(err.subscribeUrl || `${FORYOU_ORIGIN}/turbo`)
      } else {
        setError(
          err instanceof Error ? err.message : l`Could not generate alt text.`,
        )
      }
    } finally {
      setIsLoading(false)
    }
  }, [hasSession, isLoading, imagePath, pdsClient, langPrefs.primaryLanguage, onGenerated, l])

  if (!hasSession || !store.aiAltTextEnabled) return null

  return (
    <View style={[a.gap_xs]}>
      <Button
        label={l`Generate alt text with For You AI`}
        size="large"
        color="secondary"
        variant="solid"
        disabled={disabled || isLoading}
        onPress={() => void handlePress()}>
        {isLoading ? (
          <ActivityIndicator color={t.palette.primary_500} />
        ) : (
          <SparkleIcon size="sm" />
        )}
        <ButtonText>
          <Trans>Generate with For You AI</Trans>
        </ButtonText>
      </Button>
      {error && (
        <View style={[a.flex_row, a.align_center, a.gap_xs, a.flex_wrap]}>
          <CircleInfoIcon size="xs" fill={t.palette.negative_500} />
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>{error}</Text>
          {subscribeUrl && (
            <SimpleInlineLinkText
              to={subscribeUrl}
              label={l`Open For You Turbo`}>
              <Trans>Open Turbo</Trans>
            </SimpleInlineLinkText>
          )}
        </View>
      )}
    </View>
  )
}
