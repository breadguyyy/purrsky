import {useState} from 'react'
import {ScrollView, TextInput, View} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {useListConvosQuery} from '#/state/queries/messages/list-conversations'
import {useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {AvatarBubbles} from '#/components/AvatarBubbles'
import {useDialogControl} from '#/components/Dialog'
import {NewChat} from '#/components/dms/dialogs/NewChatDialog'
import {parseConvoView} from '#/components/dms/util'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as SearchIcon} from '#/components/icons/MagnifyingGlass'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {SettingsGear2_Stroke2_Corner0_Rounded as SettingsIcon} from '#/components/icons/SettingsGear2'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {DecoratedName} from '#/features/avatarDecorations'
import {type chat} from '#/lexicons'
import {HoverPressable as Pressable} from './HoverPressable'

export const DM_SIDEBAR_WIDTH = 240

export function DirectMessagesSidebar({
  selectedConversation,
  standalone = false,
}: {
  selectedConversation?: string
  standalone?: boolean
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const {currentAccount} = useSession()
  const newChatControl = useDialogControl()
  const [query, setQuery] = useState('')
  const accepted = useListConvosQuery({status: 'accepted', kind: 'all'})
  const requests = useListConvosQuery({status: 'request', kind: 'all'})

  const conversations = (accepted.data?.pages ?? []).flatMap(page => page.convos)
  const requestConversations = (requests.data?.pages ?? []).flatMap(
    page => page.convos,
  )

  const matches = (convo: chat.bsky.convo.defs.ConvoView) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    const parsed = parseConvoView(convo, currentAccount?.did)
    if (!parsed) return false
    if (parsed.kind === 'group') {
      return parsed.details.name.toLowerCase().includes(q)
    }
    return (
      (parsed.primaryMember.displayName ?? '').toLowerCase().includes(q) ||
      parsed.primaryMember.handle.toLowerCase().includes(q)
    )
  }

  const filtered = conversations.filter(matches)
  const filteredRequests = requestConversations.filter(matches)

  const open = (conversation: string) => {
    navigation.navigate('ColibriDirectMessages', {conversation})
  }

  return (
    <View
      style={[
        a.h_full,
        standalone
          ? a.flex_1
          : {width: DM_SIDEBAR_WIDTH, flexGrow: 0, flexShrink: 0},
        !standalone && [a.border_r, t.atoms.border_contrast_low],
        t.atoms.bg,
      ]}>
      <View style={[a.p_md, a.pb_sm, a.gap_sm]}>
        <View style={[a.flex_row, a.align_center, a.justify_between, a.gap_sm]}>
          <Text style={[a.font_bold, a.text_md]}>
            <Trans>Direct Messages</Trans>
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={l`New message`}
            accessibilityHint=""
            onPress={() => newChatControl.open()}
            style={({hovered, pressed}) => [
              a.align_center,
              a.justify_center,
              a.rounded_full,
              a.transition_all,
              {width: 28, height: 28},
              hovered || pressed
                ? t.atoms.bg_contrast_50
                : t.atoms.bg_contrast_25,
              {transform: [{scale: pressed ? 0.92 : hovered ? 1.08 : 1}]},
            ]}>
            <PlusIcon width={16} style={t.atoms.text} />
          </Pressable>
        </View>
        <View
          style={[
            a.flex_row,
            a.align_center,
            a.gap_xs,
            a.px_sm,
            a.py_xs,
            a.rounded_md,
            t.atoms.bg_contrast_25,
          ]}>
          <SearchIcon width={15} style={t.atoms.text_contrast_medium} />
          <TextInput
            accessibilityLabel={l`Find or start a conversation`}
            accessibilityHint=""
            value={query}
            onChangeText={setQuery}
            placeholder={l`Find or start a conversation`}
            placeholderTextColor={t.atoms.text_contrast_medium.color}
            style={[a.flex_1, a.text_sm, t.atoms.text, {paddingVertical: 2}]}
          />
        </View>
      </View>

      {accepted.isLoading && !conversations.length ? (
        <View style={[a.p_md, a.align_center]}>
          <Loader size="sm" />
        </View>
      ) : (
        <ScrollView
          style={[a.flex_1]}
          contentContainerStyle={[a.px_sm, a.pb_md, a.gap_xs]}>
          {filteredRequests.length ? (
            <>
              <Text
                style={[
                  a.px_sm,
                  a.py_xs,
                  a.text_xs,
                  a.font_semi_bold,
                  t.atoms.text_contrast_medium,
                ]}>
                <Trans>Requests</Trans>
              </Text>
              {filteredRequests.map(convo => (
                <ContactRow
                  key={convo.id}
                  convo={convo}
                  selected={convo.id === selectedConversation}
                  onPress={() => open(convo.id)}
                />
              ))}
            </>
          ) : null}
          {filteredRequests.length ? (
            <Text
              style={[
                a.px_sm,
                a.py_xs,
                a.text_xs,
                a.font_semi_bold,
                t.atoms.text_contrast_medium,
              ]}>
              <Trans>Conversations</Trans>
            </Text>
          ) : null}
          {filtered.map(convo => (
            <ContactRow
              key={convo.id}
              convo={convo}
              selected={convo.id === selectedConversation}
              onPress={() => open(convo.id)}
            />
          ))}
          {!filtered.length && !filteredRequests.length ? (
            <View style={[a.p_md, a.align_center, a.gap_sm]}>
              <Text
                style={[
                  a.text_sm,
                  a.text_center,
                  t.atoms.text_contrast_medium,
                ]}>
                {query.trim()
                  ? l`No conversations match your search.`
                  : l`No conversations yet. Start one with New message.`}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      )}

      <View
        style={[
          a.p_sm,
          a.border_t,
          t.atoms.border_contrast_low,
        ]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={l`Direct message settings`}
          accessibilityHint=""
          onPress={() => navigation.navigate('MessagesSettings')}
          style={({hovered, pressed}) => [
            a.flex_row,
            a.align_center,
            a.gap_sm,
            a.px_sm,
            a.py_xs,
            a.rounded_md,
            a.transition_all,
            (hovered || pressed) && t.atoms.bg_contrast_25,
          ]}>
          <SettingsIcon width={16} style={t.atoms.text_contrast_medium} />
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            <Trans>Direct message settings</Trans>
          </Text>
        </Pressable>
      </View>

      <NewChat
        hideFab
        control={newChatControl}
        onNewChat={open}
      />
    </View>
  )
}

function ContactRow({
  convo,
  selected,
  onPress,
}: {
  convo: chat.bsky.convo.defs.ConvoView
  selected: boolean
  onPress: () => void
}) {
  const t = useTheme()
  const {currentAccount} = useSession()
  const parsed = parseConvoView(convo, currentAccount?.did)
  if (!parsed) return null
  const isGroup = parsed.kind === 'group'
  const title = isGroup
    ? parsed.details.name
    : parsed.primaryMember.displayName || parsed.primaryMember.handle
  const subtitle = isGroup
    ? `${parsed.members.length} members`
    : `@${parsed.primaryMember.handle.replace(/^@/, '')}`
  const unread = convo.unreadCount ?? 0

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected}}
      accessibilityLabel={title}
      accessibilityHint=""
      onPress={onPress}
      style={({hovered, pressed}) => [
        a.flex_row,
        a.align_center,
        a.gap_sm,
        a.px_sm,
        a.py_xs,
        a.rounded_md,
        a.transition_all,
        selected
          ? t.atoms.bg_contrast_50
          : hovered || pressed
            ? t.atoms.bg_contrast_25
            : null,
        {transform: [{scale: pressed ? 0.985 : hovered ? 1.01 : 1}]},
      ]}>
      <View
        style={[
          a.align_center,
          a.justify_center,
          a.rounded_full,
          {width: 36, height: 36, overflow: 'hidden'},
          t.atoms.bg_contrast_25,
        ]}>
        {isGroup ? (
          <AvatarBubbles profiles={parsed.members} size={36} />
        ) : parsed.primaryMember.avatar ? (
          <Image
            source={{uri: parsed.primaryMember.avatar}}
            style={{width: 36, height: 36}}
            contentFit="cover"
          />
        ) : (
          <Text style={[a.font_bold]}>
            {title.slice(0, 1).toUpperCase()}
          </Text>
        )}
      </View>
      <View style={[a.flex_1]}>
        {isGroup ? (
          <Text
            numberOfLines={1}
            title={title}
            style={[a.text_sm, a.font_semi_bold, unread > 0 && a.font_bold]}>
            {title}
          </Text>
        ) : (
          <DecoratedName
            did={parsed.primaryMember.did}
            numberOfLines={1}
            title={title}
            style={[a.text_sm, a.font_semi_bold, unread > 0 && a.font_bold]}>
            {title}
          </DecoratedName>
        )}
        <Text
          numberOfLines={1}
          title={subtitle}
          style={[a.text_xs, t.atoms.text_contrast_medium]}>
          {subtitle}
        </Text>
      </View>
      {unread > 0 ? (
        <View
          style={[
            a.rounded_full,
            a.px_xs,
            a.align_center,
            a.justify_center,
            {backgroundColor: t.palette.primary_500, minWidth: 20, height: 20},
          ]}>
          <Text
            style={[
              a.text_xs,
              a.font_bold,
              {color: t.palette.white},
            ]}>
            {unread}
          </Text>
        </View>
      ) : null}
    </Pressable>
  )
}
