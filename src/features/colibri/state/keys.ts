import {createQueryKey} from '#/state/queries/util'

/**
 * Query keys for Colibri data. Roots match their hooks so invalidating a
 * single root reaches every parameterization.
 */
export const colibriKeys = {
  communities: () => createQueryKey('colibriCommunities', {}),
  spaceLayout: (space: string) => createQueryKey('colibriSpaceLayout', {space}),
  members: (space: string, cursor?: string) =>
    createQueryKey('colibriMembers', {space, cursor: cursor ?? ''}),
  threads: (channel: string) => createQueryKey('colibriThreads', {channel}),
  spaceThreads: (space: string) =>
    createQueryKey('colibriSpaceThreads', {space}),
  thread: (thread: string) => createQueryKey('colibriThread', {thread}),
  notifications: () => createQueryKey('colibriNotifications', {}),
  unreadCount: () => createQueryKey('colibriUnreadCount', {}),
  unreadChannels: (spaces: string[]) =>
    createQueryKey('colibriUnreadChannels', {spaces}),
  preferences: () => createQueryKey('colibriPreferences', {}),
  emojiLibrary: () => createQueryKey('colibriEmojiLibrary', {}),
  emojiCatalog: (owner: string) =>
    createQueryKey('colibriEmojiCatalog', {owner}),
  gifCategories: () => createQueryKey('colibriGifCategories', {}),
  gifTrending: (cursor?: string) =>
    createQueryKey('colibriGifTrending', {cursor: cursor ?? ''}),
  gifSearch: (q: string, cursor?: string) =>
    createQueryKey('colibriGifSearch', {q, cursor: cursor ?? ''}),
  invites: (space: string) => createQueryKey('colibriInvites', {space}),
  bridges: (space: string) => createQueryKey('colibriBridges', {space}),
  applications: (space: string, includeDismissed: boolean) =>
    createQueryKey('colibriApplications', {space, includeDismissed}),
  bans: (space: string) => createQueryKey('colibriBans', {space}),
  moderationLog: (space: string, cursor?: string) =>
    createQueryKey('colibriModerationLog', {
      space,
      cursor: cursor ?? '',
    }),
  profile: (actor: string) => createQueryKey('colibriProfile', {actor}),
  viewer: () => createQueryKey('colibriViewer', {}),
  server: () => createQueryKey('colibriServer', {}),
}
