import {useImperativeHandle, useRef} from 'react'
import {FlatList} from 'react-native'

import {atoms as a} from '#/alf'
import {type MessageScrollerProps, type MessageScrollerRef} from './types'

export type {MessageScrollerRef} from './types'

const AWAY_PX = 600

/** A list that starts at its end and stays there as rows arrive. */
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
  const list = useRef<FlatList<Row>>(null)
  const away = useRef(false)

  useImperativeHandle(ref, (): MessageScrollerRef => ({
    scrollToKey: key => {
      const index = rows.findIndex(row => row.key === key)
      if (index < 0) return
      requestAnimationFrame(() =>
        list.current?.scrollToIndex({
          index,
          animated: true,
          viewPosition: 0.5,
        }),
      )
    },
    scrollToEnd: animated =>
      list.current?.scrollToOffset({offset: 0, animated}),
    holdPosition: () => {},
  }))

  return (
    <FlatList
      ref={list}
      inverted
      data={rows}
      keyExtractor={row => row.key}
      renderItem={({item}) => <>{renderRow(item)}</>}
      onEndReached={onNearStart}
      onEndReachedThreshold={0.5}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      onScroll={event => {
        const next = event.nativeEvent.contentOffset.y > AWAY_PX
        if (next === away.current) return
        away.current = next
        onAwayFromEnd(next)
      }}
      onScrollToIndexFailed={({index, averageItemLength}) => {
        // Rows that were never drawn have no position yet, so get close first.
        list.current?.scrollToOffset({
          offset: index * averageItemLength,
          animated: false,
        })
        setTimeout(() => {
          list.current?.scrollToIndex({
            index,
            animated: true,
            viewPosition: 0.5,
          })
        }, 100)
      }}
      maintainVisibleContentPosition={{minIndexForVisible: 0}}
      // The list is inverted, so its header is at the bottom.
      ListHeaderComponent={<>{footer}</>}
      ListFooterComponent={<>{header}</>}
      ListEmptyComponent={<>{empty}</>}
      style={[a.flex_1]}
    />
  )
}
