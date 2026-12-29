import {
  parseSpaceRecordUri,
  spaceAuthority,
  spaceSkey,
} from '@colibri-social/lib'

export type ColibriPushPayload = {
  colibri?: true
  channelUri: string
  threadUri?: string
  messageUri?: string
  type?: string
  deepLink?: string
}

/**
 * Builds the in-app route for a Colibri push payload. The payload has no
 * recipient DID; callers only route it for the active account.
 */
export function isColibriPushPayload(
  payload: unknown,
): payload is ColibriPushPayload {
  if (!payload || typeof payload !== 'object') return false
  if (!('channelUri' in payload)) return false
  const channelUri = payload.channelUri
  return (
    typeof channelUri === 'string' &&
    (channelUri.startsWith('at:space/') ||
      /^at:\/\/[^/]+\/space\//.test(channelUri))
  )
}

export function colibriNotificationPath(
  payload: Pick<
    ColibriPushPayload,
    'channelUri' | 'threadUri' | 'messageUri'
  >,
): string | undefined {
  const space = spaceAuthority(payload.channelUri)
  const channel = spaceSkey(payload.channelUri)
  if (!space || !channel) return undefined
  const thread = payload.threadUri ? spaceSkey(payload.threadUri) : undefined
  const message = payload.messageUri
    ? parseSpaceRecordUri(payload.messageUri)?.rkey
    : undefined
  const base = thread
    ? `/chat/${space}/${channel}/thread/${thread}`
    : `/chat/${space}/${channel}`
  return message ? `${base}?message=${encodeURIComponent(message)}` : base
}
