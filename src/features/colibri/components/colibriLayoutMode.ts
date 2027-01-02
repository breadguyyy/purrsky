export type ColibriLayoutMode = 'desktop' | 'standard' | 'dm' | 'room'

/**
 * Picks how ColibriLayout frames a route:
 * - `desktop`: wide web layout with sidebars and rails.
 * - `dm`: active direct-message thread (MessagesList manages its own keyboard
 *   sticky composer and bottom safe-area inset).
 * - `room`: Colibri text channel or thread (needs bottom-bar hiding and
 *   keyboard bottom padding on native).
 * - `standard`: other narrow/native Colibri routes that sit above the bottom bar.
 */
export function getColibriLayoutMode({
  routeName,
  conversation,
  isWeb,
  gtMobile,
}: {
  routeName: string
  conversation?: string
  isWeb: boolean
  gtMobile: boolean
}): ColibriLayoutMode {
  if (isWeb && gtMobile) {
    return 'desktop'
  }
  if (
    routeName === 'MessagesConversation' ||
    ((routeName === 'ColibriDirectMessages' || routeName === 'Messages') &&
      Boolean(conversation))
  ) {
    return 'dm'
  }
  if (routeName === 'ColibriChannel' || routeName === 'ColibriThread') {
    return 'room'
  }
  return 'standard'
}

/**
 * Computes bottom padding for a full-height Colibri room while the keyboard
 * animates. `react-native-keyboard-controller` reports negative keyboard height.
 */
export function computeKeyboardBottomPadding(
  keyboardHeight: number,
  bottomInset: number,
): number {
  'worklet'
  return Math.max(-keyboardHeight, bottomInset, 0)
}
