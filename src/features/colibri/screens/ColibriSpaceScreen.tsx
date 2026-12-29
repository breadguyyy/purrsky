import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
} from '#/lib/routes/types'
import {atoms as a, useBreakpoints} from '#/alf'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {SpaceScreen} from '../components/SpaceScreen'
import {ColibriAuthGate} from '../runtime/provider'
import {useColibriLocal} from '../state/localStore'
import {useColibriSpaceLayoutQuery} from '../state/queries'
import {useOpenTextChannel} from '../state/useOpenTextChannel'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ColibriSpace'>

export function ColibriSpaceScreen({route}: Props) {
  const {t: l} = useLingui()
  const {gtMobile} = useBreakpoints()
  const space = route.params.space
  const preferred = useColibriLocal(state => state.lastChannelBySpace[space])
  const layout = useColibriSpaceLayoutQuery(space)
  const desktop = IS_WEB && gtMobile

  useOpenTextChannel({
    enabled: desktop,
    space,
    layout: layout.data,
    preferred,
  })

  if (!desktop) {
    return (
      <ColibriAuthGate>
        <SpaceScreen space={space} />
      </ColibriAuthGate>
    )
  }

  if (layout.isLoading && !layout.data) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }

  if (layout.isError) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl]}>
        <Text>
          {layout.error instanceof Error
            ? layout.error.message
            : l`Could not open this Space.`}
        </Text>
      </View>
    )
  }

  return (
    <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl]}>
      <Text>
        <Trans>Choose a channel to start chatting.</Trans>
      </Text>
    </View>
  )
}
