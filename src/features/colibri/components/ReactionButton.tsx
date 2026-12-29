import {useEffect, useRef, useState} from 'react'
import {type StyleProp, type ViewStyle} from 'react-native'
import {type ReactionEmojiRef} from '@colibri-social/sdk'
import {type EmojiView} from '@colibri-social/sdk/emoji'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import * as EmojiPicker from '#/components/EmojiPicker'
import {EmojiArc_Stroke2_Corner0_Rounded as EmojiIcon} from '#/components/icons/Emoji'
import * as Menu from '#/components/Menu'
import {IS_WEB} from '#/env'
import {EmojiPickerPanel} from './EmojiPickerPanel'
import {HoverPressable as Pressable} from './HoverPressable'
import {
  type ReactionAnchor,
  ReactionPickerPopover,
} from './ReactionPickerPopover'

type ReactionButtonProps = {
  customEmojis: readonly EmojiView[]
  onReact: (emoji: string, customEmoji?: ReactionEmojiRef) => void
  onOpenChange?: (open: boolean) => void
  /** Styles the button while it is neither hovered nor open. */
  style?: StyleProp<ViewStyle>
}

const reactWithCustom =
  (onReact: ReactionButtonProps['onReact']) => (emoji: EmojiView) =>
    onReact(emoji.name, {uri: emoji.id as ReactionEmojiRef['uri']})

/** Opens the emoji picker to react to a message. */
export function ReactionButton(props: ReactionButtonProps) {
  const [opened, setOpened] = useState(false)
  if (!IS_WEB) return <NativeReactionButton {...props} />
  // The picker is costly to mount, and most messages never need one.
  if (opened) return <WebReactionButton {...props} />
  return <SmileyButton style={props.style} onPress={() => setOpened(true)} />
}

function SmileyButton({
  active = false,
  style,
  ref,
  ...props
}: {
  active?: boolean
  style?: StyleProp<ViewStyle>
  ref?: React.Ref<React.ComponentRef<typeof Pressable>>
} & Omit<React.ComponentProps<typeof Pressable>, 'style' | 'children'>) {
  const {t: l} = useLingui()
  const t = useTheme()
  return (
    <Pressable
      {...props}
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={l`Add reaction`}
      accessibilityHint=""
      style={({hovered, pressed}) => [
        a.align_center,
        a.justify_center,
        a.rounded_full,
        a.transition_all,
        {width: 28, height: 28},
        style,
        (active || hovered || pressed) && t.atoms.bg_contrast_50,
        {transform: [{scale: pressed ? 0.9 : hovered ? 1.08 : 1}]},
      ]}>
      <EmojiIcon width={18} style={t.atoms.text_contrast_medium} />
    </Pressable>
  )
}

/** Mounted by the first press, so it opens itself. */
function WebReactionButton({
  customEmojis,
  onReact,
  onOpenChange,
  style,
}: ReactionButtonProps) {
  const {t: l} = useLingui()
  const control = Menu.useMenuControl()
  const {open, isOpen} = control

  useEffect(() => open(), [open])

  useEffect(() => {
    if (!isOpen) return
    onOpenChange?.(true)
    return () => onOpenChange?.(false)
  }, [isOpen, onOpenChange])

  return (
    <EmojiPicker.Root
      control={control}
      preloadOnMount={false}
      onEmojiSelect={emoji => onReact(emoji.native)}>
      <EmojiPicker.Trigger label={l`Add reaction`}>
        {({props}) => (
          <SmileyButton {...props} active={!!isOpen} style={style} />
        )}
      </EmojiPicker.Trigger>
      <EmojiPicker.Picker
        keepOpenWhenShiftHeld={false}
        customTab={{
          label: l`Custom emoji`,
          renderPanel: close => (
            <EmojiPickerPanel
              showQuick={false}
              customEmojis={customEmojis}
              onSelectUnicode={emoji => {
                onReact(emoji)
                close()
              }}
              onSelectCustom={emoji => {
                reactWithCustom(onReact)(emoji)
                close()
              }}
            />
          ),
        }}
      />
    </EmojiPicker.Root>
  )
}

function NativeReactionButton({
  customEmojis,
  onReact,
  style,
}: ReactionButtonProps) {
  const button = useRef<React.ComponentRef<typeof Pressable>>(null)
  const [anchor, setAnchor] = useState<ReactionAnchor | undefined>()
  const close = () => setAnchor(undefined)

  return (
    <>
      <SmileyButton
        ref={button}
        active={!!anchor}
        style={style}
        onPress={() =>
          button.current?.measureInWindow((x, y, width, height) =>
            setAnchor({x, y, width, height}),
          )
        }
      />
      {anchor ? (
        <ReactionPickerPopover anchor={anchor} onClose={close}>
          <EmojiPickerPanel
            customEmojis={customEmojis}
            onSelectUnicode={emoji => {
              onReact(emoji)
              close()
            }}
            onSelectCustom={emoji => {
              reactWithCustom(onReact)(emoji)
              close()
            }}
          />
        </ReactionPickerPopover>
      ) : null}
    </>
  )
}
