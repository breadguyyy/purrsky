import * as Clipboard from 'expo-clipboard'
import {spaceSkey} from '@colibri-social/lib'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {ChainLink_Stroke2_Corner0_Rounded as LinkIcon} from '#/components/icons/ChainLink'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {Hashtag_Stroke2_Corner0_Rounded as HashIcon} from '#/components/icons/Hashtag'
import * as InlineMenu from '#/components/InlineMenu'
import {useRightClickMenu} from '#/components/Menu/useRightClickMenu'
import * as Toast from '#/components/Toast'
import {useColibriRuntime} from '../runtime/provider'
import {markAsRead} from '../state/markRead'
import {HoverPressable as Pressable} from './HoverPressable'

export function ChannelButton({
  space,
  channelRef,
  children,
  style,
}: Pick<React.ComponentProps<typeof Pressable>, 'children' | 'style'> & {
  space: string
  channelRef: string
}) {
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const {anchor, props} = useRightClickMenu()
  const {runtime} = useColibriRuntime()
  const channel = spaceSkey(channelRef)
  if (!channel) return null
  const open = () => navigation.navigate('ColibriChannel', {space, channel})
  const copy = async () => {
    await Clipboard.setStringAsync(
      `${window.location.origin}/chat/${space}/${channel}`,
    )
    Toast.show(l`Copied to clipboard`)
  }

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
            <InlineMenu.Item label={l`Open channel`} onPress={open}>
              <InlineMenu.ItemIcon icon={HashIcon} />
              <InlineMenu.ItemText>{l`Open channel`}</InlineMenu.ItemText>
            </InlineMenu.Item>
            <InlineMenu.Item
              label={l`Copy channel link`}
              onPress={() => void copy()}>
              <InlineMenu.ItemIcon icon={LinkIcon} />
              <InlineMenu.ItemText>{l`Copy channel link`}</InlineMenu.ItemText>
            </InlineMenu.Item>
          </InlineMenu.Outer>
        </InlineMenu.Root>
      ) : null}
    </>
  )
}
