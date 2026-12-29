import {useState} from 'react'
import * as Clipboard from 'expo-clipboard'
import {spaceSkey} from '@colibri-social/lib'
import {type ChannelView, type CommunityView} from '@colibri-social/sdk'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {
  Bell_Stroke2_Corner0_Rounded as BellIcon,
  Bell2Off_Stroke2_Corner0_Rounded as BellOffIcon,
} from '#/components/icons/Bell'
import {ChainLink_Stroke2_Corner0_Rounded as LinkIcon} from '#/components/icons/ChainLink'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {Clipboard_Stroke2_Corner2_Rounded as CopyIcon} from '#/components/icons/Clipboard'
import {Threads as ThreadIcon} from '#/components/icons/community/Threads'
import {Hashtag_Stroke2_Corner0_Rounded as HashIcon} from '#/components/icons/Hashtag'
import * as InlineMenu from '#/components/InlineMenu'
import {
  type MenuAnchor,
  useRightClickMenu,
} from '#/components/Menu/useRightClickMenu'
import * as Toast from '#/components/Toast'
import {useColibriRuntime} from '../runtime/provider'
import {asColibriSpaceRef} from '../state/ids'
import {markAsRead} from '../state/markRead'
import {useColibriPreferencesActions} from '../state/preferences'
import {useColibriPreferencesQuery} from '../state/queries'
import {canStartThread} from '../state/threads'
import {HoverPressable as Pressable} from './HoverPressable'
import {StartThreadDialog} from './StartThreadDialog'

export function ChannelButton({
  community,
  channelView,
  children,
  style,
}: Pick<React.ComponentProps<typeof Pressable>, 'children' | 'style'> & {
  community: CommunityView
  channelView: ChannelView
}) {
  const navigation = useNavigation<NavigationProp>()
  const {anchor, props} = useRightClickMenu()
  const [startingThread, setStartingThread] = useState(false)
  const space = community.did
  const channel = spaceSkey(channelView.space)
  if (!channel) return null
  const open = () => navigation.navigate('ColibriChannel', {space, channel})

  return (
    <>
      <Pressable
        {...props}
        accessibilityRole="button"
        onPress={open}
        style={style}>
        {children}
      </Pressable>
      {anchor ? (
        <ChannelMenu
          anchor={anchor}
          space={space}
          channel={channel}
          channelRef={channelView.space}
          open={open}
          startThread={
            canStartThread(community, channelView)
              ? () => setStartingThread(true)
              : undefined
          }
        />
      ) : null}
      {startingThread ? (
        <StartThreadDialog
          space={space}
          channel={channel}
          channelView={channelView}
          onClose={() => setStartingThread(false)}
        />
      ) : null}
    </>
  )
}

function ChannelMenu({
  anchor,
  space,
  channel,
  channelRef,
  open,
  startThread,
}: {
  anchor: MenuAnchor
  space: string
  channel: string
  channelRef: string
  open: () => void
  startThread?: () => void
}) {
  const {t: l} = useLingui()
  const {runtime} = useColibriRuntime()
  const preferences = useColibriPreferencesQuery().data
  const {addMute, removeMute} = useColibriPreferencesActions()
  const mute = preferences?.mutes.find(
    ({subject}) => subject.kind === 'channel' && subject.channel === channelRef,
  )
  const muteLabel = mute ? l`Unmute channel` : l`Mute channel`

  const toggleMute = async () => {
    if (!preferences) return
    try {
      if (mute) await removeMute(preferences, mute)
      else
        await addMute(preferences, {
          kind: 'channel',
          channel: asColibriSpaceRef(channelRef),
        })
    } catch (error) {
      Toast.show(error instanceof Error ? error.message : String(error), {
        type: 'error',
      })
    }
  }

  const copy = async (value: string) => {
    const copied = await Clipboard.setStringAsync(value).catch(() => false)
    if (copied) Toast.show(l`Copied to clipboard`)
    else Toast.show(l`Could not copy to clipboard.`, {type: 'error'})
  }

  return (
    <InlineMenu.Root anchor={anchor}>
      <InlineMenu.Trigger label={l`Channel actions`}>
        {() => null}
      </InlineMenu.Trigger>
      <InlineMenu.Outer>
        <InlineMenu.Item
          label={l`Mark as read`}
          onPress={() => {
            if (!runtime) return
            void markAsRead(runtime, space, channelRef).catch(() =>
              Toast.show(l`Could not mark this channel as read.`, {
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
          onPress={() => void toggleMute()}>
          <InlineMenu.ItemIcon icon={mute ? BellIcon : BellOffIcon} />
          <InlineMenu.ItemText>{muteLabel}</InlineMenu.ItemText>
        </InlineMenu.Item>
        <InlineMenu.Divider />
        <InlineMenu.Item label={l`Open channel`} onPress={open}>
          <InlineMenu.ItemIcon icon={HashIcon} />
          <InlineMenu.ItemText>{l`Open channel`}</InlineMenu.ItemText>
        </InlineMenu.Item>
        {startThread ? (
          <InlineMenu.Item label={l`Start a thread`} onPress={startThread}>
            <InlineMenu.ItemIcon icon={ThreadIcon} />
            <InlineMenu.ItemText>{l`Start a thread`}</InlineMenu.ItemText>
          </InlineMenu.Item>
        ) : null}
        <InlineMenu.Divider />
        <InlineMenu.Item
          label={l`Copy channel link`}
          onPress={() =>
            void copy(`${window.location.origin}/chat/${space}/${channel}`)
          }>
          <InlineMenu.ItemIcon icon={LinkIcon} />
          <InlineMenu.ItemText>{l`Copy channel link`}</InlineMenu.ItemText>
        </InlineMenu.Item>
        <InlineMenu.Item
          label={l`Copy channel ID`}
          onPress={() => void copy(channelRef)}>
          <InlineMenu.ItemIcon icon={CopyIcon} />
          <InlineMenu.ItemText>{l`Copy channel ID`}</InlineMenu.ItemText>
        </InlineMenu.Item>
      </InlineMenu.Outer>
    </InlineMenu.Root>
  )
}
