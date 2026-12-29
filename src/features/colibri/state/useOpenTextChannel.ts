import {useEffect} from 'react'
import {
  StackActions,
  useIsFocused,
  useNavigation,
} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {pickTextChannel} from './channelOrder'
import {type ColibriSpaceLayout} from './queries'

/**
 * Replaces the current screen with the Space's last-used text channel.
 *
 * Only acts while focused: the screen stays mounted under whatever is pushed on
 * top of it, and layout refetches would otherwise pull the user back out of
 * voice channels, invites and settings.
 */
export function useOpenTextChannel({
  enabled = true,
  space,
  layout,
  preferred,
}: {
  enabled?: boolean
  space: string | undefined
  layout: ColibriSpaceLayout | undefined
  preferred: string | undefined
}) {
  const navigation = useNavigation<NavigationProp>()
  const isFocused = useIsFocused()

  useEffect(() => {
    if (!enabled || !isFocused || !space || !layout) return
    const channel = pickTextChannel(layout, preferred)
    if (!channel) return
    navigation.dispatch(
      StackActions.replace('ColibriChannel', {space, channel}),
    )
  }, [enabled, isFocused, layout, navigation, preferred, space])
}
