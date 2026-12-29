import {useEffect, useState} from 'react'
import {TextInput, View} from 'react-native'
import {spaceSkey} from '@colibri-social/lib'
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
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {Group3_Stroke2_Corner0_Rounded as GroupIcon} from '#/components/icons/Group'
import {Hashtag_Stroke2_Corner0_Rounded as HashIcon} from '#/components/icons/Hashtag'
import {Inbox_Stroke2_Corner2_Rounded as InboxIcon} from '#/components/icons/Inbox'
import {Message_Stroke2_Corner0_Rounded as MessageIcon} from '#/components/icons/Message'
import {SpeakerVolumeFull_Stroke2_Corner0_Rounded as VoiceIcon} from '#/components/icons/Speaker'
import * as InlineMenu from '#/components/InlineMenu'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {HoverPressable as Pressable} from '../components/HoverPressable'
import {MembersPanel} from '../components/MembersPanel'
import {MessageComposer} from '../components/MessageComposer'
import {MessageList} from '../components/MessageList'
import {type ProfileAnchor} from '../components/profileAnchor'
import {ProfileSheet} from '../components/ProfileSheet'
import {ThreadsPanel} from '../components/ThreadsPanel'
import {VoiceChannelView} from '../components/VoiceChannelView'
import {ColibriAuthGate, useColibriRuntime} from '../runtime/provider'
import {asColibriDid, asColibriSpaceRef} from '../state/ids'
import {colibriKeys} from '../state/keys'
import {colibriLocalStore} from '../state/localStore'
import {
  useColibriPreferencesQuery,
  useColibriSpaceLayoutQuery,
  useColibriSpaceThreadsQuery,
} from '../state/queries'
import {useColibriViewingChannel} from '../state/readCursors'
import {useColibriChannelFeed} from '../state/useChannelFeed'
import {useIsViewing} from '../state/useIsViewing'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ColibriChannel'>

export function ColibriChannelScreen({route}: Props) {
  return (
    <ColibriAuthGate>
      <ChannelView
        space={route.params.space}
        channel={route.params.channel}
        initialMessage={route.params.message}
      />
    </ColibriAuthGate>
  )
}

