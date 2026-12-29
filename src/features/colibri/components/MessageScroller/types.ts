export type MessageScrollerRef = {
  /** Centers a row, as soon as it is there. */
  scrollToKey: (key: string) => void
  scrollToEnd: (animated: boolean) => void
  /** Call before loading newer rows, so they don't pull the view along. */
  holdPosition: () => void
}

export type MessageScrollerProps<Row extends {key: string}> = {
  ref?: React.Ref<MessageScrollerRef>
  /** Newest first. */
  rows: Row[]
  renderRow: (row: Row) => React.ReactNode
  /** Shown past the oldest row. */
  header?: React.ReactNode
  /** Shown past the newest row. */
  footer?: React.ReactNode
  empty: React.ReactNode
  onNearStart: () => void
  /** Whether the newest rows are well out of view. */
  onAwayFromEnd: (away: boolean) => void
}
