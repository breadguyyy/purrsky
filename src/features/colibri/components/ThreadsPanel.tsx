import {ScrollView, View} from 'react-native'
import {spaceSkey} from '@colibri-social/lib'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useTheme} from '#/alf'
import {TimesLarge_Stroke2_Corner0_Rounded as CloseIcon} from '#/components/icons/Times'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {useColibriThreadsQuery} from '../state/queries'
import {HoverPressable as Pressable} from './HoverPressable'

export function ThreadsPanel({
  channel,
  space,
  channelKey,
  onClose,
}: {
  channel: string
  space: string
  channelKey: string
  onClose?: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const threads = useColibriThreadsQuery(channel)

  return (
    <View
      style={[
        a.h_full,
        a.p_md,
        a.gap_md,
        a.fade_in,
        {width: 280, borderLeftWidth: 1},
        t.atoms.bg,
        t.atoms.border_contrast_low,
      ]}>
      <View style={[a.flex_row, a.align_center, a.justify_between]}>
        <Text style={[a.font_bold, a.text_md]}>
          <Trans>Threads</Trans>
        </Text>
        {onClose ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={l`Close threads`}
            accessibilityHint=""
            onPress={onClose}
            style={[a.p_xs]}>
            <CloseIcon width={16} style={t.atoms.text_contrast_medium} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView contentContainerStyle={[a.gap_sm]}>
        {threads.isLoading ? <Loader size="lg" /> : null}
        {threads.data?.length ? (
          threads.data.map(thread => {
            const key = spaceSkey(thread.space)
            if (!key) return null
            return (
              <Pressable
                accessibilityRole="button"
                key={thread.space}
                onPress={() =>
                  navigation.navigate('ColibriThread', {
                    space,
                    channel: channelKey,
                    thread: key,
                  })
                }
                style={({hovered, pressed}) => [
                  a.p_sm,
                  a.rounded_md,
                  a.gap_xs,
                  a.transition_all,
                  hovered || pressed
                    ? t.atoms.bg_contrast_50
                    : t.atoms.bg_contrast_25,
                  {transform: [{scale: pressed ? 0.99 : hovered ? 1.01 : 1}]},
                ]}>
                <Text
                  style={[a.font_semi_bold]}
                  numberOfLines={1}
                  title={thread.name || l`Thread`}>
                  {thread.name || l`Thread`}
                </Text>
                <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                  {plural(thread.messageCount, {
                    one: '# message',
                    other: '# messages',
                  })}
                  {thread.locked ? l` · locked` : ''}
                  {thread.private ? l` · private` : ''}
                </Text>
              </Pressable>
            )
          })
        ) : !threads.isLoading ? (
          <Text style={[t.atoms.text_contrast_medium]}>
            <Trans>No threads in this channel yet.</Trans>
          </Text>
        ) : null}
      </ScrollView>
    </View>
  )
}
