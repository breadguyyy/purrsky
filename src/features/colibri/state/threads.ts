import {
  type ChannelView,
  type CommunityView,
  type MessageView,
} from '@colibri-social/sdk'
import {useMutation, useQueryClient} from '@tanstack/react-query'

import {useColibriRuntime} from '../runtime/provider'
import {asColibriDid, asColibriSpaceRef} from './ids'
import {colibriKeys} from './keys'

export function canStartThread(community: CommunityView, channel: ChannelView) {
  const viewer = community.viewer
  return (
    channel.type === 'social.colibri.beta.channel.text' &&
    channel.viewer.canRead &&
    !!viewer &&
    (!!viewer.isOwner ||
      (channel.viewer.permissions ?? viewer.permissions ?? []).includes(
        'thread.create',
      ))
  )
}

export function useCreateColibriThreadMutation() {
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      space,
      channel,
      name,
      anchor,
    }: {
      space: string
      channel: string
      name: string
      anchor?: MessageView
    }) => {
      if (!runtime) throw new Error('Colibri is not connected')
      const ref = asColibriSpaceRef(channel)
      return runtime.client.spaces.threads.create({
        community: asColibriDid(space),
        channel: ref,
        name,
        anchor: anchor
          ? {
              space: ref,
              did: asColibriDid(anchor.author.did),
              rkey: anchor.rkey,
            }
          : undefined,
      })
    },
    onSuccess: (_, {space, channel}) => {
      void queryClient.invalidateQueries({
        queryKey: colibriKeys.threads(channel),
      })
      void queryClient.invalidateQueries({
        queryKey: colibriKeys.spaceThreads(space),
      })
    },
  })
}
