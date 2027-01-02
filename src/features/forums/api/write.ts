import {type Client} from '@atproto/lex'
import {lexicons as spaceLexicons} from '@atproto/lex-space'
import {
  type NsidString,
  type RecordKeyString,
  type SpaceRefString,
} from '@atproto/syntax'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'

import {forumSpaceRef, forumVoteRkey} from '../url'

export type ForumVoteDirection = 'up' | 'down'

export const FORUM_POST_COLLECTION = 'at.redth.forum.post' as NsidString
export const FORUM_COMMENT_COLLECTION = 'at.redth.forum.comment' as NsidString
export const FORUM_VOTE_COLLECTION = 'at.redth.forum.vote' as NsidString

export class ForumSpacesUnavailableError extends Error {
  readonly reachable = false

  constructor(
    message = 'Your PDS does not support ATProto Spaces yet. You can still browse here and participate on the web.',
  ) {
    super(message)
    this.name = 'ForumSpacesUnavailableError'
  }
}

export function isSpacesUnsupportedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  if ('error' in error && error.error === 'MethodNotImplemented') return true
  if ('status' in error && (error.status === 404 || error.status === 501)) {
    return true
  }
  if ('cause' in error) return isSpacesUnsupportedError(error.cause)
  return false
}

export function isForumScopeError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  if ('status' in error && (error.status === 401 || error.status === 403)) {
    return true
  }
  const msg =
    'message' in error && typeof error.message === 'string'
      ? error.message
      : ''
  const code =
    'error' in error && typeof error.error === 'string' ? error.error : ''
  const combined = `${code} ${msg}`
  if (/scope|permission|Forbidden|InvalidToken|InsufficientScope/i.test(combined)) {
    return true
  }
  if ('cause' in error) return isForumScopeError(error.cause)
  return false
}

/**
 * Fetches the signed-in viewer's existing `at.redth.forum.vote` records in a
 * community space, returning a map of subject URI -> `'up' | 'down'`. Returns
 * `{}` on any failure so read views never break.
 */
export async function fetchViewerCommunityVotes(
  client: Client,
  communityDid: string,
): Promise<Record<string, ForumVoteDirection>> {
  try {
    const res = await client.call(
      spaceLexicons.com.atproto.space.listRecords.main,
      {
        space: forumSpaceRef(communityDid) as SpaceRefString,
        repo: client.assertDid,
        collection: FORUM_VOTE_COLLECTION,
        limit: 100,
      },
    )
    const out: Record<string, ForumVoteDirection> = {}
    const records = Array.isArray(res.records) ? res.records : []
    for (const rec of records) {
      const value = rec?.value as
        | {subject?: {uri?: string}; direction?: string}
        | undefined
      const subjectUri = value?.subject?.uri
      const direction = value?.direction
      if (subjectUri && (direction === 'up' || direction === 'down')) {
        out[subjectUri] = direction
      }
    }
    return out
  } catch {
    return {}
  }
}

export async function castForumVote(
  client: Client,
  input: {
    communityDid: string
    subjectUri: string
    subjectCid: string
    direction: ForumVoteDirection | null
  },
): Promise<void> {
  const rkey = forumVoteRkey(input.subjectUri)
  if (!rkey) {
    throw new Error('Invalid forum item URI for voting')
  }
  const space = forumSpaceRef(input.communityDid) as SpaceRefString

  try {
    if (input.direction === null) {
      await client.call(spaceLexicons.com.atproto.space.deleteRecord.main, {
        space,
        repo: client.assertDid,
        collection: FORUM_VOTE_COLLECTION,
        rkey: rkey as RecordKeyString,
      })
      return
    }
    await client.call(spaceLexicons.com.atproto.space.putRecord.main, {
      space,
      repo: client.assertDid,
      collection: FORUM_VOTE_COLLECTION,
      rkey: rkey as RecordKeyString,
      record: {
        $type: FORUM_VOTE_COLLECTION,
        subject: {uri: input.subjectUri, cid: input.subjectCid},
        direction: input.direction,
        createdAt: new Date().toISOString(),
      } as any,
    })
  } catch (err) {
    if (isSpacesUnsupportedError(err)) {
      throw new ForumSpacesUnavailableError()
    }
    throw err
  }
}

export async function createForumComment(
  client: Client,
  input: {
    communityDid: string
    rootUri: string
    rootCid: string
    parentUri: string
    parentCid: string
    text: string
  },
): Promise<{uri: string; cid: string}> {
  const space = forumSpaceRef(input.communityDid) as SpaceRefString
  const trimmed = input.text.trim()
  if (!trimmed) throw new Error('Comment text cannot be empty')
  const rt = new RichTextAPI({text: trimmed})
  rt.detectFacetsWithoutResolution()

  try {
    const res = await client.call(
      spaceLexicons.com.atproto.space.createRecord.main,
      {
        space,
        repo: client.assertDid,
        collection: FORUM_COMMENT_COLLECTION,
        record: {
          $type: FORUM_COMMENT_COLLECTION,
          text: rt.text,
          ...(rt.facets && rt.facets.length > 0 ? {facets: rt.facets} : {}),
          reply: {
            root: {uri: input.rootUri, cid: input.rootCid},
            parent: {uri: input.parentUri, cid: input.parentCid},
          },
          createdAt: new Date().toISOString(),
        } as any,
      },
    )
    return {uri: res.uri, cid: res.cid}
  } catch (err) {
    if (isSpacesUnsupportedError(err)) {
      throw new ForumSpacesUnavailableError()
    }
    throw err
  }
}

export async function createForumPost(
  client: Client,
  input: {
    communityDid: string
    title: string
    text?: string
    topic?: string
    linkUrl?: string
    article?: {
      articleUri: string
      articleCid: string
      uri: string
      title: string
      description?: string
    }
  },
): Promise<{uri: string; cid: string}> {
  const space = forumSpaceRef(input.communityDid) as SpaceRefString
  const title = input.title.trim()
  if (!title) throw new Error('Title is required')

  const trimmedText = input.text?.trim()
  let rt: RichTextAPI | undefined
  if (trimmedText) {
    rt = new RichTextAPI({text: trimmedText})
    rt.detectFacetsWithoutResolution()
  }

  let embed: Record<string, unknown> | undefined
  if (input.article) {
    embed = {
      $type: 'at.redth.forum.post#article',
      article: {uri: input.article.articleUri, cid: input.article.articleCid},
      uri: input.article.uri,
      title: input.article.title,
      ...(input.article.description
        ? {description: input.article.description}
        : {}),
    }
  } else if (input.linkUrl?.trim()) {
    embed = {
      $type: 'at.redth.forum.post#link',
      uri: input.linkUrl.trim(),
    }
  }

  try {
    const res = await client.call(
      spaceLexicons.com.atproto.space.createRecord.main,
      {
        space,
        repo: client.assertDid,
        collection: FORUM_POST_COLLECTION,
        record: {
          $type: FORUM_POST_COLLECTION,
          title,
          ...(rt?.text ? {text: rt.text} : {}),
          ...(rt?.facets && rt.facets.length > 0 ? {facets: rt.facets} : {}),
          ...(input.topic ? {topic: input.topic, topics: [input.topic]} : {}),
          ...(embed ? {embed} : {}),
          createdAt: new Date().toISOString(),
        } as any,
      },
    )
    return {uri: res.uri, cid: res.cid}
  } catch (err) {
    if (isSpacesUnsupportedError(err)) {
      throw new ForumSpacesUnavailableError()
    }
    throw err
  }
}
