import {type CommunityView} from '@colibri-social/sdk'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {type NavigationProp} from '#/lib/routes/types'
import {ArrowBoxLeft_Stroke2_Corner0_Rounded as LeaveIcon} from '#/components/icons/ArrowBoxLeft'
import {Mute_Stroke2_Corner0_Rounded as MuteIcon} from '#/components/icons/Mute'
import {SettingsGear2_Stroke2_Corner0_Rounded as SettingsIcon} from '#/components/icons/SettingsGear2'
import * as InlineMenu from '#/components/InlineMenu'
import {type TriggerProps} from '#/components/InlineMenu/types'
import * as Toast from '#/components/Toast'
import {useColibriRuntime} from '../runtime/provider'
import {asColibriDid} from '../state/ids'
import {colibriKeys} from '../state/keys'
import {colibriLocalStore} from '../state/localStore'
import {useColibriPreferencesQuery} from '../state/queries'
import {confirmColibri} from './confirm'

/** The menu under a Space's name. `children` renders the name itself. */
export function SpaceMenu({
  community,
  children,
}: {
  community: CommunityView
  children: TriggerProps['children']
}) {
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const preferences = useColibriPreferencesQuery()
  const space = community.did
  const muted = preferences.data?.spaceLevels[space] === 'nothing'

  const toggleMute = async () => {
    if (!runtime) return
    try {
      const next = await runtime.preferences.putSpaceLevel(
        asColibriDid(space),
        muted ? undefined : 'nothing',
      )
      queryClient.setQueryData(colibriKeys.preferences(), next)
    } catch (err) {
      Toast.show(err instanceof Error ? err.message : String(err), {
        type: 'error',
      })
    }
  }

  const leave = async () => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Leave Space`,
      l`Leave ${community.name}?`,
      l`Leave`,
    )
    if (!confirmed) return
    try {
      await runtime.client.spaces.communities.leave({
        community: asColibriDid(space),
      })
      await runtime.federation.forget(space)
      queryClient.setQueryData<CommunityView[]>(
        colibriKeys.communities(),
        communities => communities?.filter(entry => entry.did !== space),
      )
      colibriLocalStore.setSelectedSpace(undefined)
      navigation.navigate('ColibriHome', undefined)
      await queryClient.invalidateQueries({queryKey: colibriKeys.communities()})
    } catch (err) {
      const {code, message} = err as {code?: string; message?: string}
      Toast.show(
        code === 'SoleOwner'
          ? l`You’re the only owner. Transfer or delete this Space first.`
          : (message ?? String(err)),
        {type: 'error'},
      )
    }
  }

  return (
    <InlineMenu.Root>
      <InlineMenu.Trigger label={l`Space menu`}>{children}</InlineMenu.Trigger>
      <InlineMenu.Outer>
        <InlineMenu.Item
          label={muted ? l`Unmute Space` : l`Mute Space`}
          onPress={() => void toggleMute()}>
          <InlineMenu.ItemIcon icon={MuteIcon} />
          <InlineMenu.ItemText>
            {muted ? l`Unmute Space` : l`Mute Space`}
          </InlineMenu.ItemText>
        </InlineMenu.Item>
        <InlineMenu.Item
          label={l`Manage Space`}
          onPress={() =>
            navigation.navigate('ColibriAdmin', {space, page: 'overview'})
          }>
          <InlineMenu.ItemIcon icon={SettingsIcon} />
          <InlineMenu.ItemText>{l`Manage Space`}</InlineMenu.ItemText>
        </InlineMenu.Item>
        <InlineMenu.Divider />
        <InlineMenu.Item
          label={l`Leave Space`}
          destructive
          onPress={() => void leave()}>
          <InlineMenu.ItemIcon icon={LeaveIcon} />
          <InlineMenu.ItemText>{l`Leave Space`}</InlineMenu.ItemText>
        </InlineMenu.Item>
      </InlineMenu.Outer>
    </InlineMenu.Root>
  )
}
