import {useEffect, useState} from 'react'
import {View} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import {type MessageView, type ReactionEmojiRef} from '@colibri-social/sdk'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {ArrowShareRight_Stroke2_Corner2_Rounded as ForwardIcon} from '#/components/icons/ArrowShareRight'
import {ChainLink_Stroke2_Corner0_Rounded as LinkIcon} from '#/components/icons/ChainLink'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {Clipboard_Stroke2_Corner2_Rounded as CopyIcon} from '#/components/icons/Clipboard'
import {Threads as ThreadIcon} from '#/components/icons/community/Threads'
import {DotGrid3x1_Stroke2_Corner0_Rounded as EllipsisIcon} from '#/components/icons/DotGrid'
import {EditBig_Stroke2_Corner0_Rounded as EditIcon} from '#/components/icons/EditBig'
import {Eye_Stroke2_Corner0_Rounded as EyeIcon} from '#/components/icons/Eye'
import {EyeSlash_Stroke2_Corner0_Rounded as EyeSlashIcon} from '#/components/icons/EyeSlash'
import {Reply_Stroke2_Corner0_Rounded as ReplyIcon} from '#/components/icons/Reply'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import * as InlineMenu from '#/components/InlineMenu'
import {type MenuAnchor} from '#/components/Menu/useRightClickMenu'
import {IS_WEB} from '#/env'
import {HoverPressable as Pressable} from './HoverPressable'
import {type MessageSurface} from './messageSurface'
import {ReactionButton} from './ReactionButton'

