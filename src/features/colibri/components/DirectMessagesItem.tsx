import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {
  UNREAD_ACCEPTED_CAP,
  UNREAD_REQUEST_CAP,
  useUnreadCountsQuery,
} from '#/state/queries/messages/get-unread-counts'
import {atoms as a, useTheme} from '#/alf'
import {Message_Stroke2_Corner0_Rounded as MessageIcon} from '#/components/icons/Message'
import {Text} from '#/components/Typography'
import {HoverPressable as Pressable} from './HoverPressable'

/** Discord-style entry that keeps Bluesky DMs reachable beside Colibri. */
export function DirectMessagesItem({
  compact = false,
  selected = false,
}: {
  compact?: boolean
  selected?: boolean
}) {
  const navigation = useNavigation<NavigationProp>()
  const {t: l} = useLingui()
  const t = useTheme()
  const {data: unread} = useUnreadCountsQuery()
  const accepted = unread?.unreadAcceptedConvos ?? 0
  const requests = unread?.unreadRequestConvos ?? 0
  const total = accepted + requests
  const count =
    accepted >= UNREAD_ACCEPTED_CAP ||
    requests >= UNREAD_REQUEST_CAP ||
    total > 99
      ? '99+'
      : total > 0
        ? String(total)
        : undefined

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={l`Direct Messages`}
      accessibilityHint=""
      accessibilityState={{selected}}
      onPress={() => navigation.navigate('ColibriDirectMessages', {})}
      style={({hovered, pressed}) => [
        a.flex_row,
        a.align_center,
        compact ? a.justify_center : null,
        a.gap_sm,
        compact ? {width: 40, height: 40, padding: 0} : a.p_md,
        a.rounded_md,
        a.transition_all,
        selected
          ? t.atoms.bg_contrast_50
          : hovered || pressed
            ? t.atoms.bg_contrast_50
            : t.atoms.bg_contrast_25,
        {transform: [{scale: pressed ? 0.96 : hovered ? 1.04 : 1}]},
      ]}>
      <View style={[a.align_center, a.justify_center, {width: 24, height: 24}]}>
        <MessageIcon width={22} style={[t.atoms.text]} />
      </View>
      {!compact && (
        <Text
          style={[a.flex_1, a.font_semi_bold]}
          numberOfLines={1}
          title={l`Direct Messages`}>
          <Trans>Direct Messages</Trans>
        </Text>
      )}
      {count ? (
        <View
          style={[
            a.rounded_full,
            a.px_xs,
            compact && {position: 'absolute', bottom: 0, right: 0},
            {backgroundColor: t.palette.primary_500, minWidth: 20},
          ]}>
          <Text
            style={[
              a.text_xs,
              a.font_bold,
              a.text_center,
              {color: t.palette.white},
            ]}>
            {count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  )
}
