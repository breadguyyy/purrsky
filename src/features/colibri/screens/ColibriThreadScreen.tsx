import {useEffect, useMemo, useState, useSyncExternalStore} from 'react'
import {TextInput, View} from 'react-native'
import {spaceSkey, threadSpaceRef} from '@colibri-social/lib'
import {type MessageView} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
  type NavigationProp,
} from '#/lib/routes/types'
import {atoms as a, useBreakpoints, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {ChevronLeft_Stroke2_Corner0_Rounded as BackIcon} from '#/components/icons/Chevron'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {confirmColibri} from '../components/confirm'
import {HoverPressable as Pressable} from '../components/HoverPressable'
import {MembersPanel} from '../components/MembersPanel'
import {MessageComposer} from '../components/MessageComposer'
import {MessageItem} from '../components/MessageItem'
import {MessageList} from '../components/MessageList'
import {
  type MessageHandlers,
  useMessageSurface,
} from '../components/messageSurface'
import {type ProfileAnchor} from '../components/profileAnchor'
import {ProfileSheet} from '../components/ProfileSheet'
import {ColibriAuthGate, useColibriRuntime} from '../runtime/provider'
import {asColibriSpaceRef} from '../state/ids'
import {
  type ColibriSpaceLayout,
  useColibriPreferencesQuery,
  useColibriSpaceLayoutQuery,
  useColibriThreadQuery,
} from '../state/queries'
import {useColibriViewingChannel} from '../state/readCursors'
import {useColibriChannelFeed} from '../state/useChannelFeed'
import {useIsViewing} from '../state/useIsViewing'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ColibriThread'>

export function ColibriThreadScreen({route}: Props) {
  return (
    <ColibriAuthGate>
      <ThreadView
        space={route.params.space}
        channelKey={route.params.channel}
        threadKey={route.params.thread}
        initialMessage={route.params.message}
      />
    </ColibriAuthGate>
  )
}

function ThreadView({
  space,
  channelKey,
  threadKey,
  initialMessage,
}: {
  space: string
  channelKey: string
  threadKey: string
  initialMessage?: string
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {gtTablet} = useBreakpoints()
  const navigation = useNavigation<NavigationProp>()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const layout = useColibriSpaceLayoutQuery(space)
  const threadRef = threadSpaceRef(space, threadKey)
  const thread = useColibriThreadQuery(threadRef)
  const {feed, state} = useColibriChannelFeed(threadRef, space)
  const viewing = useIsViewing()
  useColibriViewingChannel(viewing ? threadRef : undefined)
  const preferences = useColibriPreferencesQuery()
  const [replyTo, setReplyTo] = useState<MessageView | undefined>()
  const [editing, setEditing] = useState<MessageView | undefined>()
  const [profileTarget, setProfileTarget] = useState<
    {did: string; anchor?: ProfileAnchor} | undefined
  >()
  const [jumpToRkey, setJumpToRkey] = useState<string | undefined>()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [aroundLoaded, setAroundLoaded] = useState(false)

  useEffect(() => {
    if (thread.data?.name) setName(thread.data.name)
  }, [thread.data?.name])

  useEffect(() => {
    if (!feed || !initialMessage || aroundLoaded) return
    setAroundLoaded(true)
    void feed
      .loadAround(initialMessage)
      .then(() => setJumpToRkey(initialMessage))
  }, [feed, initialMessage, aroundLoaded])

  useEffect(() => {
    if (!feed || !viewing || !state.messages.length) return
    const newest = state.messages[0]
    if (newest) feed.markRead(newest.rkey)
  }, [feed, viewing, state.messages])

  const invalidate = async () => {
    await queryClient.invalidateQueries({queryKey: ['colibriThread']})
    await queryClient.invalidateQueries({queryKey: ['colibriThreads']})
  }

  const toggleFollow = async () => {
    if (!runtime || !threadRef || !thread.data) return
    try {
      await runtime.client.spaces.threads.follow({
        thread: asColibriSpaceRef(threadRef),
        follow: !thread.data.viewer.following,
      })
      await invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const saveName = async () => {
    if (!runtime || !threadRef || !name.trim()) return
    try {
      await runtime.client.spaces.threads.update({
        thread: asColibriSpaceRef(threadRef),
        name: name.trim(),
      })
      setRenaming(false)
      await invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const updateState = async (patch: {closed?: boolean; locked?: boolean}) => {
    if (!runtime || !threadRef) return
    try {
      await runtime.client.spaces.threads.update({
        thread: asColibriSpaceRef(threadRef),
        ...patch,
      })
      await invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const remove = async () => {
    if (!runtime || !threadRef) return
    const confirmed = await confirmColibri(
      l`Delete thread`,
      l`Delete this thread and its messages?`,
      l`Delete`,
    )
    if (!confirmed) return
    try {
      await runtime.client.spaces.threads.delete({
        thread: asColibriSpaceRef(threadRef),
      })
      await invalidate()
      navigation.navigate('ColibriChannel', {space, channel: channelKey})
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  if (!threadRef) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl]}>
        <Text>
          <Trans>Thread not found</Trans>
        </Text>
      </View>
    )
  }
  if (
    (thread.isLoading && !thread.data) ||
    (layout.isLoading && !layout.data)
  ) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }
  if (thread.isError || !thread.data) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl]}>
        <Text>
          {thread.error instanceof Error
            ? thread.error.message
            : l`Could not load this thread.`}
        </Text>
      </View>
    )
  }
  const view = thread.data
  if (!view.viewer.canRead) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl]}>
        <Text>
          <Trans>You do not have permission to read this thread.</Trans>
        </Text>
      </View>
    )
  }
  if (!feed) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }

  const blockedDids = new Set(
    preferences.data?.blocks.map(block => block.subject) ?? [],
  )
  const anchor = view.anchorMessage

  return (
    <View style={[a.flex_1, a.flex_row, t.atoms.bg]}>
      <View style={[a.flex_1]}>
        <View
          style={[
            a.p_md,
            a.gap_sm,
            {borderBottomWidth: 1},
            t.atoms.border_contrast_low,
          ]}>
          <View style={[a.flex_row, a.align_center, a.gap_sm]}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate('ColibriChannel', {
                  space,
                  channel: channelKey,
                })
              }>
              <BackIcon width={20} style={t.atoms.text} />
            </Pressable>
            {renaming ? (
              <View style={[a.flex_1, a.flex_row, a.gap_sm, a.align_center]}>
                <TextInput
                  accessibilityLabel="Text input field"
                  accessibilityHint=""
                  value={name}
                  onChangeText={setName}
                  style={[
                    a.flex_1,
                    a.p_xs,
                    a.rounded_sm,
                    t.atoms.bg_contrast_25,
                    t.atoms.text,
                  ]}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void saveName()}>
                  <Text style={[a.text_sm, {color: t.palette.primary_500}]}>
                    <Trans>Save</Trans>
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setRenaming(false)}>
                  <Text style={[a.text_sm]}>
                    <Trans>Cancel</Trans>
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={[a.flex_1]}>
                <Text
                  style={[a.font_bold, a.text_lg]}
                  numberOfLines={1}
                  title={view.name || l`Thread`}>
                  {view.name || l`Thread`}
                </Text>
                <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                  {l`${view.messageCount} messages`}
                  {view.closedAt ? l` · closed` : ''}
                  {view.locked ? l` · locked` : ''}
                  {view.private ? l` · private` : ''}
                </Text>
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => void toggleFollow()}
              style={[a.px_sm, a.py_xs, a.rounded_sm, t.atoms.bg_contrast_25]}>
              <Text style={[a.text_xs]}>
                {view.viewer.following ? l`Unfollow` : l`Follow`}
              </Text>
            </Pressable>
          </View>
          {error ? <Admonition type="error">{error}</Admonition> : null}
          <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
            {view.viewer.canEdit && !renaming ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setRenaming(true)}>
                <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                  <Trans>Rename</Trans>
                </Text>
              </Pressable>
            ) : null}
            {view.viewer.canClose ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void updateState({closed: !view.closedAt})}>
                <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                  {view.closedAt ? l`Reopen` : l`Close`}
                </Text>
              </Pressable>
            ) : null}
            {view.viewer.canLock ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void updateState({locked: !view.locked})}>
                <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                  {view.locked ? l`Unlock` : l`Lock`}
                </Text>
              </Pressable>
            ) : null}
            {view.viewer.canDelete ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void remove()}>
                <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
                  <Trans>Delete</Trans>
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        {anchor && 'text' in anchor ? (
          <View
            style={[
              {borderBottomWidth: 1},
              t.atoms.border_contrast_low,
              t.atoms.bg_contrast_25,
            ]}>
            <ThreadAnchor
              message={anchor}
              space={space}
              channelKey={channelKey}
              layout={layout.data}
              blocked={blockedDids.has(anchor.author.did)}
              onReply={message => {
                setEditing(undefined)
                setReplyTo(message)
              }}
              onEdit={message => {
                setReplyTo(undefined)
                setEditing(message)
              }}
              onOpenProfile={(did, anchor) => setProfileTarget({did, anchor})}
              onOpenChannel={key =>
                navigation.navigate('ColibriChannel', {space, channel: key})
              }
            />
          </View>
        ) : null}
        <MessageList
          key={`messages:${threadRef}`}
          feed={feed}
          state={state}
          layout={layout.data}
          community={space}
          channel={threadRef}
          blockedDids={blockedDids}
          jumpToRkey={jumpToRkey}
          onJumpHandled={() => setJumpToRkey(undefined)}
          readCursor={view.viewer.cursor}
          onReply={message => {
            setEditing(undefined)
            setReplyTo(message)
          }}
          onEdit={message => {
            setReplyTo(undefined)
            setEditing(message)
          }}
          onJump={rkey => {
            void (async () => {
              const present = state.messages.some(
                message => message.rkey === rkey,
              )
              if (!present) await feed.loadAround(rkey)
              setJumpToRkey(rkey)
            })()
          }}
          onOpenProfile={(did, anchor) => setProfileTarget({did, anchor})}
          onOpenChannel={key =>
            navigation.navigate('ColibriChannel', {space, channel: key})
          }
        />
        {view.viewer.canPost ? (
          <MessageComposer
            key={`composer:${threadRef}`}
            feed={feed}
            channel={threadRef}
            community={space}
            layout={layout.data}
            replyTo={replyTo}
            editing={editing}
            onCancelReply={() => setReplyTo(undefined)}
            onCancelEdit={() => setEditing(undefined)}
            onSent={() => {
              setReplyTo(undefined)
              setEditing(undefined)
            }}
          />
        ) : (
          <View style={[a.p_md, t.atoms.bg_contrast_25]}>
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {view.locked
                ? l`This thread is locked.`
                : view.closedAt
                  ? l`This thread is closed.`
                  : l`You cannot post in this thread.`}
            </Text>
          </View>
        )}
      </View>
      {gtTablet ? (
        <MembersPanel
          space={space}
          layout={layout.data}
          onOpenProfile={(did, anchor) => setProfileTarget({did, anchor})}
        />
      ) : null}
      {profileTarget ? (
        <ProfileSheet
          did={profileTarget.did}
          anchor={profileTarget.anchor}
          onClose={() => setProfileTarget(undefined)}
        />
      ) : null}
    </View>
  )
}

