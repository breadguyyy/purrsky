import {useEffect, useMemo, useSyncExternalStore} from 'react'

import {useColibriRuntime} from '../runtime/provider'
import {type ColibriChannelFeedState} from './channelFeed'
import {feedCacheFor} from './feedCache'

const noopSubscribe = () => () => {}
const emptyState: ColibriChannelFeedState = {
  messages: [],
  cursor: undefined,
  forwardCursor: undefined,
  hasNewer: false,
  loading: false,
  loadingOlder: false,
  loadingNewer: false,
  error: undefined,
  outbox: [],
}
const emptySnapshot = () => emptyState

/**
 * The messages of a channel. The feed outlives the screen, so coming back to a
 * recent channel shows it without loading.
 */
export function useColibriChannelFeed(
  channel: string | undefined,
  community: string | undefined,
) {
  const {runtime} = useColibriRuntime()
  // The effect below has to run once per feed, not once per render.
  const feed = useMemo(() => {
    if (!runtime || !channel || !community) return null
    return feedCacheFor(runtime).get(community, channel)
  }, [runtime, community, channel])

  useEffect(() => {
    if (!runtime || !feed) return
    return feedCacheFor(runtime).retain(feed)
  }, [runtime, feed])

  const state = useSyncExternalStore(
    feed?.subscribe ?? noopSubscribe,
    feed?.getSnapshot ?? emptySnapshot,
  )
  return {feed, state}
}
