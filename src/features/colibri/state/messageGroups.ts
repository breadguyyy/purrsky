import {type MessageView} from '@colibri-social/sdk'

const GROUP_WINDOW_MS = 5 * 60_000

/**
 * Whether a message carries on from the one before it, so it can be shown
 * without repeating who sent it.
 */
export function continuesGroup(
  message: MessageView,
  previous: MessageView | undefined,
): boolean {
  if (!previous || message.parent || message.forward) return false
  const {author} = message
  // A bridge can post for many people through one account.
  if (
    author.did !== previous.author.did ||
    author.bridge?.remoteId !== previous.author.bridge?.remoteId ||
    author.displayName !== previous.author.displayName
  ) {
    return false
  }
  const gap = Date.parse(message.createdAt) - Date.parse(previous.createdAt)
  return Math.abs(gap) < GROUP_WINDOW_MS
}
