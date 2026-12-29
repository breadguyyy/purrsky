import {
  startTransition,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {useA11y} from '#/state/a11y'
import {type MessageScrollerProps, type MessageScrollerRef} from './types'

export type {MessageScrollerRef} from './types'

/** Enough to fill a tall window. The rest follows without blocking input. */
const FIRST_ROWS = 20
const AWAY_PX = 600
/** Scroll positions can be a fraction of a pixel short of the end. */
const AT_END_PX = 2
const LOAD_AHEAD = '800px 0px 0px 0px'

/** Safari doesn't keep the view in place when something above it grows. */
const KEEPS_PLACE =
  typeof CSS !== 'undefined' && CSS.supports('overflow-anchor', 'auto')

const SCROLLER_STYLE: React.CSSProperties = {
  flex: 1,
  minHeight: 0,
  overflowX: 'hidden',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  // Hovered rows should stack above their neighbors, not the jump button.
  isolation: 'isolate',
}

/** Rows sit at the bottom while there are too few to fill the list. */
const CONTENT_STYLE: React.CSSProperties = {
  minHeight: '100%',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'flex-end',
}

const ROW_STYLE: React.CSSProperties = {flexShrink: 0}

/**
 * Older rows are added right below this, so it must not be what the browser
 * keeps in place.
 */
const START_STYLE: React.CSSProperties = {flexShrink: 0, overflowAnchor: 'none'}

function distanceToEnd(node: HTMLElement) {
  return node.scrollHeight - node.clientHeight - node.scrollTop
}

/**
 * A list that starts at its end and stays there as rows arrive.
 *
 * It is an ordinary scroller, kept at the end by hand. The shortcuts for that
 * both break the browser's own scrolling: flipping the element, as React
 * Native Web's inverted lists do, turns it around, and a reversed column gives
 * negative scroll positions, for which Firefox has no middle-click scrolling.
 */
export function MessageScroller<Row extends {key: string}>({
  ref,
  rows,
  renderRow,
  header,
  footer,
  empty,
  onNearStart,
  onAwayFromEnd,
}: MessageScrollerProps<Row>) {
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const start = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const away = useRef(false)
  const wantedKey = useRef<string | undefined>(undefined)
  /** The first row in view, and how far down the view it was. */
  const anchor = useRef<{row: HTMLElement; top: number} | undefined>(undefined)
  const {reduceMotionEnabled} = useA11y()
  const [showAll, setShowAll] = useState(false)
  const nearStart = useNonReactiveCallback(onNearStart)
  const behavior = reduceMotionEnabled ? 'auto' : 'smooth'

  useEffect(() => {
    startTransition(() => setShowAll(true))
  }, [])

  const rememberPlace = () => {
    const node = scroller.current
    if (!node || !content.current) return
    const {top} = node.getBoundingClientRect()
    anchor.current = undefined
    for (const row of content.current.children) {
      if (!(row instanceof HTMLElement) || !row.dataset.row) continue
      const box = row.getBoundingClientRect()
      if (box.bottom <= top) continue
      anchor.current = {row, top: box.top - top}
      return
    }
  }

  const goToWantedRow = () => {
    const node = scroller.current
    if (!node || !wantedKey.current) return
    const row = node.querySelector(
      `[data-row="${CSS.escape(wantedKey.current)}"]`,
    )
    if (!row) return
    wantedKey.current = undefined
    atEnd.current = false
    const target = row.getBoundingClientRect()
    const view = node.getBoundingClientRect()
    node.scrollBy({
      top: target.top - view.top - (view.height - target.height) / 2,
      behavior,
    })
  }

  const keepPlace = useNonReactiveCallback(() => {
    const node = scroller.current
    if (!node) return
    if (atEnd.current) {
      node.scrollTop = node.scrollHeight
      return
    }
    // No browser keeps the view in place while it is at the very start.
    if (KEEPS_PLACE && node.scrollTop >= 1) return
    const place = anchor.current
    if (!place?.row.isConnected) return
    const top =
      place.row.getBoundingClientRect().top - node.getBoundingClientRect().top
    if (Math.abs(top - place.top) >= 1) node.scrollTop += top - place.top
  })

  useLayoutEffect(() => {
    keepPlace()
    // A row can be asked for before it has been loaded or mounted.
    goToWantedRow()
  })

  // Images load, and the message box grows, without this rendering again.
  useEffect(() => {
    if (!scroller.current || !content.current) return
    const observer = new ResizeObserver(keepPlace)
    observer.observe(scroller.current)
    observer.observe(content.current)
    return () => observer.disconnect()
  }, [keepPlace])

  useImperativeHandle(ref, (): MessageScrollerRef => ({
    scrollToKey: key => {
      wantedKey.current = key
      goToWantedRow()
    },
    scrollToEnd: animated => {
      const node = scroller.current
      if (!node) return
      // The end moves as images load, and a long animation would miss it.
      const smooth = animated && distanceToEnd(node) < node.clientHeight * 2
      if (!smooth) atEnd.current = true
      node.scrollTo({
        top: node.scrollHeight,
        behavior: smooth ? behavior : 'auto',
      })
    },
    holdPosition: () => {
      rememberPlace()
      atEnd.current = false
    },
  }))

  useEffect(() => {
    const node = start.current
    if (!node || !showAll) return
    // Observing again after each page keeps going while it is still in view.
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) nearStart()
      },
      {root: scroller.current, rootMargin: LOAD_AHEAD},
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [showAll, rows.length, nearStart])

  return (
    <div
      ref={scroller}
      style={SCROLLER_STYLE}
      onScroll={event => {
        const node = event.currentTarget
        const distance = distanceToEnd(node)
        atEnd.current = distance <= AT_END_PX
        if (!KEEPS_PLACE || node.scrollTop < 1) rememberPlace()
        const next = distance > AWAY_PX
        if (next === away.current) return
        away.current = next
        onAwayFromEnd(next)
      }}>
      <div ref={content} style={CONTENT_STYLE}>
        <div ref={start} style={START_STYLE}>
          {header}
        </div>
        {(showAll ? rows : rows.slice(0, FIRST_ROWS))
          .map(row => (
            <div key={row.key} data-row={row.key} style={ROW_STYLE}>
              {renderRow(row)}
            </div>
          ))
          .reverse()}
        {rows.length ? null : empty}
        {footer}
      </div>
    </div>
  )
}