function ChannelView({
  space,
  channel,
  initialMessage,
}: {
  space: string
  channel: string
  initialMessage?: string
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {gtTablet} = useBreakpoints()
  const navigation = useNavigation<NavigationProp>()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const layout = useColibriSpaceLayoutQuery(space)
  const channelView = layout.data?.channels.find(
    entry => spaceSkey(entry.space) === channel,
  )
  const channelRef = channelView?.space
  const isTextChannel =
    channelView?.type === 'social.colibri.beta.channel.text'
  const {feed, state} = useColibriChannelFeed(
    isTextChannel ? channelRef : undefined,
    space,
  )
  const viewing = useIsViewing()
  useColibriViewingChannel(viewing ? channelRef : undefined)
  const preferences = useColibriPreferencesQuery()
  const spaceThreads = useColibriSpaceThreadsQuery(space)
  const viewer = layout.data?.community.viewer
  const channelPermissions =
    channelView?.viewer.permissions ?? viewer?.permissions ?? []
  const canMoveMessages =
    !!viewer && (!!viewer.isOwner || channelPermissions.includes('thread.move'))
  const canCreateThread =
    !!viewer &&
    (!!viewer.isOwner || channelPermissions.includes('thread.create'))
  const [replyTo, setReplyTo] = useState<MessageView | undefined>()
  const [editing, setEditing] = useState<MessageView | undefined>()
  const [profileTarget, setProfileTarget] = useState<
    {did: string; anchor?: ProfileAnchor} | undefined
  >()
  const [jumpToRkey, setJumpToRkey] = useState<string | undefined>()
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [selectionMode, setSelectionMode] = useState(false)
  const [panel, setPanel] = useState<'threads' | 'members'>('members')
  const [threadAnchor, setThreadAnchor] = useState<MessageView | undefined>()
  const [newThreadForSelection, setNewThreadForSelection] = useState(false)
  const [threadName, setThreadName] = useState('')
  const [error, setError] = useState('')
  const [aroundLoaded, setAroundLoaded] = useState(false)

  // Switching channels keeps this screen, but not what was begun in the last.
  const place = `${space}/${channel}`
  const [currentPlace, setCurrentPlace] = useState(place)
  if (currentPlace !== place) {
    setCurrentPlace(place)
    setReplyTo(undefined)
    setEditing(undefined)
    setJumpToRkey(undefined)
    setSelectedKeys(new Set())
    setSelectionMode(false)
    setThreadAnchor(undefined)
    setNewThreadForSelection(false)
    setThreadName('')
    setError('')
    setAroundLoaded(false)
  }

  useEffect(() => {
    if (!channelRef) return
    if (isTextChannel) colibriLocalStore.rememberChannel(space, channel)
    colibriLocalStore.setSelectedSpace(space)
  }, [channelRef, isTextChannel, space, channel])

  useEffect(() => {
    if (!feed || !initialMessage || aroundLoaded) return
    setAroundLoaded(true)
    void feed.loadAround(initialMessage).then(() => {
      setJumpToRkey(initialMessage)
    })
  }, [feed, initialMessage, aroundLoaded])

  useEffect(() => {
    if (!feed || !viewing || !state.messages.length) return
    const newest = state.messages[0]
    if (newest) feed.markRead(newest.rkey)
  }, [feed, viewing, state.messages])

  const blockedDids = new Set(
    preferences.data?.blocks.map(block => block.subject) ?? [],
  )

  const toggleSelect = (rkey: string) => {
    setSelectedKeys(current => {
      const next = new Set(current)
      if (next.has(rkey)) next.delete(rkey)
      else next.add(rkey)
      return next
    })
  }

  const exitSelection = () => {
    setSelectionMode(false)
    setSelectedKeys(new Set())
    setNewThreadForSelection(false)
    setThreadAnchor(undefined)
    setThreadName('')
  }

  const startSelection = (message: MessageView) => {
    if (!canMoveMessages) return
    setSelectionMode(true)
    setSelectedKeys(new Set([message.rkey]))
    setNewThreadForSelection(false)
    setThreadAnchor(undefined)
    setThreadName('')
  }

  const jumpTo = async (rkey: string) => {
    if (!feed) return
    const present = state.messages.some(message => message.rkey === rkey)
    if (!present) await feed.loadAround(rkey)
    setJumpToRkey(rkey)
  }

  const createThread = async () => {
    if (!runtime || !channelRef || !threadAnchor || !canCreateThread) return
    try {
      const thread = await runtime.client.spaces.threads.create({
        community: asColibriDid(space),
        channel: asColibriSpaceRef(channelRef),
        name: threadName.trim() || l`Thread`,
        anchor: {
          space: asColibriSpaceRef(channelRef),
          did: asColibriDid(threadAnchor.author.did),
          rkey: threadAnchor.rkey,
        },
      })
      setThreadAnchor(undefined)
      setThreadName('')
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: colibriKeys.threads(channelRef),
        }),
        queryClient.invalidateQueries({
          queryKey: colibriKeys.spaceThreads(space),
        }),
      ])
      const key = spaceSkey(thread.space)
      if (key)
        navigation.navigate('ColibriThread', {space, channel, thread: key})
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const moveSelected = async (threadRef: string): Promise<boolean> => {
    if (
      !runtime ||
      !channelRef ||
      selectedKeys.size === 0 ||
      !canMoveMessages
    ) {
      return false
    }
    try {
      const subjects = state.messages
        .filter(message => selectedKeys.has(message.rkey))
        .map(message => ({
          did: asColibriDid(message.author.did),
          collection: 'social.colibri.beta.message',
          rkey: message.rkey,
        }))
      if (!subjects.length) return false
      await runtime.client.spaces.threads.moveMessages({
        source: asColibriSpaceRef(channelRef),
        destination: asColibriSpaceRef(threadRef),
        subjects,
      })
      exitSelection()
      setError('')
      await Promise.all([
        feed?.reload(),
        queryClient.invalidateQueries({
          queryKey: colibriKeys.spaceThreads(space),
        }),
        queryClient.invalidateQueries({
          queryKey: colibriKeys.threads(channelRef),
        }),
      ])
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return false
    }
  }

  const createThreadForSelection = async () => {
    if (
      !runtime ||
      !channelRef ||
      selectedKeys.size === 0 ||
      !canMoveMessages ||
      !canCreateThread
    ) {
      return
    }
    try {
      const thread = await runtime.client.spaces.threads.create({
        community: asColibriDid(space),
        channel: asColibriSpaceRef(channelRef),
        name: threadName.trim() || l`Thread`,
      })
      const key = spaceSkey(thread.space)
      const moved = await moveSelected(thread.space)
      if (!moved) return
      await queryClient.invalidateQueries({
        queryKey: colibriKeys.spaceThreads(space),
      })
      if (key)
        navigation.navigate('ColibriThread', {space, channel, thread: key})
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  if (layout.isLoading && !layout.data) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }
  if (layout.isError || !layout.data) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl]}>
        <Text style={[a.font_semi_bold]}>
          <Trans>Space unavailable</Trans>
        </Text>
        <Text style={[a.mt_sm]}>
          {layout.error instanceof Error
            ? layout.error.message
            : l`Could not load this Space.`}
        </Text>
      </View>
    )
  }
  if (!channelView) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl]}>
        <Text>
          <Trans>Channel not found</Trans>
        </Text>
      </View>
    )
  }
  if (!channelView.viewer.canRead) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl]}>
        <Text>
          <Trans>You do not have permission to read this channel.</Trans>
        </Text>
      </View>
    )
  }
  if (channelView.type === 'social.colibri.beta.channel.voice') {
    return (
      <VoiceChannelView
        space={space}
        channelView={channelView}
        layout={layout.data}
      />
    )
  }
  if (!feed || !channelRef) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }

  return (
    <View style={[a.flex_1, a.flex_row, t.atoms.bg]}>
      <View style={[a.flex_1]}>
        <View
          style={[
            a.flex_row,
            a.align_center,
            a.gap_sm,
            a.px_md,
            a.py_sm,
            {borderBottomWidth: 1},
            t.atoms.border_contrast_low,
          ]}>
          <View
            style={[a.align_center, a.justify_center, {width: 28, height: 28}]}>
            {channelView.type === 'social.colibri.beta.channel.voice' ? (
              <VoiceIcon width={20} style={t.atoms.text_contrast_medium} />
            ) : (
              <HashIcon width={20} style={t.atoms.text_contrast_medium} />
            )}
          </View>
          <View style={[a.flex_1]}>
            <Text style={[a.font_bold, a.text_lg]}>{channelView.name}</Text>
            {channelView.description ? (
              <Text
                numberOfLines={1}
                title={channelView.description}
                style={[a.text_xs, t.atoms.text_contrast_medium]}>
                {channelView.description}
              </Text>
            ) : null}
          </View>
          {canMoveMessages && !selectionMode ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={l`Select messages`}
              accessibilityHint=""
              onPress={() => {
                setSelectionMode(true)
                setSelectedKeys(new Set())
                setError('')
              }}
              style={({hovered, pressed}) => [
                a.align_center,
                a.justify_center,
                a.rounded_full,
                a.transition_all,
                {width: 32, height: 32},
                hovered || pressed
                  ? t.atoms.bg_contrast_50
                  : t.atoms.bg_contrast_25,
                {transform: [{scale: pressed ? 0.92 : hovered ? 1.08 : 1}]},
              ]}>
              <CheckIcon width={17} style={t.atoms.text} />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={l`Inbox`}
            accessibilityHint=""
            onPress={() => navigation.navigate('ColibriInbox', undefined)}
            style={({hovered, pressed}) => [
              a.align_center,
              a.justify_center,
              a.rounded_full,
              a.transition_all,
              {width: 32, height: 32},
              hovered || pressed
                ? t.atoms.bg_contrast_50
                : t.atoms.bg_contrast_25,
              {transform: [{scale: pressed ? 0.92 : hovered ? 1.08 : 1}]},
            ]}>
            <InboxIcon width={17} style={t.atoms.text} />
          </Pressable>
          {gtTablet ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={l`Threads`}
                accessibilityHint=""
                accessibilityState={{selected: panel === 'threads'}}
                onPress={() => setPanel('threads')}
                style={({hovered, pressed}) => [
                  a.align_center,
                  a.justify_center,
                  a.rounded_full,
                  a.transition_all,
                  {width: 32, height: 32},
                  panel === 'threads'
                    ? {backgroundColor: t.palette.primary_500}
                    : hovered || pressed
                      ? t.atoms.bg_contrast_50
                      : t.atoms.bg_contrast_25,
                  {transform: [{scale: pressed ? 0.92 : hovered ? 1.08 : 1}]},
                ]}>
                <MessageIcon
                  width={17}
                  style={
                    panel === 'threads'
                      ? {color: t.palette.white}
                      : t.atoms.text
                  }
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={l`Members`}
                accessibilityHint=""
                accessibilityState={{selected: panel === 'members'}}
                onPress={() => setPanel('members')}
                style={({hovered, pressed}) => [
                  a.align_center,
                  a.justify_center,
                  a.rounded_full,
                  a.transition_all,
                  {width: 32, height: 32},
                  panel === 'members'
                    ? {backgroundColor: t.palette.primary_500}
                    : hovered || pressed
                      ? t.atoms.bg_contrast_50
                      : t.atoms.bg_contrast_25,
                  {transform: [{scale: pressed ? 0.92 : hovered ? 1.08 : 1}]},
                ]}>
                <GroupIcon
                  width={17}
                  style={
                    panel === 'members'
                      ? {color: t.palette.white}
                      : t.atoms.text
                  }
                />
              </Pressable>
            </>
          ) : null}
        </View>
        {error ? (
          <View style={[a.p_md]}>
            <Admonition type="error">{error}</Admonition>
          </View>
        ) : null}
        {selectionMode ? (
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.gap_sm,
              a.px_md,
              a.py_sm,
              t.atoms.bg_contrast_25,
            ]}>
            <Text style={[a.text_sm, a.font_semi_bold]}>
              {selectedKeys.size > 0
                ? l`${selectedKeys.size} selected`
                : l`Click messages to select`}
            </Text>
            {canMoveMessages ? (
              <InlineMenu.Root>
                <InlineMenu.Trigger label={l`Move to thread`}>
                  {({props}) => (
                    <Pressable
                      {...props}
                      accessibilityHint=""
                      style={({hovered, pressed}) => [
                        a.px_sm,
                        a.py_xs,
                        a.rounded_sm,
                        a.transition_all,
                        hovered || pressed
                          ? t.atoms.bg_contrast_50
                          : t.atoms.bg_contrast_25,
                      ]}>
                      <Text style={[a.text_xs]}>
                        <Trans>Move to thread</Trans>
                      </Text>
                    </Pressable>
                  )}
                </InlineMenu.Trigger>
                <InlineMenu.Outer>
                  {(spaceThreads.data ?? []).map(thread => (
                    <InlineMenu.Item
                      key={thread.space}
                      label={thread.name || l`Thread`}
                      onPress={() => void moveSelected(thread.space)}>
                      <InlineMenu.ItemText>
                        {thread.name || l`Thread`}
                      </InlineMenu.ItemText>
                    </InlineMenu.Item>
                  ))}
                  {canCreateThread ? (
                    <InlineMenu.Item
                      label={l`New thread from selection`}
                      onPress={() => {
                        setNewThreadForSelection(true)
                        setThreadName('')
                      }}>
                      <InlineMenu.ItemText>
                        {l`New thread from selection`}
                      </InlineMenu.ItemText>
                    </InlineMenu.Item>
                  ) : null}
                  {!spaceThreads.data?.length && !canCreateThread ? (
                    <InlineMenu.Item
                      label={l`No threads in this Space`}
                      disabled
                      onPress={() => {}}>
                      <InlineMenu.ItemText>
                        {l`No threads in this Space`}
                      </InlineMenu.ItemText>
                    </InlineMenu.Item>
                  ) : null}
                </InlineMenu.Outer>
              </InlineMenu.Root>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={exitSelection}
              style={({hovered, pressed}) => [
                a.px_sm,
                a.py_xs,
                a.rounded_sm,
                a.transition_all,
                (hovered || pressed) && t.atoms.bg_contrast_50,
              ]}>
              <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                <Trans>Cancel</Trans>
              </Text>
            </Pressable>
          </View>
        ) : null}
        {threadAnchor || newThreadForSelection ? (
          <View
            style={[
              a.p_md,
              a.gap_sm,
              t.atoms.bg_contrast_25,
              {borderBottomWidth: 1},
              t.atoms.border_contrast_low,
            ]}>
            <Text style={[a.font_semi_bold]}>
              {threadAnchor ? (
                <Trans>Open a thread from this message</Trans>
              ) : (
                <Trans>New thread from selection</Trans>
              )}
            </Text>
            <TextInput
              accessibilityLabel="Text input field"
              accessibilityHint=""
              value={threadName}
              onChangeText={setThreadName}
              placeholder={l`Thread name`}
              placeholderTextColor={t.atoms.text_contrast_medium.color}
              style={[
                a.p_sm,
                a.rounded_sm,
                t.atoms.bg_contrast_50,
                t.atoms.text,
              ]}
            />
            <View style={[a.flex_row, a.gap_sm]}>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  threadAnchor
                    ? void createThread()
                    : void createThreadForSelection()
                }
                style={[
                  a.px_md,
                  a.py_sm,
                  a.rounded_sm,
                  {backgroundColor: t.palette.primary_500},
                ]}>
                <Text style={[a.font_semi_bold, {color: t.palette.white}]}>
                  <Trans>Create thread</Trans>
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (threadAnchor) setThreadAnchor(undefined)
                  else setNewThreadForSelection(false)
                  setThreadName('')
                }}
                style={[
                  a.px_md,
                  a.py_sm,
                  a.rounded_sm,
                  t.atoms.bg_contrast_50,
                ]}>
                <Text>
                  <Trans>Cancel</Trans>
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        <MessageList
          // Its own scroll position and unread divider for every channel.
          key={`messages:${channelRef}`}
          feed={feed}
          state={state}
          layout={layout.data}
          community={space}
          channel={channelRef}
          blockedDids={blockedDids}
          jumpToRkey={jumpToRkey}
          onJumpHandled={() => setJumpToRkey(undefined)}
          readCursor={
            runtime?.readCursors.recall(space, channel) ??
            layout.data?.unread.find(status => status.channel === channelRef)
              ?.cursor
          }
          selectedKeys={selectedKeys}
          selectionMode={selectionMode}
          canSelect={canMoveMessages}
          onStartSelection={startSelection}
          onToggleSelect={toggleSelect}
          onReply={message => {
            setEditing(undefined)
            setReplyTo(message)
          }}
          onEdit={message => {
            setReplyTo(undefined)
            setEditing(message)
          }}
          onJump={rkey => void jumpTo(rkey)}
          onCreateThread={
            canCreateThread
              ? message => {
                  setThreadAnchor(message)
                  setNewThreadForSelection(false)
                  setThreadName('')
                }
              : undefined
          }
          onOpenProfile={(did, anchor) => setProfileTarget({did, anchor})}
          onOpenChannel={key =>
            navigation.navigate('ColibriChannel', {space, channel: key})
          }
        />
        <MessageComposer
          key={`composer:${channelRef}`}
          feed={feed}
          channel={channelRef}
          community={space}
          layout={layout.data}
          replyTo={replyTo}
          editing={editing}
          onCancelReply={() => setReplyTo(undefined)}
          onCancelEdit={() => {
            setEditing(undefined)
          }}
          onSent={() => {
            setReplyTo(undefined)
            setEditing(undefined)
          }}
        />
      </View>
      {gtTablet ? (
        panel === 'threads' ? (
          <ThreadsPanel
            channel={channelRef}
            space={space}
            channelKey={channel}
          />
        ) : (
          <MembersPanel
            space={space}
            layout={layout.data}
            onOpenProfile={(did, anchor) => setProfileTarget({did, anchor})}
          />
        )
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
