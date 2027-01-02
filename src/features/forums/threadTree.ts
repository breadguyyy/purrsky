import {type ForumCommentItem} from './types'

export type VisibleCommentRow = {
  item: ForumCommentItem
  collapsed: boolean
  hiddenDescendants: number
}

/**
 * Filters a flat reading-order comment list (where each entry carries `depth`)
 * according to the currently collapsed comment URIs. When a comment is
 * collapsed, all following items with a strictly greater depth are hidden and
 * tallied into `hiddenDescendants`.
 */
export function buildVisibleComments(
  items: readonly ForumCommentItem[],
  collapsedUris: ReadonlySet<string>,
): VisibleCommentRow[] {
  const rows: VisibleCommentRow[] = []
  let i = 0
  while (i < items.length) {
    const item = items[i]
    if (collapsedUris.has(item.uri)) {
      let j = i + 1
      while (j < items.length && items[j].depth > item.depth) {
        j += 1
      }
      rows.push({
        item,
        collapsed: true,
        hiddenDescendants: j - i - 1,
      })
      i = j
    } else {
      rows.push({
        item,
        collapsed: false,
        hiddenDescendants: 0,
      })
      i += 1
    }
  }
  return rows
}

export function formatCompactCount(count: number): string {
  const abs = Math.abs(count)
  const sign = count < 0 ? '-' : ''
  if (abs < 1000) return `${count}`
  if (abs < 1_000_000) {
    const value = abs / 1000
    const formatted = value >= 10 ? Math.round(value).toString() : value.toFixed(1).replace(/\.0$/, '')
    return `${sign}${formatted}k`
  }
  const value = abs / 1_000_000
  const formatted = value >= 10 ? Math.round(value).toString() : value.toFixed(1).replace(/\.0$/, '')
  return `${sign}${formatted}m`
}

export function formatForumScore(ups: number, downs: number): string {
  return formatCompactCount(ups - downs)
}
