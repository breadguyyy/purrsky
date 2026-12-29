export type ProfileAnchor = {
  x: number
  y: number
  width: number
  height: number
}

function rectFromElement(element: unknown): ProfileAnchor | undefined {
  if (
    !element ||
    typeof element !== 'object' ||
    typeof (element as HTMLElement).getBoundingClientRect !== 'function'
  ) {
    return undefined
  }
  const rect = (element as HTMLElement).getBoundingClientRect()
  if (!rect.width && !rect.height) return undefined
  return {x: rect.left, y: rect.top, width: rect.width, height: rect.height}
}

/**
 * Reads the screen position of the element that opened a profile popover. React
 * Native Web exposes the DOM node as `currentTarget` on press events; native
 * events fall back to the pointer coordinates when no element is available.
 */
export function profileAnchorFromEvent(event?: unknown): ProfileAnchor | undefined {
  if (!event || typeof event !== 'object') return undefined
  const value = event as {
    currentTarget?: unknown
    target?: unknown
    nativeEvent?: {
      pageX?: number
      pageY?: number
      target?: unknown
    }
  }
  return (
    rectFromElement(value.currentTarget) ??
    rectFromElement(value.nativeEvent?.target) ??
    rectFromElement(value.target) ??
    (typeof value.nativeEvent?.pageX === 'number' &&
    typeof value.nativeEvent?.pageY === 'number'
      ? {
          x: value.nativeEvent.pageX,
          y: value.nativeEvent.pageY,
          width: 0,
          height: 0,
        }
      : undefined)
  )
}