/** The buttons that float over a message while it is pointed at. */
export function MessageActions({
  message,
  anchor,
  surface,
  own,
  previewsHidden,
  onReact,
  onForward,
  onToggleHidden,
  onTogglePreviews,
  onDelete,
  onOpenChange,
}: {
  message: MessageView
  anchor?: MenuAnchor
  surface: MessageSurface
  own: boolean
  previewsHidden: boolean
  onReact: (emoji: string, customEmoji?: ReactionEmojiRef) => void
  onForward: () => void
  onToggleHidden: () => void
  onTogglePreviews: () => void
  onDelete: () => void
  /** Called when a menu opens or closes. The buttons have to stay meanwhile. */
  onOpenChange: (open: boolean) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const control = InlineMenu.useMenuControl()
  const [pickerOpen, setPickerOpen] = useState(false)
  const {onCreateThread, onStartSelection} = surface
  const hidden = message.labels.some(label => label.val === 'hidden')
  const open = pickerOpen || !!control.isOpen || !!anchor

  useEffect(() => {
    if (!open) return
    onOpenChange(true)
    return () => onOpenChange(false)
  }, [open, onOpenChange])

  const copyLink = () =>
    Clipboard.setStringAsync(
      `https://colibri.social/chat/${surface.community}/${surface.channel}?message=${message.rkey}`,
    )

  return (
    <View
      style={[
        a.absolute,
        a.flex_row,
        a.align_center,
        a.gap_2xs,
        a.p_2xs,
        a.border,
        a.rounded_full,
        a.shadow_sm,
        t.atoms.bg,
        t.atoms.border_contrast_low,
        {top: IS_WEB ? -16 : 0, right: 12},
      ]}>
      <ReactionButton
        community={surface.community}
        onReact={onReact}
        onOpenChange={setPickerOpen}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={l`Reply`}
        accessibilityHint=""
        onPress={() => surface.onReply(message)}
        style={state => toolStyle(t, state)}>
        <ReplyIcon width={18} style={t.atoms.text_contrast_medium} />
      </Pressable>
      <InlineMenu.Root control={control} anchor={anchor}>
        <InlineMenu.Trigger label={l`Message actions`}>
          {({props}) => (
            <Pressable
              {...props}
              accessibilityHint=""
              style={state => toolStyle(t, state, !!control.isOpen)}>
              <EllipsisIcon width={18} style={t.atoms.text_contrast_medium} />
            </Pressable>
          )}
        </InlineMenu.Trigger>
        <InlineMenu.Outer
          onCloseAutoFocus={event => {
            // Reply and Edit move focus to the composer.
            if (
              document.activeElement &&
              document.activeElement !== document.body
            ) {
              event.preventDefault()
            }
          }}>
          <InlineMenu.Item
            label={l`Reply`}
            onPress={() => surface.onReply(message)}>
            <InlineMenu.ItemIcon icon={ReplyIcon} />
            <InlineMenu.ItemText>{l`Reply`}</InlineMenu.ItemText>
          </InlineMenu.Item>
          {own ? (
            <InlineMenu.Item
              label={l`Edit`}
              onPress={() => surface.onEdit(message)}>
              <InlineMenu.ItemIcon icon={EditIcon} />
              <InlineMenu.ItemText>{l`Edit`}</InlineMenu.ItemText>
            </InlineMenu.Item>
          ) : null}
          {message.text ? (
            <InlineMenu.Item
              label={l`Copy text`}
              onPress={() => void Clipboard.setStringAsync(message.text)}>
              <InlineMenu.ItemIcon icon={CopyIcon} />
              <InlineMenu.ItemText>{l`Copy text`}</InlineMenu.ItemText>
            </InlineMenu.Item>
          ) : null}
          <InlineMenu.Item label={l`Copy link`} onPress={() => void copyLink()}>
            <InlineMenu.ItemIcon icon={LinkIcon} />
            <InlineMenu.ItemText>{l`Copy link`}</InlineMenu.ItemText>
          </InlineMenu.Item>
          <InlineMenu.Item label={l`Forward`} onPress={onForward}>
            <InlineMenu.ItemIcon icon={ForwardIcon} />
            <InlineMenu.ItemText>{l`Forward`}</InlineMenu.ItemText>
          </InlineMenu.Item>
          {onCreateThread ? (
            <InlineMenu.Item
              label={l`Open thread`}
              onPress={() => onCreateThread(message)}>
              <InlineMenu.ItemIcon icon={ThreadIcon} />
              <InlineMenu.ItemText>{l`Open thread`}</InlineMenu.ItemText>
            </InlineMenu.Item>
          ) : null}
          {surface.canModerate && !own ? (
            <InlineMenu.Item
              label={hidden ? l`Unhide message` : l`Hide message`}
              onPress={onToggleHidden}>
              <InlineMenu.ItemIcon icon={hidden ? EyeIcon : EyeSlashIcon} />
              <InlineMenu.ItemText>
                {hidden ? l`Unhide message` : l`Hide message`}
              </InlineMenu.ItemText>
            </InlineMenu.Item>
          ) : null}
          {own && message.embeds?.length ? (
            <InlineMenu.Item
              label={previewsHidden ? l`Restore previews` : l`Hide previews`}
              onPress={onTogglePreviews}>
              <InlineMenu.ItemIcon
                icon={previewsHidden ? EyeIcon : EyeSlashIcon}
              />
              <InlineMenu.ItemText>
                {previewsHidden ? l`Restore previews` : l`Hide previews`}
              </InlineMenu.ItemText>
            </InlineMenu.Item>
          ) : null}
          {onStartSelection ? (
            <InlineMenu.Item
              label={l`Select messages`}
              onPress={() => onStartSelection(message)}>
              <InlineMenu.ItemIcon icon={CheckIcon} />
              <InlineMenu.ItemText>{l`Select messages`}</InlineMenu.ItemText>
            </InlineMenu.Item>
          ) : null}
          {own ? (
            <InlineMenu.Item label={l`Delete`} destructive onPress={onDelete}>
              <InlineMenu.ItemIcon icon={TrashIcon} />
              <InlineMenu.ItemText>{l`Delete`}</InlineMenu.ItemText>
            </InlineMenu.Item>
          ) : null}
        </InlineMenu.Outer>
      </InlineMenu.Root>
    </View>
  )
}

function toolStyle(
  t: ReturnType<typeof useTheme>,
  {hovered, pressed}: {hovered: boolean; pressed: boolean},
  active = false,
) {
  return [
    a.align_center,
    a.justify_center,
    a.rounded_full,
    a.transition_all,
    {width: 28, height: 28},
    (active || hovered || pressed) && t.atoms.bg_contrast_50,
    {transform: [{scale: pressed ? 0.9 : hovered ? 1.08 : 1}]},
  ]
}
