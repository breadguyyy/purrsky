import {useCallback} from 'react'
import {Alert} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {type NavigationProp} from '#/lib/routes/types'
import {useLanguagePrefs} from '#/state/preferences'
import {usePdsClient, useSession} from '#/state/session'
import * as Toast from '#/view/com/util/Toast'
import {CircleQuestion_Stroke2_Corner2_Rounded as QuestionIcon} from '#/components/icons/CircleQuestion'
import {Clock_Stroke2_Corner0_Rounded as ClockIcon} from '#/components/icons/Clock'
import {EmojiSad_Stroke2_Corner0_Rounded as DislikeIcon} from '#/components/icons/Emoji'
import {Heart2_Stroke2_Corner0_Rounded as HeartIcon} from '#/components/icons/Heart2'
import {Mute_Stroke2_Corner0_Rounded as MuteIcon} from '#/components/icons/Mute'
import {Sparkle_Stroke2_Corner0_Rounded as SparkleIcon} from '#/components/icons/Sparkle'
import * as Menu from '#/components/Menu'
import {IS_NATIVE} from '#/env'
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

export function ForYouPostMenuItems({
  postUri,
  authorDid,
  authorHandle,
  postText,
  isAuthor,
  isLiked,
  isReply,
}: {
  postUri: string
  authorDid: string
  authorHandle: string
  postText: string
  isAuthor: boolean
  isLiked: boolean
  isReply: boolean
}) {
  const {t: l} = useLingui()
  const {hasSession} = useSession()
  const pdsClient = usePdsClient()
  const navigation = useNavigation<NavigationProp>()
  const openLink = useOpenLink()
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
      if (IS_NATIVE) {
        Alert.alert(l`For You AI translation`, res.translatedText)
      } else {
        Toast.show(res.translatedText)
      }
    } catch (err) {
      if (
        err instanceof ForYouApiError &&
        err.code === 'TurboSubscriptionRequired'
      ) {
        const url = err.subscribeUrl || `${FORYOU_ORIGIN}/turbo`
        if (IS_NATIVE) {
          Alert.alert(l`For You Turbo required`, err.message, [
            {text: l`Close`, style: 'cancel'},
            {text: l`Open Turbo`, onPress: () => void openLink(url)},
          ])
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
  }, [pdsClient, postUri, postText, langPrefs.primaryLanguage, openLink, l])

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
    !showExplain &&
    !showContext &&
    !showTranslate &&
    !showDislike &&
    !showMute &&
    !showIgnoreLike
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
