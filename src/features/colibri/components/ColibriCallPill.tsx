import {View} from 'react-native'
import {spaceSkey} from '@colibri-social/lib'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useTheme} from '#/alf'
import {Text} from '#/components/Typography'
import {useColibriVoice} from '../state/voice'
import {HoverPressable as Pressable} from './HoverPressable'

export function ColibriCallPill() {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const voice = useColibriVoice()
  const {status, community, channel} = voice.state
  if ((status !== 'joined' && status !== 'connecting') || !community || !channel) {
    return null
  }
  const key = spaceSkey(channel)
  return (
    <View
      style={[
        a.absolute,
        a.flex_row,
        a.align_center,
        a.gap_sm,
        a.rounded_full,
        a.px_md,
        a.py_sm,
        a.zoom_fade_in,
        {bottom: 76, right: 16, zIndex: 30},
        t.atoms.bg_contrast_25,
      ]}>
      <Pressable accessibilityRole="button"
        onPress={() => {
          if (key) navigation.navigate('ColibriChannel', {space: community, channel: key})
        }}>
        <Text style={[a.font_semi_bold]}>
          {status === 'connecting' ? l`Connecting to voice…` : l`In voice call`}
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => void voice.leave()}>
        <Text style={[a.text_sm, {color: t.palette.negative_500}]}>
          {l`Leave`}
        </Text>
      </Pressable>
    </View>
  )
}
