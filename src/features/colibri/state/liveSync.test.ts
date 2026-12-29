import {type LiveEvent} from '@colibri-social/sdk'
import {QueryClient} from '@tanstack/react-query'

import {colibriKeys} from './keys'
import {mountLiveSync} from './liveSync'
import {colibriLocalStore} from './localStore'

it('refreshes mention counts for mentions but not ordinary messages', () => {
  const queryClient = new QueryClient()
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries')
  let onLive!: (event: LiveEvent) => void
  const stop = () => {}
  const runtime = {
    did: 'did:plc:viewer',
    client: {
      live: {
        subscribe: (listener: (event: LiveEvent) => void) => {
          onLive = listener
          return stop
        },
        on: () => stop,
      },
      on: () => stop,
    },
    readCursors: {flush: () => Promise.resolve()},
  }
  queryClient.setQueryData(colibriKeys.unreadCount(), 0)
  colibriLocalStore.setViewingChannel(undefined)
  const dispose = mountLiveSync(runtime as never, queryClient)
  const notification = {
    community: 'did:plc:space',
    channel: 'at:space/did:plc:space/social.colibri.beta.channel.text/3text',
  }
  try {
    onLive({
      $type: 'notificationEvent',
      notification: {...notification, id: 'ordinary', kind: 'message'},
    } as unknown as LiveEvent)
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: ['colibriUnreadChannels'],
    })

    onLive({
      $type: 'notificationEvent',
      notification: {...notification, id: 'mention', kind: 'mention'},
    } as unknown as LiveEvent)
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['colibriUnreadChannels'],
    })
  } finally {
    dispose()
    queryClient.clear()
    invalidate.mockRestore()
  }
})
