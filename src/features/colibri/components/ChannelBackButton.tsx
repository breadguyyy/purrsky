import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useBreakpoints, useTheme} from '#/alf'
import {ChevronLeft_Stroke2_Corner0_Rounded as BackIcon} from '#/components/icons/Chevron'
import {IS_WEB} from '#/env'
import {HoverPressable as Pressable} from './HoverPressable'

/** Leads back to the channel list, which wide windows show all the time. */
export function ChannelBackButton({space}: {space: string}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {gtMobile} = useBreakpoints()
  const navigation = useNavigation<NavigationProp>()
  if (IS_WEB && gtMobile) return null
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={l`Back to channels`}
      accessibilityHint=""
      onPress={() => navigation.navigate('ColibriSpace', {space})}
      style={[a.p_xs]}>
      <BackIcon width={20} style={t.atoms.text} />
    </Pressable>
  )
}
