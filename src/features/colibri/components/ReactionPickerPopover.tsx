import {type ReactNode, useEffect} from 'react'
import {Pressable as RNPressable, StyleSheet, useWindowDimensions, View} from 'react-native'

import {atoms as a, useTheme, web} from '#/alf'
import {Portal} from '#/components/Portal'

export type ReactionAnchor = {
  x: number
  y: number
  width: number
  height: number
}

const PANEL_WIDTH = 300
const PANEL_HEIGHT = 350
const MARGIN = 8

/**
 * A floating emoji picker docked to the reaction button that opened it.
 */
export function ReactionPickerPopover({
  anchor,
  onClose,
  children,
}: {
  anchor: ReactionAnchor
  onClose: () => void
  children: ReactNode
}) {
  const t = useTheme()
  const {width, height} = useWindowDimensions()

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const left = Math.min(
    Math.max(MARGIN, anchor.x + anchor.width / 2 - PANEL_WIDTH / 2),
    Math.max(MARGIN, width - PANEL_WIDTH - MARGIN),
  )
  const placeAbove = anchor.y > PANEL_HEIGHT + MARGIN

  return (
    <Portal>
      <RNPressable
        accessible={false}
        onPress={onClose}
        style={[
          StyleSheet.absoluteFill,
          web(a.fixed),
          {zIndex: 40},
        ]}
      />
      <View
        style={[
          a.rounded_lg,
          a.overflow_hidden,
          a.zoom_fade_in,
          {
            position: 'absolute',
            left,
            width: PANEL_WIDTH,
            maxHeight: Math.min(PANEL_HEIGHT, height - MARGIN * 2),
            zIndex: 41,
            borderWidth: 1,
          },
          placeAbove
            ? {bottom: height - anchor.y + MARGIN}
            : {top: anchor.y + anchor.height + MARGIN},
          web({position: 'fixed'}),
          t.atoms.bg,
          t.atoms.border_contrast_low,
          web({boxShadow: '0 12px 36px rgba(0,0,0,0.35)'}),
        ]}>
        {children}
      </View>
    </Portal>
  )
}
