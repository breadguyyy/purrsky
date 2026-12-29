import {type CommunityView} from '@colibri-social/sdk'
import {type NotificationLevel} from '@colibri-social/sdk/preferences'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {type NavigationProp} from '#/lib/routes/types'
import {ArrowBoxLeft_Stroke2_Corner0_Rounded as LeaveIcon} from '#/components/icons/ArrowBoxLeft'
import {
  Bell_Stroke2_Corner0_Rounded as BellIcon,
  Bell2Off_Stroke2_Corner0_Rounded as BellOffIcon,
} from '#/components/icons/Bell'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {SettingsGear2_Stroke2_Corner0_Rounded as SettingsIcon} from '#/components/icons/SettingsGear2'
import * as InlineMenu from '#/components/InlineMenu'
import {type TriggerProps} from '#/components/InlineMenu/types'
import {
  type MenuAnchor,
  useRightClickMenu,
} from '#/components/Menu/useRightClickMenu'
import * as Toast from '#/components/Toast'
import {useColibriRuntime} from '../runtime/provider'
import {asColibriDid} from '../state/ids'
import {colibriKeys} from '../state/keys'
import {colibriLocalStore} from '../state/localStore'
import {markAsRead} from '../state/markRead'
import {useColibriPreferencesActions} from '../state/preferences'
import {useColibriPreferencesQuery} from '../state/queries'
import {confirmColibri} from './confirm'

/** The menu under a Space's name. `children` renders the name itself. */
export function SpaceMenu({
  community,
  children,
  anchor,
}: {
  community: CommunityView
  children?: TriggerProps['children']
  anchor?: MenuAnchor
}) {
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const preferences = useColibriPreferencesQuery().data
  const rightClick = useRightClickMenu()
  const {updateSpaceLevel} = useColibriPreferencesActions()
  const space = community.did
  const muted = preferences?.spaceLevels[space] === 'nothing'
  const muteLabel = muted ? l`Unmute Space` : l`Mute Space`
  const level =
    preferences?.spaceLevels[space] ?? preferences?.notificationLevel
  const levels: {value: NotificationLevel; label: string}[] = [
    {value: 'all', label: l`All messages`},
    {value: 'mentionsAndReplies', label: l`Mentions & replies`},
    {value: 'nothing', label: l`Nothing`},
  ]

  const setLevel = async (next: NotificationLevel | 'unmute' | undefined) => {
    try {
      await updateSpaceLevel(space, next)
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
    <InlineMenu.Root anchor={anchor ?? rightClick.anchor}>
      <InlineMenu.Trigger label={l`Space menu`}>
        {trigger => {
          if (!children) return null
          if (trigger.IS_NATIVE) return children(trigger)
          return children({
            ...trigger,
            props: {...trigger.props, ...rightClick.props},
          })
        }}
      </InlineMenu.Trigger>
      <InlineMenu.Outer>
        <InlineMenu.Item
          label={l`Mark as read`}
          onPress={() => {
            if (!runtime) return
            void markAsRead(runtime, space).catch(() =>
              Toast.show(l`Could not mark all channels as read.`, {
                type: 'error',
              }),
            )
          }}>
          <InlineMenu.ItemIcon icon={CheckIcon} />
          <InlineMenu.ItemText>{l`Mark as read`}</InlineMenu.ItemText>
        </InlineMenu.Item>
        <InlineMenu.Item
          label={muteLabel}
          disabled={!preferences}
          onPress={() => void setLevel(muted ? 'unmute' : 'nothing')}>
          <InlineMenu.ItemIcon icon={muted ? BellIcon : BellOffIcon} />
          <InlineMenu.ItemText>{muteLabel}</InlineMenu.ItemText>
        </InlineMenu.Item>
        <InlineMenu.Divider />
        {level ? (
          <>
            <InlineMenu.LabelText>{l`Notify me about`}</InlineMenu.LabelText>
            {levels.map(({value, label}) => (
              <InlineMenu.Item
                key={value}
                label={label}
                onPress={() =>
                  void setLevel(
                    value === preferences?.notificationLevel
                      ? undefined
                      : value,
                  )
                }>
                <InlineMenu.ItemRadio selected={level === value} />
                <InlineMenu.ItemText>{label}</InlineMenu.ItemText>
              </InlineMenu.Item>
            ))}
            <InlineMenu.Divider />
          </>
        ) : null}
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
