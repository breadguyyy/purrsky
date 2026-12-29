import {useState} from 'react'
import {ScrollView, View} from 'react-native'
import {Image} from 'expo-image'
import {spaceAuthority, spaceSkey} from '@colibri-social/lib'
import {type NotificationView} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useTheme} from '#/alf'
import * as SegmentedControl from '#/components/forms/SegmentedControl'
import {Inbox_Stroke2_Corner2_Rounded as InboxIcon} from '#/components/icons/Inbox'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {DecoratedName} from '#/features/avatarDecorations'
import {HoverPressable as Pressable} from '../components/HoverPressable'
import {ColibriAuthGate, useColibriRuntime} from '../runtime/provider'
import {colibriKeys} from '../state/keys'
import {
  useColibriCommunitiesQuery,
  useColibriNotificationsQuery,
  useColibriUnreadCountQuery,
} from '../state/queries'

type Filter = 'all' | 'mentions' | 'replies'

export function ColibriInboxScreen() {
  return (
    <ColibriAuthGate>
      <InboxView />
    </ColibriAuthGate>
  )
}

function InboxView() {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const notifications = useColibriNotificationsQuery()
  const communities = useColibriCommunitiesQuery()
  const unread = useColibriUnreadCountQuery()
  const [filter, setFilter] = useState<Filter>('all')
  const [error, setError] = useState('')

  const all = notifications.data?.pages.flatMap(page => page.notifications) ?? []
  const visible = all.filter(notification => {
    if (filter === 'mentions') {
      return notification.kind === 'mention' || !!notification.mentionRole
    }
    if (filter === 'replies') return notification.kind === 'reply'
    return true
  })
  const communityNames = new Map<string, string>(
    (communities.data ?? []).map(community => [community.did, community.name]),
  )
  const groups = new Map<string, NotificationView[]>()
  for (const notification of visible) {
    const list = groups.get(notification.community) ?? []
    list.push(notification)
    groups.set(notification.community, list)
  }

  const invalidate = async () => {
    await queryClient.invalidateQueries({queryKey: colibriKeys.notifications()})
    await queryClient.invalidateQueries({queryKey: colibriKeys.unreadCount()})
  }

  const markSeen = async (seenAt: string) => {
    if (!runtime) return
    try {
      await runtime.notifications.updateSeen(seenAt)
      await invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const clear = async () => {
    if (!runtime) return
    try {
      await runtime.notifications.clear(new Date().toISOString())
      await invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const open = async (notification: NotificationView) => {
    if (!runtime) return
    try {
      if (!notification.seenAt) {
        await runtime.notifications.updateSeen(notification.indexedAt)
        void invalidate()
      }
    } catch {
      // Navigation should still work if marking seen fails.
    }
    const space =
      spaceAuthority(notification.channel) ?? notification.community
    const channel = spaceSkey(notification.channel)
    if (!channel) return
    const message = notification.message?.rkey
    const thread = notification.thread
      ? spaceSkey(notification.thread)
      : undefined
    if (thread) {
      navigation.navigate('ColibriThread', {
        space,
        channel,
        thread,
        message,
      })
    } else {
      navigation.navigate('ColibriChannel', {space, channel, message})
    }
  }

  const latest =
    all.reduce<string | undefined>(
      (max, notification) =>
        !max || notification.indexedAt > max ? notification.indexedAt : max,
      undefined,
    ) ?? new Date().toISOString()

  return (
    <ScrollView
      style={[a.flex_1, t.atoms.bg]}
      contentContainerStyle={[a.p_lg, a.gap_md, {maxWidth: 720, width: '100%', alignSelf: 'center'}]}>
      <View style={[a.flex_row, a.align_center, a.justify_between]}>
        <View style={[a.flex_row, a.align_center, a.gap_sm]}>
          <InboxIcon width={24} style={t.atoms.text} />
          <Text style={[a.text_2xl, a.font_bold]}>
            <Trans>Inbox</Trans>
          </Text>
        </View>
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          {l`${unread.data ?? 0} unread`}
        </Text>
      </View>
      <View style={[a.flex_row, a.align_center, a.gap_sm, a.flex_wrap]}>
        <SegmentedControl.Root
          label={l`Inbox filters`}
          type="tabs"
          size="small"
          value={filter}
          onChange={setFilter}
          style={{
            width: 320,
            flexBasis: 320,
            flexGrow: 0,
            flexShrink: 0,
          }}>
          {(
            [
              ['all', l`All`],
              ['mentions', l`Mentions`],
              ['replies', l`Replies`],
            ] as [Filter, string][]
          ).map(([key, label]) => (
            <SegmentedControl.Item key={key} value={key} label={label}>
              <SegmentedControl.ItemText>{label}</SegmentedControl.ItemText>
            </SegmentedControl.Item>
          ))}
        </SegmentedControl.Root>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={l`Mark all read`}
          accessibilityHint=""
          onPress={() => void markSeen(latest)}
          style={({hovered, pressed}) => [
            a.align_center,
            a.justify_center,
            a.px_md,
            a.rounded_md,
            a.transition_all,
            {
              minHeight: 40,
              paddingVertical: 8,
              transform: [{scale: pressed ? 0.97 : hovered ? 1.02 : 1}],
            },
            hovered || pressed
              ? t.atoms.bg_contrast_50
              : t.atoms.bg_contrast_25,
          ]}>
          <Text style={[a.text_md]}>
            <Trans>Mark all read</Trans>
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={l`Clear`}
          accessibilityHint=""
          onPress={() => void clear()}
          style={({hovered, pressed}) => [
            a.align_center,
            a.justify_center,
            a.px_md,
            a.rounded_md,
            a.transition_all,
            {
              minHeight: 40,
              paddingVertical: 8,
              transform: [{scale: pressed ? 0.97 : hovered ? 1.02 : 1}],
            },
            hovered || pressed
              ? t.atoms.bg_contrast_50
              : t.atoms.bg_contrast_25,
          ]}>
          <Text style={[a.text_md]}>
            <Trans>Clear</Trans>
          </Text>
        </Pressable>
      </View>
      {error ? (
        <Text style={[a.text_sm, {color: t.palette.negative_500}]}>{error}</Text>
      ) : null}
      {notifications.isLoading && !notifications.data ? (
        <Loader size="lg" />
      ) : null}
      {[...groups.entries()].map(([community, items]) => (
        <View key={community} style={[a.gap_sm]}>
          <Text style={[a.font_semi_bold, a.text_sm, t.atoms.text_contrast_medium]}>
            {communityNames.get(community) ?? community}
          </Text>
          {items.map(notification => (
            <Pressable accessibilityRole="button"
              key={notification.id}
              onPress={() => void open(notification)}
              style={[
                a.flex_row,
                a.align_center,
                a.gap_sm,
                a.p_md,
                a.rounded_md,
                t.atoms.bg_contrast_25,
              ]}>
              <View
                style={[
                  a.rounded_full,
                  a.align_center,
                  a.justify_center,
                  {width: 32, height: 32, overflow: 'hidden'},
                  t.atoms.bg_contrast_50,
                ]}>
                {notification.author.avatar ? (
                  <Image
                    source={{uri: notification.author.avatar}}
                    style={{width: 32, height: 32}}
                  />
                ) : (
                  <Text style={[a.text_xs, a.font_bold]}>
                    {(notification.author.displayName || notification.author.handle)
                      .slice(0, 1)
                      .toUpperCase()}
                  </Text>
                )}
              </View>
              <View style={[a.flex_1]}>
                <DecoratedName
                  did={notification.author.did}
                  style={[a.font_semi_bold]}
                  numberOfLines={1}
                  title={
                    notification.author.displayName ||
                    notification.author.handle
                  }>
                  {notification.author.displayName ||
                    notification.author.handle}
                </DecoratedName>
                <Text
                  numberOfLines={1}
                  title={
                    notification.message?.text ||
                    (notification.kind === 'mention'
                      ? l`Mentioned you`
                      : notification.kind === 'reply'
                        ? l`Replied to you`
                        : l`Sent a message`)
                  }
                  style={[a.text_sm]}>
                  {notification.message?.text ||
                    (notification.kind === 'mention'
                      ? l`Mentioned you`
                      : notification.kind === 'reply'
                        ? l`Replied to you`
                        : l`Sent a message`)}
                </Text>
                <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                  {notification.threadName
                    ? `#${notification.threadName}`
                    : notification.kind}
                </Text>
              </View>
              {!notification.seenAt ? (
                <View
                  style={[
                    a.rounded_full,
                    {width: 8, height: 8, backgroundColor: t.palette.primary_500},
                  ]}
                />
              ) : null}
            </Pressable>
          ))}
        </View>
      ))}
      {notifications.hasNextPage ? (
        <Pressable accessibilityRole="button"
          onPress={() => void notifications.fetchNextPage()}
          style={[a.p_md, a.rounded_md, a.align_center, t.atoms.bg_contrast_25]}>
          <Text style={[a.text_sm]}>
            <Trans>Load more</Trans>
          </Text>
        </Pressable>
      ) : null}
      {!notifications.isLoading && !visible.length ? (
        <Text style={[t.atoms.text_contrast_medium]}>
          <Trans>No notifications yet.</Trans>
        </Text>
      ) : null}
    </ScrollView>
  )
}
