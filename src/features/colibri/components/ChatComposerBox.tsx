import {forwardRef, type ReactNode} from 'react'
import {
  type PressableProps,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {Loader} from '#/components/Loader'
import {HoverPressable as Pressable} from './HoverPressable'

type HoverState = {hovered: boolean; pressed: boolean}

/**
 * The input box and inline control row shared by Colibri channels and DMs.
 */
export function ChatComposerBox({
  focused = false,
  leading,
  onSend,
  sendLabel,
  sendDisabled = false,
  pending = false,
  sendIcon,
  children,
}: {
  focused?: boolean
  leading?: ReactNode
  onSend: () => void
  sendLabel: string
  sendDisabled?: boolean
  pending?: boolean
  sendIcon?: ReactNode
  children: ReactNode
}) {
  const t = useTheme()

  return (
    <View
      style={[
        a.rounded_lg,
        a.transition_color,
        t.atoms.bg_contrast_25,
        {
          borderWidth: 1,
          borderColor: focused
            ? t.palette.primary_500
            : t.atoms.border_contrast_low.borderColor,
        },
      ]}>
      {children}
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.justify_between,
          a.px_sm,
          a.pb_sm,
        ]}>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>{leading}</View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sendLabel}
          accessibilityHint=""
          disabled={sendDisabled || pending}
          onPress={onSend}
          style={({hovered, pressed}) => [
            a.align_center,
            a.justify_center,
            a.rounded_full,
            a.transition_all,
            {
              width: 34,
              height: 34,
              backgroundColor: t.palette.primary_500,
              opacity: sendDisabled || pending ? 0.6 : 1,
              transform: [{scale: pressed ? 0.9 : hovered ? 1.08 : 1}],
            },
          ]}>
          {pending ? <Loader size="sm" /> : sendIcon}
        </Pressable>
      </View>
    </View>
  )
}

export const ChatComposerIconButton = forwardRef<
  React.ComponentRef<typeof Pressable>,
  Omit<PressableProps, 'style' | 'children'> & {
    label: string
    active?: boolean
    style?: StyleProp<ViewStyle> | ((state: HoverState) => StyleProp<ViewStyle>)
    children: ReactNode
  }
>(function ChatComposerIconButton(
  {label, active = false, style, children, ...props},
  ref,
) {
  const t = useTheme()
  return (
    <Pressable
      {...props}
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint=""
      style={state => [
        a.align_center,
        a.justify_center,
        a.rounded_full,
        a.transition_all,
        {width: 30, height: 30},
        active || state.hovered || state.pressed
          ? t.atoms.bg_contrast_50
          : null,
        {
          opacity: props.disabled ? 0.5 : 1,
          transform: [
            {scale: state.pressed ? 0.9 : state.hovered ? 1.08 : 1},
          ],
        },
        typeof style === 'function' ? style(state) : style,
      ]}>
      {children}
    </Pressable>
  )
})
