import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useBreakpoints} from '#/alf'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {DirectMessagesItem} from '../components/DirectMessagesItem'
import {SpaceHomeScreen} from '../components/SpaceHomeScreen'
import {ColibriAuthGate} from '../runtime/provider'
import {useColibriLocal} from '../state/localStore'
import {
  useColibriCommunitiesQuery,
  useColibriSpaceLayoutQuery,
} from '../state/queries'
import {useOpenTextChannel} from '../state/useOpenTextChannel'

export function ColibriHomeScreen() {
  const {gtMobile} = useBreakpoints()
  const selectedSpace = useColibriLocal(state => state.selectedSpace)
  const lastChannels = useColibriLocal(state => state.lastChannelBySpace)

  if (!IS_WEB || !gtMobile) {
    return (
      <View style={[a.flex_1]}>
        <View style={[a.p_md, a.pb_0]}>
          <DirectMessagesItem />
        </View>
        <View style={[a.flex_1]}>
          <ColibriAuthGate>
            <SpaceHomeScreen />
          </ColibriAuthGate>
        </View>
      </View>
    )
  }

  return (
    <ColibriAuthGate>
      <ColibriHomeRedirect
        preferredSpace={selectedSpace}
        lastChannels={lastChannels}
      />
    </ColibriAuthGate>
  )
}

function ColibriHomeRedirect({
  preferredSpace,
  lastChannels,
}: {
  preferredSpace: string | undefined
  lastChannels: Record<string, string>
}) {
  const {t: l} = useLingui()
  const communities = useColibriCommunitiesQuery()
  const space =
    communities.data?.find(community => community.did === preferredSpace)
      ?.did ?? communities.data?.[0]?.did
  const layout = useColibriSpaceLayoutQuery(space)

  useOpenTextChannel({
    space,
    layout: layout.data,
    preferred: space ? lastChannels[space] : undefined,
  })

  if (
    (communities.isLoading && !communities.data) ||
    (space && layout.isLoading && !layout.data)
  ) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }

  if (!communities.data?.length) {
    return (
      <View
        style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl, a.gap_md]}>
        <Text style={[a.text_xl, a.font_semi_bold]}>
          <Trans>No Spaces yet</Trans>
        </Text>
        <Text style={[a.text_center]}>
          <Trans>Create a Space or join one with an invite.</Trans>
        </Text>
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
