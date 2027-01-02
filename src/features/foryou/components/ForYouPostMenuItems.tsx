import {useCallback, useMemo, useState} from 'react'
import {View} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import {AtUri} from '@atproto/syntax'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {type NavigationProp} from '#/lib/routes/types'
import {useLanguagePrefs} from '#/state/preferences'
import {usePdsClient, useSession} from '#/state/session'
import * as Toast from '#/view/com/util/Toast'
import {atoms as a, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {CircleQuestion_Stroke2_Corner2_Rounded as QuestionIcon} from '#/components/icons/CircleQuestion'
import {Clock_Stroke2_Corner0_Rounded as ClockIcon} from '#/components/icons/Clock'
import {EmojiSad_Stroke2_Corner0_Rounded as DislikeIcon} from '#/components/icons/Emoji'
import {Heart2_Stroke2_Corner0_Rounded as HeartIcon} from '#/components/icons/Heart2'
import {Mute_Stroke2_Corner0_Rounded as MuteIcon} from '#/components/icons/Mute'
import {Sparkle_Stroke2_Corner0_Rounded as SparkleIcon} from '#/components/icons/Sparkle'
import * as Menu from '#/components/Menu'
import * as Prompt from '#/components/Prompt'
import {Text} from '#/components/Typography'
import {
  ForYouApiError,
  fyDislikeReply,
  fyIgnoreLike,
  fyMuteAuthor,
  fyTranslatePost,
} from '../api'
import {FORYOU_ORIGIN} from '../pure'
import {useForYouReplySortContext} from '../state/queries'
import {recordMutedForYouAuthor, useForYouStore} from '../state/store'

export type ForYouPostMenuDialogsHandle = {
  translationControl: Dialog.DialogControlProps
  turboControl: Dialog.DialogControlProps
  translation: string
  turbo: {message: string; url: string} | null
  showTranslation: (text: string) => void
  showTurboRequired: (message: string, url: string) => void
}

export function useForYouPostMenuDialogs(): ForYouPostMenuDialogsHandle {
  const translationControl = Dialog.useDialogControl()
  const turboControl = Dialog.useDialogControl()
  const [translation, setTranslation] = useState('')
  const [turbo, setTurbo] = useState<{message: string; url: string} | null>(null)

  const showTranslation = useCallback(
    (text: string) => {
      setTranslation(text)
      translationControl.open()
    },
    [translationControl],
  )

  const showTurboRequired = useCallback(
    (message: string, url: string) => {
      setTurbo({message, url})
      turboControl.open()
    },
    [turboControl],
  )

  return useMemo(
    () => ({
      translationControl,
      turboControl,
      translation,
      turbo,
      showTranslation,
      showTurboRequired,
    }),
    [
      translationControl,
      turboControl,
      translation,
      turbo,
      showTranslation,
      showTurboRequired,
    ],
  )
}

export function ForYouPostMenuDialogs({
  dialogs,
}: {
  dialogs: ForYouPostMenuDialogsHandle
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const openLink = useOpenLink()
  const store = useForYouStore()

  const onCopyTranslation = useCallback(() => {
    void Clipboard.setStringAsync(dialogs.translation)
    Toast.show(l`Copied translation`)
  }, [dialogs.translation, l])

  if (!store.enabled) return null

  return (
    <>
      <Dialog.Outer
        control={dialogs.translationControl}
        nativeOptions={{preventExpansion: true}}
        webOptions={{alignCenter: true}}>
        <Dialog.Handle />
        <Dialog.ScrollableInner
          label={l`For You AI translation`}
          style={web({maxWidth: 460})}>
          <View style={[a.gap_md]}>
            <Text style={[a.text_xl, a.font_semi_bold, t.atoms.text]}>
              <Trans>For You AI translation</Trans>
            </Text>
            <Text selectable style={[a.text_md, a.leading_snug, t.atoms.text]}>
              {dialogs.translation}
            </Text>
            <View style={[a.flex_row, a.justify_end, a.gap_sm, a.pt_sm]}>
              <Button
                label={l`Copy translation`}
                size="small"
                color="secondary"
                variant="solid"
                onPress={onCopyTranslation}>
                <ButtonText>
                  <Trans>Copy</Trans>
                </ButtonText>
              </Button>
              <Button
                label={l`Close`}
                size="small"
                color="primary"
                variant="solid"
                onPress={() => dialogs.translationControl.close()}>
                <ButtonText>
                  <Trans>Close</Trans>
                </ButtonText>
              </Button>
            </View>
          </View>
          <Dialog.Close />
        </Dialog.ScrollableInner>
      </Dialog.Outer>

      <Prompt.Basic
        control={dialogs.turboControl}
        title={l`For You Turbo required`}
        description={
          dialogs.turbo?.message ||
          l`For You Turbo is required to use AI translation.`
        }
        confirmButtonCta={l`Open Turbo`}
        onConfirm={() => {
          const url = dialogs.turbo?.url || `${FORYOU_ORIGIN}/turbo`
          void openLink(url)
        }}
      />
    </>
  )
}

export function ForYouPostMenuItems({
  postUri,
  authorDid,
  authorHandle,
  postText,
  isAuthor,
  isLiked,
  isReply,
  dialogs,
}: {
  postUri: string
  authorDid: string
  authorHandle: string
  postText: string
  isAuthor: boolean
  isLiked: boolean
  isReply: boolean
  dialogs?: ForYouPostMenuDialogsHandle
}) {
  const {t: l} = useLingui()
  const {hasSession} = useSession()
  const pdsClient = usePdsClient()
  const navigation = useNavigation<NavigationProp>()
  const langPrefs = useLanguagePrefs()
  const store = useForYouStore()
  const replySortCtx = useForYouReplySortContext()
  const isDisliked = replySortCtx.dislikedUris.has(postUri)

  const getRouteParams = useCallback(() => {
    const rkey = new AtUri(postUri).rkey
    const name =
      authorHandle && authorHandle !== 'handle.invalid'
        ? authorHandle
        : authorDid
    return {name, rkey}
  }, [postUri, authorHandle, authorDid])

  const onPressExplain = useCallback(() => {
    navigation.navigate('ForYouPostExplain', getRouteParams())
  }, [navigation, getRouteParams])

  const onPressContext = useCallback(() => {
    navigation.navigate('ForYouPostContext', getRouteParams())
  }, [navigation, getRouteParams])

  const onPressTranslate = useCallback(async () => {
    const targetLang = langPrefs.primaryLanguage || 'en'
    try {
      const res = await fyTranslatePost(pdsClient, {
        uri: postUri,
        text: postText,
        targetLang,
      })
      if (dialogs) {
        dialogs.showTranslation(res.translatedText)
      } else {
        Toast.show(res.translatedText)
      }
    } catch (err) {
      if (
        err instanceof ForYouApiError &&
        err.code === 'TurboSubscriptionRequired'
      ) {
        const url = err.subscribeUrl || `${FORYOU_ORIGIN}/turbo`
        if (dialogs) {
          dialogs.showTurboRequired(err.message, url)
        } else {
          Toast.show(err.message, 'exclamation-circle')
        }
        return
      }
      Toast.show(
        err instanceof Error ? err.message : l`Could not translate post`,
        'exclamation-circle',
      )
    }
  }, [pdsClient, postUri, postText, langPrefs.primaryLanguage, dialogs, l])

  const onPressDislikeReply = useCallback(async () => {
    const nextDisliked = !isDisliked
    if (replySortCtx.onToggleDislike) {
      replySortCtx.onToggleDislike(postUri, authorDid)
      Toast.show(
        nextDisliked
          ? l`Disliked reply · will demote similar replies`
          : l`Removed dislike from reply`,
      )
      return
    }
    try {
      await fyDislikeReply(pdsClient, {
        uri: postUri,
        author_did: authorDid,
        action: nextDisliked ? 'dislike' : 'undislike',
      })
      Toast.show(
        nextDisliked
          ? l`Disliked reply · will demote similar replies`
          : l`Removed dislike from reply`,
      )
    } catch (err) {
      Toast.show(
        err instanceof Error ? err.message : l`Could not update reply dislike`,
        'exclamation-circle',
      )
    }
  }, [isDisliked, replySortCtx, pdsClient, postUri, authorDid, l])

  const onPressMuteAuthor = useCallback(async () => {
    try {
      await fyMuteAuthor(pdsClient, authorDid, true)
      recordMutedForYouAuthor(authorDid, authorHandle)
      const who =
        authorHandle && authorHandle !== 'handle.invalid'
          ? `@${authorHandle}`
          : l`this author`
      Toast.show(l`Muted ${who} in For You`)
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : l`Could not mute author in For You`,
        'exclamation-circle',
      )
    }
  }, [pdsClient, authorDid, authorHandle, l])

  const onPressIgnoreLike = useCallback(async () => {
    try {
      const res = await fyIgnoreLike(pdsClient, postUri)
      Toast.show(
        res.status === 'pending'
          ? l`Will ignore this like in For You once indexed`
          : l`Ignored this like in For You`,
      )
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : l`Could not ignore like in For You`,
        'exclamation-circle',
      )
    }
  }, [pdsClient, postUri, l])

  if (!hasSession) return null

  const showExplain = !isReply
  const showContext = !isReply
  const showTranslate = store.aiTranslateEnabled && postText.trim().length > 0
  const showDislike = isReply && !isAuthor
  const showMute = !isAuthor
  const showIgnoreLike = isLiked

  if (
    !store.enabled ||
    (!showExplain &&
      !showContext &&
      !showTranslate &&
      !showDislike &&
      !showMute &&
      !showIgnoreLike)
  ) {
    return null
  }

  return (
    <>
      <Menu.Divider />
      <Menu.Group>
        {showExplain && (
          <Menu.Item
            testID="postDropdownForYouExplainBtn"
            label={l`Why recommended`}
            onPress={onPressExplain}>
            <Menu.ItemText>{l`Why recommended`}</Menu.ItemText>
            <Menu.ItemIcon icon={QuestionIcon} position="right" />
          </Menu.Item>
        )}
        {showContext && (
          <Menu.Item
            testID="postDropdownForYouContextBtn"
            label={l`Find context`}
            onPress={onPressContext}>
            <Menu.ItemText>{l`Find context`}</Menu.ItemText>
            <Menu.ItemIcon icon={ClockIcon} position="right" />
          </Menu.Item>
        )}
        {showTranslate && (
          <Menu.Item
            testID="postDropdownForYouTranslateBtn"
            label={l`Translate with For You AI`}
            onPress={() => void onPressTranslate()}>
            <Menu.ItemText>{l`Translate with For You AI`}</Menu.ItemText>
            <Menu.ItemIcon icon={SparkleIcon} position="right" />
          </Menu.Item>
        )}
        {showDislike && (
          <Menu.Item
            testID="postDropdownForYouDislikeReplyBtn"
            label={isDisliked ? l`Remove dislike` : l`Dislike reply`}
            onPress={() => void onPressDislikeReply()}>
            <Menu.ItemText>
              {isDisliked ? l`Remove dislike` : l`Dislike reply`}
            </Menu.ItemText>
            <Menu.ItemIcon icon={DislikeIcon} position="right" />
          </Menu.Item>
        )}
        {showMute && (
          <Menu.Item
            testID="postDropdownForYouMuteAuthorBtn"
            label={l`Mute author in For You`}
            onPress={() => void onPressMuteAuthor()}>
            <Menu.ItemText>{l`Mute author in For You`}</Menu.ItemText>
            <Menu.ItemIcon icon={MuteIcon} position="right" />
          </Menu.Item>
        )}
        {showIgnoreLike && (
          <Menu.Item
            testID="postDropdownForYouIgnoreLikeBtn"
            label={l`Don't use this like in For You`}
            onPress={() => void onPressIgnoreLike()}>
            <Menu.ItemText>{l`Don't use this like in For You`}</Menu.ItemText>
            <Menu.ItemIcon icon={HeartIcon} position="right" />
          </Menu.Item>
        )}
      </Menu.Group>
    </>
  )
}
