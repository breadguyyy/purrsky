import {type ReactNode, useState} from 'react'
import {ScrollView, StyleSheet, useWindowDimensions, View} from 'react-native'
import {Image} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'
import {spaceSkey} from '@colibri-social/lib'
import {
  type ChannelView,
  type CommunityView,
  type ThreadView,
} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useBreakpoints, useTheme, utils, web} from '#/alf'
import {Group3_Stroke2_Corner0_Rounded as GroupIcon} from '#/components/icons/Group'
import {Hashtag_Stroke2_Corner0_Rounded as HashIcon} from '#/components/icons/Hashtag'
import {Inbox_Stroke2_Corner2_Rounded as InboxIcon} from '#/components/icons/Inbox'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {SpeakerVolumeFull_Stroke2_Corner0_Rounded as VoiceIcon} from '#/components/icons/Speaker'
import {TimesLarge_Stroke2_Corner0_Rounded as CloseIcon} from '#/components/icons/Times'
import {TinyChevronBottom_Stroke2_Corner0_Rounded as ChevronIcon} from '#/components/icons/TinyChevronBottom'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {DecoratedName} from '#/features/avatarDecorations'
import {groupChannels, pickTextChannel} from '../state/channelOrder'
import {isChannelUnread} from '../state/channelUnread'
import {colibriKeys} from '../state/keys'
import {useColibriLocal} from '../state/localStore'
import {
  type ColibriSpaceLayout,
  useColibriCommunitiesQuery,
  useColibriSpaceLayoutQuery,
  useColibriThreadsQuery,
} from '../state/queries'
import {DirectMessagesItem} from './DirectMessagesItem'
import {DirectMessagesSidebar, DM_SIDEBAR_WIDTH} from './DirectMessagesSidebar'
import {HoverPressable as Pressable} from './HoverPressable'
import {SpaceMenu} from './SpaceMenu'
import {UserPanel} from './UserPanel'

type LayoutProps = {
  children: ReactNode
  route: {name: string; params?: unknown}
}

export function renderColibriLayout(props: LayoutProps) {
  return <ColibriLayout {...props} />
}

const BSKY_RAIL_WIDTH = 80
const SPACE_RAIL_WIDTH = 56
const SPACE_SIDEBAR_WIDTH = 200

function ColibriLayout({children, route}: LayoutProps) {
  const {t: l} = useLingui()
  const {gtMobile} = useBreakpoints()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const local = useColibriLocal(state => state)
  const params = route.params as
    | {
        space?: string
        channel?: string
        thread?: string
        conversation?: string
        pushToConversation?: string
      }
    | undefined
  const isDirectMessages =
    route.name === 'ColibriDirectMessages' ||
    route.name === 'Messages' ||
    route.name === 'MessagesConversation'
  const conversation =
    params?.conversation ?? params?.pushToConversation
  const hideSpaceSidebar =
    route.name === 'ColibriCreateSpace' ||
    route.name === 'ColibriInvite' ||
    route.name === 'ColibriLegacySpace' ||
    route.name === 'ColibriPack' ||
    route.name === 'ColibriInbox'
  const isFloatingWindow =
    IS_WEB &&
    gtMobile &&
    (route.name === 'ColibriAdmin' || route.name === 'ColibriSettings')
  const space = hideSpaceSidebar
    ? undefined
    : (params?.space ?? local.selectedSpace)
  const channel =
    params?.channel ?? (space ? local.lastChannelBySpace[space] : undefined)
  const activeThread =
    route.name === 'ColibriThread' ? params?.thread : undefined

  const sidebarWidth = isDirectMessages
    ? DM_SIDEBAR_WIDTH
    : hideSpaceSidebar
      ? 0
      : SPACE_SIDEBAR_WIDTH

  if (!IS_WEB || !gtMobile) {
    return (
      <View style={[a.flex_1, t.atoms.bg]}>
        {children}
      </View>
    )
  }

  return (
    <View
      style={[
        a.flex_1,
        a.flex_row,
        {marginLeft: BSKY_RAIL_WIDTH},
        t.atoms.bg,
      ]}>
      <View style={[a.h_full, {width: SPACE_RAIL_WIDTH + sidebarWidth}]}>
        <View style={[a.flex_1, a.flex_row]}>
          <SpaceRail directMessagesActive={isDirectMessages} />
          {isDirectMessages ? (
            <DirectMessagesSidebar selectedConversation={conversation} />
          ) : hideSpaceSidebar ? null : (
            <SpaceSidebar
              space={space}
              channel={channel}
              activeThread={activeThread}
            />
          )}
        </View>
        {sidebarWidth === 0 ? null : (
          <View style={[a.p_sm, a.border_r, t.atoms.border_contrast_low]}>
            <UserPanel />
          </View>
        )}
      </View>
      <View style={[a.flex_1, t.atoms.bg]}>
        {isFloatingWindow ? (
          <ColibriFloatingWindow
            title={
              route.name === 'ColibriAdmin'
                ? l`Manage Space`
                : l`Colibri settings`
            }
            onClose={() => {
              if (navigation.canGoBack()) {
                navigation.goBack()
              } else if (route.name === 'ColibriAdmin' && params?.space) {
                navigation.navigate('ColibriSpace', {space: params.space})
              } else {
                navigation.navigate('ColibriHome', undefined)
              }
            }}>
            {children}
          </ColibriFloatingWindow>
        ) : (
          children
        )}
      </View>
    </View>
  )
}

