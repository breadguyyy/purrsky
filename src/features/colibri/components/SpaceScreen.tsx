import {ScrollView, View} from 'react-native'
import {type ChannelView} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Bell2Off_Stroke2_Corner0_Rounded as BellOffIcon} from '#/components/icons/Bell'
import {Hashtag_Stroke2_Corner0_Rounded as HashIcon} from '#/components/icons/Hashtag'
import {SpeakerVolumeFull_Stroke2_Corner0_Rounded as VoiceIcon} from '#/components/icons/Speaker'
import {TinyChevronBottom_Stroke2_Corner0_Rounded as ChevronIcon} from '#/components/icons/TinyChevronBottom'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {groupChannels} from '../state/channelOrder'
import {isChannelUnread} from '../state/channelUnread'
import {useColibriSpaceLayoutQuery} from '../state/queries'
import {useColibriMutedPlaces} from '../state/unread'
import {ChannelButton} from './ChannelButton'
import {HoverPressable as Pressable} from './HoverPressable'
import {SpaceMenu} from './SpaceMenu'

export function SpaceScreen({space}: {space: string}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const layout = useColibriSpaceLayoutQuery(space)
  const muted = useColibriMutedPlaces()

  if (layout.isLoading) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }
  if (layout.isError || !layout.data) {
    return (
      <View style={[a.flex_1, a.p_lg]}>
        <Text style={[a.font_semi_bold]}>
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

  const {community, categories, channels} = layout.data
  const {uncategorized, groups} = groupChannels({
    categories,
    channels: channels.filter(channel => channel.viewer.canRead),
  })
  const renderChannel = (entry: ChannelView) => {
    const status = layout.data?.unread.find(s => s.channel === entry.space)
    return (
      <ChannelButton
        key={entry.space}
        community={community}
        channelView={entry}
        style={({hovered, pressed}) => [
          a.flex_row,
          a.align_center,
          a.gap_sm,
          a.p_md,
          a.mb_2xs,
          a.rounded_md,
          a.transition_all,
          hovered || pressed ? t.atoms.bg_contrast_50 : t.atoms.bg_contrast_25,
          {transform: [{scale: pressed ? 0.99 : hovered ? 1.01 : 1}]},
        ]}>
        <View style={[{width: 20, alignItems: 'center'}]}>
          {entry.type === 'social.colibri.beta.channel.voice' ? (
            <VoiceIcon width={17} style={t.atoms.text_contrast_medium} />
          ) : (
            <HashIcon width={17} style={t.atoms.text_contrast_medium} />
          )}
        </View>
        <View style={[a.flex_1]}>
          <Text style={[a.font_semi_bold]} numberOfLines={1} title={entry.name}>
            {entry.name}
          </Text>
          {entry.description ? (
            <Text
              numberOfLines={1}
              title={entry.description}
              style={[a.text_xs, t.atoms.text_contrast_medium]}>
              {entry.description}
            </Text>
          ) : null}
        </View>
        {status?.unreadMentions ? (
          <Text
            style={[a.text_xs, a.font_bold, {color: t.palette.primary_500}]}>
            {status.unreadMentions}
          </Text>
        ) : muted.has(entry.space) ? (
          <BellOffIcon width={16} style={t.atoms.text_contrast_medium} />
        ) : !muted.has(space) && status && isChannelUnread(status) ? (
          <View
            style={[
              a.rounded_full,
              {width: 8, height: 8, backgroundColor: t.palette.primary_500},
            ]}
          />
        ) : null}
      </ChannelButton>
    )
  }

  return (
    <ScrollView
      style={[a.flex_1, t.atoms.bg]}
      contentContainerStyle={[a.p_lg, a.gap_md]}>
      <View>
        <SpaceMenu community={community}>
          {({props}) => (
            <Pressable
              {...props}
              accessibilityHint=""
              style={[a.flex_row, a.align_center, a.gap_xs]}>
              <Text
                numberOfLines={1}
                title={community.name}
                style={[a.flex_shrink, a.text_2xl, a.font_bold]}>
                {community.name}
              </Text>
              <ChevronIcon width={18} style={t.atoms.text_contrast_medium} />
            </Pressable>
          )}
        </SpaceMenu>
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          @{community.handle}
        </Text>
      </View>
      {uncategorized.length ? (
        <View style={[a.gap_xs]}>{uncategorized.map(renderChannel)}</View>
      ) : null}
      {groups.map(({category, channels: list}) => {
        if (!list.length) return null
        return (
          <View key={category.rkey} style={[a.gap_xs]}>
            <Text
              style={[
                a.text_xs,
                a.font_semi_bold,
                t.atoms.text_contrast_medium,
              ]}>
              {category.name}
            </Text>
            {list.map(renderChannel)}
          </View>
        )
      })}
    </ScrollView>
  )
}