/** The message a thread was started from, shown above the thread. */
function ThreadAnchor({
  message,
  space,
  channelKey,
  layout,
  blocked,
  ...handlers
}: Omit<MessageHandlers, 'onJump'> & {
  message: MessageView
  space: string
  channelKey: string
  layout: ColibriSpaceLayout | undefined
  blocked: boolean
}) {
  const navigation = useNavigation<NavigationProp>()
  // It lives in the channel, so that is where reactions to it go.
  const {feed} = useColibriChannelFeed(message.channel, space)
  const messages = useMemo(() => [message], [message])
  if (!feed) return null
  return (
    <AnchorMessage
      {...handlers}
      message={message}
      blocked={blocked}
      feed={feed}
      community={space}
      channel={message.channel}
      layout={layout}
      messages={messages}
      onJump={rkey =>
        navigation.navigate('ColibriChannel', {
          space,
          channel: spaceSkey(message.channel) ?? channelKey,
          message: rkey,
        })
      }
    />
  )
}

function AnchorMessage({
  message,
  blocked,
  ...input
}: Parameters<typeof useMessageSurface>[0] & {
  message: MessageView
  blocked: boolean
}) {
  const surface = useMessageSurface(input)
  // The feed has reactions that came in after the thread was loaded.
  const current = useSyncExternalStore(
    input.feed.subscribe,
    input.feed.getSnapshot,
  ).messages.find(entry => entry.rkey === message.rkey)
  return (
    <MessageItem
      message={current ?? message}
      surface={surface}
      blocked={blocked}
    />
  )
}
