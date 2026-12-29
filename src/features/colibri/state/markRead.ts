import {spaceSkey} from '@colibri-social/lib'
import {placementOf} from '@colibri-social/sdk'

import {type ColibriRuntime} from '../runtime/createColibriRuntime'

/**
 * Moves a channel's read cursor to the newest message the user has seen, or
 * to an explicit message. Positions only move forward in ReadCursorWriter.
 */
export function createMarkRead(runtime: ColibriRuntime) {
  return (community: string, channel: string, rkey?: string): boolean => {
    const index = runtime.client.messages.index
    const message = rkey ? index.get(channel, rkey) : undefined
    const placement = message
      ? placementOf(message)
      : (rkey ?? index.latest(channel))
    const channelKey = spaceSkey(channel)
    if (!placement || !channelKey) return false
    return runtime.readCursors.record(community, channelKey, placement)
  }
}
