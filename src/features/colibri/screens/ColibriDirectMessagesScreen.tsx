import {useCallback, useState} from 'react'
import {View} from 'react-native'
import {Image} from 'expo-image'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'
import {useFocusEffect} from '@react-navigation/native'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {type CommonNavigatorParams} from '#/lib/routes/types'
import {useMaybeProfileShadow} from '#/state/cache/profile-shadow'
import {
  ConvoProvider,
  isConvoActive,
  useConvo,
} from '#/state/messages/convo'
import {ConvoStatus} from '#/state/messages/convo/types'
import {useCurrentConvoId} from '#/state/messages/current-convo-id'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useConvoQuery} from '#/state/queries/messages/conversation'
import {useSession} from '#/state/session'
import {ChatDisabled} from '#/screens/Messages/components/ChatDisabled'
import {ChatEnded} from '#/screens/Messages/components/ChatEnded'
import {ChatLocked} from '#/screens/Messages/components/ChatLocked'
import {MessagesList} from '#/screens/Messages/components/MessagesList'
import {SplitViewProvider} from '#/screens/Messages/components/splitView/context'
import {atoms as a, useBreakpoints, useTheme} from '#/alf'
import {AvatarBubbles} from '#/components/AvatarBubbles'
import {MessagesListBlockedFooter} from '#/components/dms/MessagesListBlockedFooter'
import {MessagesListDeletedAccountFooter} from '#/components/dms/MessagesListDeletedAccountFooter'
import {type ConvoWithDetails, parseConvoView} from '#/components/dms/util'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {DecoratedName} from '#/features/avatarDecorations'
import {DirectMessagesSidebar} from '../components/DirectMessagesSidebar'
import {HoverPressable as Pressable} from '../components/HoverPressable'

type Props = NativeStackScreenProps<
  CommonNavigatorParams,
  'ColibriDirectMessages'
>

export function ColibriDirectMessagesScreen({route}: Props) {
  return <ColibriDirectMessagesView conversation={route.params?.conversation} />
}

export function ColibriDirectMessagesView({
  conversation,
}: {
  conversation?: string
}) {
  const t = useTheme()
  const {gtMobile} = useBreakpoints()
  const desktop = IS_WEB && gtMobile

  if (!desktop) {
    if (!conversation) {
      return <DirectMessagesSidebar standalone />
    }
    return (
      <View style={[a.flex_1, t.atoms.bg]}>
        <ColibriDmConversationPane
          conversationId={conversation}
          showBack
        />
      </View>
    )
  }

  if (!conversation) {
    return <DmEmptyState />
  }

  return (
    <SplitViewProvider side="right">
      <ColibriDmConversationPane conversationId={conversation} />
    </SplitViewProvider>
  )
}

function DmEmptyState() {
  const t = useTheme()
  return (
    <View
      style={[
        a.flex_1,
        a.align_center,
        a.justify_center,
        a.p_2xl,
        t.atoms.bg,
      ]}>
      <Text style={[a.text_lg, a.font_semi_bold]}>
        <Trans>Your messages</Trans>
      </Text>
      <Text
        style={[
          a.mt_sm,
          a.text_center,
          t.atoms.text_contrast_medium,
        ]}>
        <Trans>Pick a conversation from the sidebar or start a new one.</Trans>
      </Text>
    </View>
  )
}

function ColibriDmConversationPane({
  conversationId,
  showBack = false,
}: {
  conversationId: string
  showBack?: boolean
}) {
  const {setCurrentConvoId} = useCurrentConvoId()
  useFocusEffect(
    useCallback(() => {
      setCurrentConvoId(conversationId)
      return () => setCurrentConvoId(undefined)
    }, [conversationId, setCurrentConvoId]),
  )

  return (
    <ConvoProvider key={conversationId} convoId={conversationId}>
      <ColibriDmConversationInner
        convoId={conversationId}
        showBack={showBack}
      />
    </ConvoProvider>
  )
}

