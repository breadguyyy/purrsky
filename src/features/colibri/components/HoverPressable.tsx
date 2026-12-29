import {forwardRef, useState} from 'react'
import {
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native'

import {atoms as a} from '#/alf'

type HoverState = {
  hovered: boolean
  pressed: boolean
}

type HoverPressableProps = Omit<PressableProps, 'style'> & {
  style?:
    | StyleProp<ViewStyle>
    | ((state: HoverState) => StyleProp<ViewStyle>)
}

/**
 * React Native Web's Pressable reports `hovered` to style callbacks at
 * runtime, but React Native's public types only include `pressed`. This keeps
 * the web hover state typed and falls back to pressed on native.
 */
export const HoverPressable = forwardRef<
  React.ComponentRef<typeof Pressable>,
  HoverPressableProps
>(function HoverPressable(
  {style, onHoverIn, onHoverOut, onPressIn, onPressOut, ...props},
  ref,
) {
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)
  const resolvedStyle =
    typeof style === 'function'
      ? style({hovered, pressed})
      : [
          style,
          a.transition_opacity,
          {opacity: pressed ? 0.72 : hovered ? 0.9 : 1},
        ]

  return (
    <Pressable
      {...props}
      ref={ref}
      style={resolvedStyle}
      onHoverIn={event => {
        setHovered(true)
        onHoverIn?.(event)
      }}
      onHoverOut={event => {
        setHovered(false)
        onHoverOut?.(event)
      }}
      onPressIn={event => {
        setPressed(true)
        onPressIn?.(event)
      }}
      onPressOut={event => {
        setPressed(false)
        onPressOut?.(event)
      }}
    />
  )
})