function ColibriFloatingWindow({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {width, height} = useWindowDimensions()
  const [container, setContainer] = useState({width: 0, height: 0})
  const availableWidth = container.width || width
  const availableHeight = container.height || height
  const panelWidth = Math.min(1040, Math.max(320, availableWidth - 24))
  const panelHeight = Math.min(760, Math.max(320, availableHeight - 24))

  return (
    <View
      onLayout={event => {
        const next = event.nativeEvent.layout
        setContainer(current =>
          current.width === next.width && current.height === next.height
            ? current
            : {width: next.width, height: next.height},
        )
      }}
      style={[
        a.flex_1,
        a.align_center,
        a.justify_center,
        {backgroundColor: 'rgba(0,0,0,0.45)'},
      ]}>
      <Pressable
        accessible={false}
        onPress={onClose}
        style={() => StyleSheet.absoluteFill}
      />
      <View
        style={[
          a.rounded_lg,
          a.overflow_hidden,
          {width: panelWidth, height: panelHeight, borderWidth: 1},
          t.atoms.bg,
          t.atoms.border_contrast_low,
          web({boxShadow: '0 24px 80px rgba(0,0,0,0.45)'}),
        ]}>
        <View
          style={[
            a.flex_row,
            a.align_center,
            a.justify_between,
            a.px_md,
            a.py_sm,
            {borderBottomWidth: 1},
            t.atoms.border_contrast_low,
            t.atoms.bg,
          ]}>
          <Text style={[a.font_bold, a.text_md]}>{title}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={l`Close window`}
            accessibilityHint=""
            onPress={onClose}
            style={({hovered, pressed}) => [
              a.align_center,
              a.justify_center,
              a.rounded_full,
              a.transition_all,
              {width: 30, height: 30},
              hovered || pressed
                ? t.atoms.bg_contrast_50
                : t.atoms.bg_contrast_25,
              {transform: [{scale: pressed ? 0.92 : hovered ? 1.06 : 1}]},
            ]}>
            <CloseIcon width={16} style={t.atoms.text} />
          </Pressable>
        </View>
        <View style={[a.flex_1]}>{children}</View>
      </View>
    </View>
  )
}

function SpaceRail({
  directMessagesActive = false,
}: {
  directMessagesActive?: boolean
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const communities = useColibriCommunitiesQuery()
  const local = useColibriLocal(state => state.selectedSpace)
  const lastChannels = useColibriLocal(state => state.lastChannelBySpace)
  const queryClient = useQueryClient()

  // Going by way of the Space page would show it for a moment first.
  const openSpace = (space: string) => {
    const layout = queryClient.getQueryData<ColibriSpaceLayout>(
      colibriKeys.spaceLayout(space),
    )
    const channel = layout
      ? pickTextChannel(layout, lastChannels[space])
      : undefined
    if (channel) navigation.navigate('ColibriChannel', {space, channel})
    else navigation.navigate('ColibriSpace', {space})
  }

  return (
    <ScrollView
      style={[
        a.h_full,
        {width: SPACE_RAIL_WIDTH, flexGrow: 0, flexShrink: 0, borderRightWidth: 1},
        t.atoms.border_contrast_low,
      ]}
      contentContainerStyle={[a.align_center, a.gap_sm, a.py_md]}>
      <DirectMessagesItem compact selected={directMessagesActive} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={l`Inbox`}
        accessibilityHint=""
        onPress={() => navigation.navigate('ColibriInbox', undefined)}
        style={({hovered, pressed}) => [
          a.align_center,
          a.justify_center,
          a.rounded_full,
          a.transition_all,
          {width: 40, height: 40},
          hovered || pressed ? t.atoms.bg_contrast_50 : t.atoms.bg_contrast_25,
          {transform: [{scale: pressed ? 0.94 : hovered ? 1.06 : 1}]},
        ]}>
        <InboxIcon width={20} style={t.atoms.text} />
      </Pressable>
      <View
        style={[
          a.w_full,
          {height: 1},
          t.atoms.border_contrast_low,
          a.my_xs,
        ]}
      />
      {communities.isLoading ? <Loader size="sm" /> : null}
      {communities.data?.map(community => (
        <SpaceRailIcon
          key={community.did}
          community={community}
          selected={!directMessagesActive && local === community.did}
          onPress={() => openSpace(community.did)}
        />
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={l`Create a Space`}
        accessibilityHint=""
        onPress={() => navigation.navigate('ColibriCreateSpace', undefined)}
        style={({hovered, pressed}) => [
          a.align_center,
          a.justify_center,
          a.rounded_full,
          a.transition_all,
          {width: 40, height: 40, backgroundColor: t.palette.primary_500},
          {transform: [{scale: pressed ? 0.94 : hovered ? 1.08 : 1}]},
        ]}>
        <PlusIcon width={22} style={{color: t.palette.white}} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={l`Join a Space`}
        accessibilityHint=""
        onPress={() => navigation.navigate('ColibriInvite', {code: ''})}
        style={({hovered, pressed}) => [
          a.align_center,
          a.justify_center,
          a.rounded_full,
          a.transition_all,
          {width: 40, height: 40},
          hovered || pressed ? t.atoms.bg_contrast_50 : t.atoms.bg_contrast_25,
          {transform: [{scale: pressed ? 0.94 : hovered ? 1.06 : 1}]},
        ]}>
        <HashIcon width={20} style={t.atoms.text} />
      </Pressable>
    </ScrollView>
  )
}

function SpaceRailIcon({
  community,
  selected,
  onPress,
}: {
  community: CommunityView
  selected: boolean
  onPress: () => void
}) {
  const t = useTheme()
  const layout = useColibriSpaceLayoutQuery(community.did)
  const unread = layout.data?.unread.filter(isChannelUnread) ?? []
  const mentions =
    layout.data?.unread.reduce((sum, status) => sum + status.unreadMentions, 0) ??
    0

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={community.name}
      accessibilityHint=""
      accessibilityState={{selected}}
      onPress={onPress}
      style={({hovered, pressed}) => [
        a.relative,
        a.transition_transform,
        {transform: [{scale: pressed ? 0.94 : hovered ? 1.06 : 1}]},
      ]}>
      <View
        style={[
          a.rounded_lg,
          a.align_center,
          a.justify_center,
          {
            width: 40,
            height: 40,
            overflow: 'hidden',
            borderWidth: selected ? 2 : 1,
            borderColor: selected ? t.palette.primary_500 : 'transparent',
          },
          t.atoms.bg_contrast_25,
        ]}>
        {community.picture ? (
          <Image
            source={{uri: community.picture}}
            style={{width: 40, height: 40}}
            contentFit="cover"
          />
        ) : (
          <Text style={[a.font_bold]}>
            {community.name.slice(0, 1).toUpperCase()}
          </Text>
        )}
      </View>
      {mentions > 0 ? (
        <View
          style={[
            a.absolute,
            a.rounded_full,
            {top: -4, right: -4, paddingHorizontal: 4, backgroundColor: 'red'},
          ]}>
          <Text style={[a.text_xs, a.font_bold, {color: t.palette.white}]}>
            {mentions}
          </Text>
        </View>
      ) : unread.length > 0 ? (
        <View
          style={[
            a.absolute,
            a.rounded_full,
            {bottom: -2, right: -2, width: 12, height: 12, backgroundColor: t.palette.primary_500},
          ]}
        />
      ) : null}
    </Pressable>
  )
}

function SpaceSidebar({
  space,
  channel,
  activeThread,
}: {
  space: string | undefined
  channel: string | undefined
  activeThread?: string
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const layout = useColibriSpaceLayoutQuery(space)
  const selectedChannel = layout.data?.channels.find(
    entry => spaceSkey(entry.space) === channel,
  )
  const threads = useColibriThreadsQuery(selectedChannel?.space)
  const voiceStates = useColibriLocal(state => state.voiceStates)

  if (!space) {
    return (
      <View
        style={[
          a.h_full,
          a.p_lg,
          a.gap_md,
          {width: SPACE_SIDEBAR_WIDTH, borderRightWidth: 1},
          t.atoms.border_contrast_low,
        ]}>
        <Text style={[a.font_bold, a.text_lg]}>
          <Trans>Spaces</Trans>
        </Text>
        <Text>
          <Trans>Pick a Space or create one to get started.</Trans>
        </Text>
        <Pressable accessibilityRole="button"
          onPress={() => navigation.navigate('ColibriCreateSpace', undefined)}
          style={[a.p_md, a.rounded_md, {backgroundColor: t.palette.primary_500}]}>
          <Text style={[a.font_semi_bold, {color: t.palette.white}]}>
            <Trans>Create a Space</Trans>
          </Text>
        </Pressable>
      </View>
    )
  }

  if (layout.isLoading && !layout.data) {
    return (
      <View
        style={[
          a.h_full,
          a.align_center,
          a.justify_center,
          {width: SPACE_SIDEBAR_WIDTH, borderRightWidth: 1},
          t.atoms.border_contrast_low,
        ]}>
        <Loader size="lg" />
      </View>
    )
  }

  if (layout.isError || !layout.data) {
    return (
      <View
        style={[
          a.h_full,
          a.p_lg,
          {width: SPACE_SIDEBAR_WIDTH, borderRightWidth: 1},
          t.atoms.border_contrast_low,
        ]}>
        <Text style={[a.font_bold]}>
          <Trans>Space unavailable</Trans>
        </Text>
        <Text style={[a.mt_sm]}>
          {layout.error instanceof Error
            ? layout.error.message
            : l`Could not load this Space.`}
        </Text>
      </View>
    )
  }

  const {community, members} = layout.data
  const {uncategorized, groups} = groupChannels(layout.data)
  const memberNames = new Map<string, string>(
    members.map(member => [
      member.actor.did,
      member.nickname || member.actor.displayName || member.actor.handle,
    ]),
  )

  const renderChannel = (entry: ChannelView) => {
    const key = spaceSkey(entry.space)
    if (!key) return null
    const status = layout.data?.unread.find(s => s.channel === entry.space)
    const voice = Object.entries(voiceStates)
      .filter(([, state]) => state?.channel === entry.space)
      .map(([did, state]) => ({did, state}))
    const active = channel === key
    return (
      <View key={entry.space} style={[a.mb_2xs]}>
        <Pressable accessibilityRole="button"
          onPress={() =>
            navigation.navigate('ColibriChannel', {space, channel: key})
          }
          style={({hovered, pressed}) => [
            a.flex_row,
            a.align_center,
            a.gap_xs,
            a.px_sm,
            a.py_xs,
            a.rounded_sm,
            a.transition_color,
            active
              ? t.atoms.bg_contrast_25
              : hovered || pressed
                ? t.atoms.bg_contrast_25
                : null,
          ]}>
          <View style={[{width: 16, alignItems: 'center'}]}>
            {entry.type === 'social.colibri.beta.channel.voice' ? (
              <VoiceIcon width={16} style={t.atoms.text_contrast_medium} />
            ) : (
              <HashIcon width={16} style={t.atoms.text_contrast_medium} />
            )}
          </View>
          <Text
            numberOfLines={1}
            title={entry.name}
            style={[a.flex_1, active && a.font_semi_bold]}>
            {entry.name}
          </Text>
          {status?.unreadMentions ? (
            <Text style={[a.text_xs, a.font_bold, {color: t.palette.primary_500}]}>
              {status.unreadMentions}
            </Text>
          ) : status && isChannelUnread(status) ? (
            <View
              style={[
                a.rounded_full,
                {width: 8, height: 8, backgroundColor: t.palette.primary_500},
              ]}
            />
          ) : null}
        </Pressable>
        {voice.map(({did, state}) => (
          <DecoratedName
            key={did}
            did={did}
            numberOfLines={1}
            title={`${memberNames.get(did) ?? did}${state?.muted ? ' (muted)' : ''}`}
            style={[a.pl_xl, a.text_xs, t.atoms.text_contrast_medium]}>
            {`${memberNames.get(did) ?? did}${state?.muted ? ' (muted)' : ''}`}
          </DecoratedName>
        ))}
      </View>
    )
  }

  return (
    <ScrollView
      style={[
        a.h_full,
        {
          width: SPACE_SIDEBAR_WIDTH,
          flexGrow: 0,
          flexShrink: 0,
          borderRightWidth: 1,
        },
        t.atoms.border_contrast_low,
      ]}
      contentContainerStyle={[a.pb_xl]}>
      <View style={{height: 124, overflow: 'hidden'}}>
        {community.banner ? (
          <Image
            source={{uri: community.banner}}
            style={[StyleSheet.absoluteFill, {width: '100%', height: '100%'}]}
            contentFit="cover"
          />
        ) : (
          <View
            style={[
              StyleSheet.absoluteFill,
              {backgroundColor: t.palette.primary_500},
            ]}
          />
        )}
        <LinearGradient
          colors={[
            utils.alpha(String(t.atoms.bg.backgroundColor), 0),
            utils.alpha(String(t.atoms.bg.backgroundColor), 0.25),
            String(t.atoms.bg.backgroundColor),
          ]}
          start={[0, 0.35]}
          end={[0, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            a.absolute,
            a.top_0,
            a.left_0,
            a.right_0,
            a.flex_row,
            a.align_center,
            a.px_md,
            a.py_sm,
          ]}>
          <SpaceMenu community={community}>
            {({props}) => (
              <Pressable
                {...props}
                accessibilityHint=""
                style={({hovered, pressed}) => [
                  a.flex_1,
                  a.flex_row,
                  a.align_center,
                  a.gap_xs,
                  a.transition_transform,
                  {transform: [{scale: pressed ? 0.98 : hovered ? 1.01 : 1}]},
                ]}>
                <Text
                  numberOfLines={1}
                  title={community.name}
                  style={[
                    a.flex_1,
                    a.font_bold,
                    a.text_md,
                    {
                      color: '#fff',
                      textShadowColor: 'rgba(0,0,0,0.45)',
                      textShadowRadius: 4,
                    },
                  ]}>
                  {community.name}
                </Text>
                <ChevronIcon width={16} style={{color: '#fff'}} />
              </Pressable>
            )}
          </SpaceMenu>
        </View>
      </View>

      <View style={[a.px_md, a.pb_sm, a.gap_xs]}>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.gap_xs,
              a.px_sm,
              a.py_xs,
              a.rounded_full,
              t.atoms.bg_contrast_25,
            ]}>
            <GroupIcon width={13} style={t.atoms.text_contrast_medium} />
            <Text style={[a.text_xs, a.font_semi_bold]}>
              {l`${members.length} members`}
            </Text>
          </View>
          <View
            style={[
              a.flex_1,
              a.px_sm,
              a.py_xs,
              a.rounded_full,
              t.atoms.bg_contrast_25,
            ]}>
            <Text
              numberOfLines={1}
              title={`@${community.handle}`}
              style={[a.text_xs, t.atoms.text_contrast_medium]}>
              @{community.handle}
            </Text>
          </View>
        </View>
      </View>

      <View style={[a.px_sm, a.gap_xs]}>
        {uncategorized.length ? (
          <View style={[a.mb_sm]}>{uncategorized.map(renderChannel)}</View>
        ) : null}
        {groups.map(({category, channels}) => (
          <View key={category.rkey} style={[a.mb_sm]}>
            <Text
              style={[
                a.px_sm,
                a.py_xs,
                a.text_xs,
                a.font_semi_bold,
                t.atoms.text_contrast_medium,
              ]}>
              {category.name}
            </Text>
            {channels.map(renderChannel)}
          </View>
        ))}
      </View>

      {selectedChannel && threads.data?.length ? (
        <View style={[a.mt_md, a.px_sm, a.gap_xs]}>
          <Text
            style={[
              a.px_sm,
              a.py_xs,
              a.text_xs,
              a.font_semi_bold,
              t.atoms.text_contrast_medium,
            ]}>
            <Trans>Threads</Trans>
          </Text>
          {threads.data.map(thread => (
            <ThreadRow
              key={thread.space}
              thread={thread}
              space={space}
              channel={channel!}
              active={activeThread === spaceSkey(thread.space)}
            />
          ))}
        </View>
      ) : null}

    </ScrollView>
  )
}

function ThreadRow({
  thread,
  space,
  channel,
  active = false,
}: {
  thread: ThreadView
  space: string
  channel: string
  active?: boolean
}) {
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const threadKey = spaceSkey(thread.space)
  if (!threadKey) return null
  return (
    <Pressable accessibilityRole="button"
      onPress={() =>
        navigation.navigate('ColibriThread', {
          space,
          channel,
          thread: threadKey,
        })
      }
      style={({hovered, pressed}) => [
        a.px_sm,
        a.py_xs,
        a.rounded_sm,
        a.transition_color,
        active
          ? t.atoms.bg_contrast_50
          : hovered || pressed
            ? t.atoms.bg_contrast_25
            : null,
      ]}>
      <Text
        numberOfLines={1}
        title={thread.name || 'Thread'}
        style={[a.text_sm, active && a.font_semi_bold]}>
        {thread.name || 'Thread'}
      </Text>
    </Pressable>
  )
}
