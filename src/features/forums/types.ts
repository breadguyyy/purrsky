export type ForumSort = 'hot' | 'new' | 'top' | 'drama'
export type ForumCommentSort = 'best' | 'new' | 'top' | 'drama'

export type ForumCapabilities = {
  voting: 'updown' | 'up' | 'none'
  nestedComments: boolean
  topics: boolean
  sorts: readonly ForumSort[]
  commentSorts: readonly ForumCommentSort[]
  supportsCommunityDiscovery: boolean
  supportsCustomHost: boolean
  supportsAuthWrite: boolean
}

export type ForumAuthor = {
  did: string
  handle?: string
  displayName?: string
  avatar?: string
}

export type ForumCommunity = {
  providerId: string
  host: string
  did: string
  handle?: string
  name: string
  description?: string
  avatar?: string
  topics: string[]
  join?: 'open' | 'approval' | 'invite'
  nsfw?: boolean
  postCount?: number
  memberCount?: number
}

export type ForumImage = {
  thumb: string
  fullsize: string
  alt: string
  aspectRatio?: {width: number; height: number}
}

export type ForumEmbed =
  | {
      kind: 'link'
      uri: string
      title?: string
      description?: string
      thumb?: string
    }
  | {
      kind: 'images'
      images: ForumImage[]
    }
  | {
      kind: 'article'
      articleUri: string
      uri?: string
      title: string
      description?: string
      cover?: string
      publication?: {uri: string; name: string; icon?: string}
      author?: ForumAuthor
    }

export type ForumPost = {
  providerId: string
  host: string
  uri: string
  cid: string
  communityDid: string
  communityHandle?: string
  communityName: string
  communityAvatar?: string
  author: ForumAuthor
  title: string
  text?: string
  facets?: unknown[]
  topics: string[]
  embed?: ForumEmbed
  ups: number
  downs: number
  score: number
  commentCount: number
  createdAt: string
  pinned?: boolean
  nsfw?: boolean
  hasSelfLabels?: boolean
  webUrl?: string
}

export type ForumComment = {
  uri: string
  cid: string
  author: ForumAuthor
  text: string
  facets?: unknown[]
  embed?: Extract<ForumEmbed, {kind: 'images'}>
  ups: number
  downs: number
  score: number
  createdAt: string
  parentUri?: string
  rootUri?: string
  hasSelfLabels?: boolean
}

export type ForumCommentItem = {
  depth: number
  uri: string
  comment?: ForumComment
  missing?: {uri: string; reason?: 'removed' | 'deleted'}
}

export type ForumThread = {
  post: ForumPost
  community?: ForumCommunity
  comments: ForumCommentItem[]
  cursor?: string
}

export type ForumTarget =
  | {
      kind: 'community'
      providerId: string
      host: string
      community: string
    }
  | {
      kind: 'post'
      providerId: string
      host: string
      community: string
      author: string
      rkey: string
    }

export type ForumProvider = {
  id: string
  label: string
  defaultHost: string
  capabilities: ForumCapabilities
  matchesUrl(url: URL): ForumTarget | null
  buildWebUrl(target: ForumTarget): string | undefined
  listCommunities(opts?: {
    host?: string
    limit?: number
    cursor?: string
    nsfw?: boolean
    signal?: AbortSignal
  }): Promise<{communities: ForumCommunity[]; cursor?: string}>
  listPosts(opts: {
    host?: string
    communities?: string[]
    topic?: string
    sort?: ForumSort
    limit?: number
    cursor?: string
    nsfw?: boolean
    signal?: AbortSignal
  }): Promise<{
    posts: ForumPost[]
    community?: ForumCommunity
    cursor?: string
  }>
  getThread(opts: {
    host?: string
    postUri: string
    sort?: ForumCommentSort
    limit?: number
    cursor?: string
    signal?: AbortSignal
  }): Promise<ForumThread>
  resolvePostUri(opts: {
    host?: string
    community: string
    author: string
    rkey: string
    signal?: AbortSignal
  }): Promise<string>
}
