import {asSpaceRef, colibri, spaceSkey} from '@colibri-social/lib'
import {placementOf} from '@colibri-social/sdk'

import {createLimit} from '#/lib/async/limit'
import {type ColibriRuntime} from '../runtime/createColibriRuntime'
import {colibriEventBus} from './liveSync'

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

/** Mark a channel, or every unread channel in a Space, without opening a feed. */
export async function markAsRead(
  runtime: ColibriRuntime,
  community: string,
  channel?: string,
) {
  const {messages} = runtime.client
  const markChannel = async (ref: string) => {
    const key = spaceSkey(ref)
    if (!key) return
    // Summaries only have record keys. Moved messages have a different placement.
    const before = messages.index.latest(ref)
    const {items} = await messages.list({channel: asSpaceRef(ref), limit: 1})
    const newest = items[0]
    if (newest) {
      runtime.readCursors.record(community, key, placementOf(newest))
    }
    // A newer live message may have arrived while the request was in flight.
    const latest = messages.index.latest(ref)
    if (latest && latest !== before && latest !== newest?.rkey) return
    colibriEventBus.emit({type: 'read', channel: ref})
  }

  if (channel) return markChannel(channel)

  const {statuses} = await runtime.client.transport.query(
    colibri.channel.listUnreadStatus.main,
    {params: {community, limit: 100}},
  )
  const targets = statuses
    .filter(status => status.hasUnread || status.unreadMentions)
    .map(status => status.channel)

  // Unread status is capped and has no cursor. Summaries cover the rest.
  if (statuses.length === 100) {
    const listed = new Set(statuses.map(status => status.channel))
    const {summaries} = await runtime.client.transport.query(
      colibri.channel.listSummaries.main,
      {params: {community}},
    )
    for (const summary of summaries) {
      if (!listed.has(summary.channel)) targets.push(summary.channel)
    }
  }

  const limit = createLimit(4)
  const results = await Promise.allSettled(
    targets.map(ref => limit(() => markChannel(ref))),
  )
  const failed = results.find(result => result.status === 'rejected')
  if (failed) throw failed.reason
}
