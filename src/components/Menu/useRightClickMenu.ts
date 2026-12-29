import {useState} from 'react'

import {IS_WEB} from '#/env'

export type MenuAnchor = {
  x: number
  y: number
  close: () => void
}

/** Spread props onto the row and pass anchor to the row's existing menu. */
export function useRightClickMenu(enabled = true) {
  const [anchor, setAnchor] = useState<MenuAnchor>()

  function onContextMenu(event: React.MouseEvent<HTMLElement>) {
    if (
      event.defaultPrevented ||
      event.shiftKey ||
      !event.currentTarget.contains(event.target as Node)
    ) {
      return
    }
    event.preventDefault()
    setAnchor({
      x: event.clientX,
      y: event.clientY,
      close: () => setAnchor(undefined),
    })
  }

  return {anchor, props: IS_WEB && enabled ? {onContextMenu} : undefined}
}