function ColibriDmConversationInner({
  convoId,
  showBack = false,
}: {
  convoId: string
  showBack?: boolean
}) {
  const t = useTheme()
  const convoState = useConvo()
  const {currentAccount} = useSession()
  const {data: convoData} = useConvoQuery({convoId})
  const convo = convoData
    ? parseConvoView(convoData, currentAccount?.did)
    : null
  const primaryMember = useMaybeProfileShadow(convo?.primaryMember)
  const moderationOpts = useModerationOpts()
  const primaryMemberModeration =
    primaryMember && moderationOpts
      ? moderateProfile(primaryMember, moderationOpts)
      : null
  const [hasScrolled, setHasScrolled] = useState(false)
  const [prevStatus, setPrevStatus] = useState(convoState.status)

  if (prevStatus !== convoState.status) {
    setPrevStatus(convoState.status)
    if (convoState.status === ConvoStatus.Initializing) {
      setHasScrolled(false)
    }
  }

  if (convoState.status === ConvoStatus.Error) {
    return (
      <View
        style={[
          a.flex_1,
          a.align_center,
          a.justify_center,
          a.p_2xl,
          a.gap_md,
        ]}>
        <Text style={[a.font_semi_bold]}>
          <Trans>Something went wrong</Trans>
        </Text>
        <Text style={[a.text_center]}>
          <Trans>We couldn't load this conversation</Trans>
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => convoState.error.retry()}
          style={[
            a.px_md,
            a.py_sm,
            a.rounded_md,
            {backgroundColor: t.palette.primary_500},
          ]}>
          <Text style={[a.font_semi_bold, {color: t.palette.white}]}>
            <Trans>Try again</Trans>
          </Text>
        </Pressable>
      </View>
    )
  }

  if (!isConvoActive(convoState)) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }

  const isDeletedAccount = primaryMember?.handle === 'missing.invalid'

  let footer: React.ReactNode = null
  if (convoState.status === ConvoStatus.Disabled) {
    footer = <ChatDisabled />
  } else if (convo && isDeletedAccount && convo.kind === 'direct') {
    footer = <MessagesListDeletedAccountFooter convoId={convo.view.id} />
  } else if (
    convo &&
    primaryMember &&
    primaryMemberModeration &&
    (convo.kind === 'group'
      ? primaryMemberModeration.blockCause?.type === 'blocking'
      : primaryMemberModeration.blocked)
  ) {
    footer = (
      <MessagesListBlockedFooter
        recipient={primaryMember}
        convoId={convo.view.id}
        isGroup={convo.kind === 'group'}
        moderation={primaryMemberModeration}
      />
    )
  } else if (convo?.kind === 'group') {
    if (convo.details.lockStatus === 'locked') {
      footer = <ChatLocked convo={convo} />
    } else if (convo.details.lockStatus === 'locked-permanently') {
      footer = <ChatEnded convo={convo} />
    }
  }

  return (
    <View style={[a.flex_1, t.atoms.bg]}>
      <ColibriDmHeader convo={convo} showBack={showBack} />
      <MessagesList
        hasScrolled={hasScrolled}
        setHasScrolled={setHasScrolled}
        footer={footer}
        colibri
      />
    </View>
  )
}

function ColibriDmHeader({
  convo,
  showBack,
}: {
  convo: ConvoWithDetails | null
  showBack: boolean
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const title = convo
    ? convo.kind === 'group'
      ? convo.details.name
      : convo.primaryMember.displayName || convo.primaryMember.handle
    : ''
  const subtitle = convo
    ? convo.kind === 'group'
      ? l`${convo.members.length} members`
      : `@${convo.primaryMember.handle.replace(/^@/, '')}`
    : ''

  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.gap_sm,
        a.px_md,
        a.py_sm,
        {borderBottomWidth: 1},
        t.atoms.border_contrast_low,
        t.atoms.bg,
      ]}>
      {showBack ? <Layout.Header.BackButton /> : null}
      {convo ? (
        <>
          <View
            style={[
              a.align_center,
              a.justify_center,
              a.rounded_full,
              {width: 32, height: 32, overflow: 'hidden'},
              t.atoms.bg_contrast_25,
            ]}>
            {convo.kind === 'group' ? (
              <AvatarBubbles profiles={convo.members} size={32} />
            ) : convo.primaryMember.avatar ? (
              <Image
                source={{uri: convo.primaryMember.avatar}}
                style={{width: 32, height: 32}}
                contentFit="cover"
              />
            ) : (
              <Text style={[a.font_bold]}>
                {title.slice(0, 1).toUpperCase()}
              </Text>
            )}
          </View>
          <View style={[a.flex_1]}>
            {convo.kind === 'group' ? (
              <Text
                numberOfLines={1}
                title={title}
                style={[a.font_bold, a.text_lg]}>
                {title}
              </Text>
            ) : (
              <DecoratedName
                did={convo.primaryMember.did}
                numberOfLines={1}
                title={title}
                style={[a.font_bold, a.text_lg]}>
                {title}
              </DecoratedName>
            )}
            {subtitle ? (
              <Text
                numberOfLines={1}
                title={subtitle}
                style={[a.text_xs, t.atoms.text_contrast_medium]}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </>
      ) : (
        <View style={[a.flex_1]} />
      )}
    </View>
  )
}
