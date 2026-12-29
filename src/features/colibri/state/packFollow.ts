import {useLingui} from '@lingui/react/macro'
import {useMutation, useQueryClient} from '@tanstack/react-query'

import * as Toast from '#/components/Toast'
import {useColibriRuntime} from '../runtime/provider'
import {colibriKeys} from './keys'
import {useColibriEmojiLibraryQuery} from './queries'

/**
 * Following a pack puts its emoji in the viewer's pickers without copying
 * them. Colibri stores the follow, so it takes an account connected to it.
 */
export function usePackFollow(packUri: string | undefined) {
  const {t: l} = useLingui()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const library = useColibriEmojiLibraryQuery().data
  const follow = library?.follows.find(entry => entry.subject === packUri)

  const {mutate, isPending} = useMutation({
    /** Takes the follow to undo, since it's gone once the list has refreshed. */
    mutationFn: async (followed: string | undefined) => {
      if (!runtime || !packUri) return
      if (followed) await runtime.client.emoji.unfollow({rkey: followed})
      else await runtime.client.emoji.follow({subject: packUri})
      await queryClient.invalidateQueries({
        queryKey: colibriKeys.emojiLibrary(),
      })
    },
    onSuccess: (_, followed) => {
      Toast.show(
        followed
          ? l`Unfollowed this pack.`
          : l`Following. Its emoji are now in your emoji picker.`,
      )
    },
    onError: (_, followed) => {
      Toast.show(
        followed
          ? l`Could not unfollow this pack`
          : l`Could not follow this pack`,
        {type: 'error'},
      )
    },
  })

  return {
    canFollow: !!runtime && !!library,
    isFollowing: !!follow,
    isPending,
    toggle: () => mutate(follow?.rkey),
  }
}
