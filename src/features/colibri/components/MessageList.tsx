import {useEffect, useRef, useState} from 'react'
import {FlatList, View} from 'react-native'
import {toDatetimeString} from '@atproto/syntax'
import {type MessageView, type ProfileView} from '@colibri-social/sdk'
import {placementOf} from '@colibri-social/sdk'
import {type OutboxEntry, type OutboxOp} from '@colibri-social/sdk/outbox'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {useColibriRuntime} from '../runtime/provider'
import {
  type ColibriChannelFeed,
  type ColibriChannelFeedState,
} from '../state/channelFeed'
import {type ColibriSpaceLayout, useColibriViewerQuery} from '../state/queries'
import {HoverPressable as Pressable} from './HoverPressable'
import {MessageItem} from './MessageItem'
import {type ProfileAnchor} from './profileAnchor'

type Row =
  | {type: 'message'; message: MessageView; pending?: OutboxEntry}
  | {type: 'divider'}

/** What a queued message will look like once the server has it. */
function pendingMessage(
  entry: OutboxEntry,
  op: Extract<OutboxOp, {t: 'send'}>,
  author: ProfileView,
  messages: MessageView[],
): MessageView {
  const parent = op.parent
    ? messages.find(message => message.rkey === op.parent)
    : undefined
  return {
    uri: `${op.channel}/${author.did}/social.colibri.beta.message/${op.rkey}` as MessageView['uri'],
    rkey: op.rkey,
    channel: op.channel,
    author,
    text: op.text,
    facets: op.facets,
    createdAt: toDatetimeString(new Date(entry.createdAt)),
    parent: parent && {
      ...parent,
      $type: 'social.colibri.beta.channel.defs#messageView',
    },
    attachments: op.attachments ?? [],
    reactions: [],
    labels: [],
  }
}

export function MessageList({
  feed,
  state,
  layout,
  community,
  channel,
  blockedDids,
  jumpToRkey,
  onJumpHandled,
  readCursor,
  selectedKeys,
  selectionMode,
  canSelect,
  onStartSelection,
  onToggleSelect,
  onReply,
  onEdit,
  onJump,
  onCreateThread,
  onOpenProfile,
  onOpenChannel,
}: {
  feed: ColibriChannelFeed
  state: ColibriChannelFeedState
  layout: ColibriSpaceLayout | undefined
  community: string
  channel: string
  blockedDids?: ReadonlySet<string>
  jumpToRkey?: string
  onJumpHandled?: () => void
  /** How far the user had read. Only its value on opening matters. */
  readCursor?: string
  selectedKeys?: ReadonlySet<string>
  selectionMode?: boolean
  canSelect?: boolean
  onStartSelection?: (message: MessageView) => void
  onToggleSelect?: (rkey: string) => void
  onReply: (message: MessageView) => void
  onEdit: (message: MessageView) => void
  onJump: (rkey: string) => void
  onCreateThread?: (message: MessageView) => void
  onOpenProfile: (did: string, anchor?: ProfileAnchor) => void
  onOpenChannel: (channel: string) => void
}) {
  const t = useTheme()
  const listRef = useRef<FlatList<Row>>(null)
  const [highlightRkey, setHighlightRkey] = useState<string | undefined>()
  const onJumpHandledRef = useRef(onJumpHandled)
  onJumpHandledRef.current = onJumpHandled

  const {runtime} = useColibriRuntime()
  const viewer = useColibriViewerQuery().data
  const author =
    viewer ??
    layout?.members.find(member => member.actor.did === runtime?.did)?.actor
  const rows: Row[] = []
  if (author) {
    // The live connection can deliver a message before its send returns.
    const delivered = new Set(state.messages.map(message => message.rkey))
    for (const entry of [...state.outbox].reverse()) {
      if (entry.op.t !== 'send' || delivered.has(entry.op.rkey)) continue
      rows.push({
        type: 'message',
        message: pendingMessage(entry, entry.op, author, state.messages),
        pending: entry,
      })
    }
  }
  /*
   * Showing messages marks them read, so the divider is placed once, when the
   * channel opens. It then stays put, and later messages don't bring one up.
   */
  const [opened, setOpened] = useState<
    {feed: ColibriChannelFeed; cursor?: string; newest: string} | undefined
  >()
  if (opened?.feed !== feed && !state.loading && state.messages.length) {
    setOpened({
      feed,
      cursor: readCursor,
      newest: placementOf(state.messages[0]),
    })
  }
  const cursor = opened?.feed === feed ? opened.cursor : undefined
  const oldestUnread = cursor
    ? state.messages.findLast(message => {
        const placement = placementOf(message)
        return (
          placement > cursor &&
          placement <= opened!.newest &&
          message.author.did !== runtime?.did
        )
      })
    : undefined
  for (const message of state.messages) {
    rows.push({type: 'message', message})
    // Rows are newest-first and the list is inverted, so this is above it.
    if (message === oldestUnread) rows.push({type: 'divider'})
  }

  useEffect(() => {
    if (!jumpToRkey || highlightRkey === jumpToRkey) return
    const index = rows.findIndex(
      row => row.type === 'message' && row.message.rkey === jumpToRkey,
    )
    if (index < 0) return
    setHighlightRkey(jumpToRkey)
    requestAnimationFrame(() => {
      try {
        listRef.current?.scrollToIndex({
          index,
          animated: true,
          viewPosition: 0.5,
        })
      } catch {
        listRef.current?.scrollToOffset({offset: 0, animated: true})
      }
      onJumpHandledRef.current?.()
    })
    const timer = setTimeout(() => setHighlightRkey(undefined), 2000)
    return () => clearTimeout(timer)
  }, [jumpToRkey, highlightRkey, rows])

  if (state.loading && state.messages.length === 0) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }

  if (state.error && state.messages.length === 0) {
    return (
      <View
        style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl, a.gap_md]}>
        <Text style={[a.font_semi_bold]}>
          <Trans>Could not load messages</Trans>
        </Text>
        <Text style={[a.text_center]}>{state.error}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void feed.reload()}
          style={[
            a.p_md,
            a.rounded_md,
            {backgroundColor: t.palette.primary_500},
          ]}>
          <Text style={[a.font_semi_bold, {color: t.palette.white}]}>
            <Trans>Try again</Trans>
          </Text>
        </Pressable>
      </View>
    )
  }

  return (
    <View style={[a.flex_1]}>
      <FlatList
        ref={listRef}
        inverted
        data={rows}
        keyExtractor={row =>
          row.type === 'message' ? `m:${row.message.rkey}` : 'unread-divider'
        }
        renderItem={({item}) => {
          if (item.type === 'divider') {
            return (
              <View
                style={[
                  a.flex_row,
                  a.align_center,
                  a.gap_sm,
                  a.px_md,
                  a.py_sm,
                ]}>
                <View
                  style={[
                    a.flex_1,
                    {height: 1, backgroundColor: t.palette.primary_500},
                  ]}
                />
                <Text style={[a.text_xs, a.font_semi_bold]}>
                  <Trans>New messages</Trans>
                </Text>
                <View
                  style={[
                    a.flex_1,
                    {height: 1, backgroundColor: t.palette.primary_500},
                  ]}
                />
              </View>
            )
          }
          const {message, pending} = item
          const row = (
            <MessageItem
              pending={!!pending}
              message={message}
              feed={feed}
              community={community}
              channel={channel}
              layout={layout}
              blocked={blockedDids?.has(message.author.did)}
              selected={selectedKeys?.has(message.rkey) ?? false}
              selectionMode={selectionMode}
              canSelect={canSelect}
              onStartSelection={
                onStartSelection ? () => onStartSelection(message) : undefined
              }
              onToggleSelect={
                selectionMode && onToggleSelect
                  ? () => onToggleSelect(message.rkey)
                  : undefined
              }
              highlight={highlightRkey === message.rkey}
              onReply={onReply}
              onEdit={onEdit}
              onJump={onJump}
              onCreateThread={onCreateThread}
              onOpenProfile={onOpenProfile}
              onOpenChannel={onOpenChannel}
            />
          )
          // One tree for both states keeps the row mounted once it is sent.
          return (
            <View aria-busy={!!pending && !pending.failed}>
              <View
                style={
                  pending ? {opacity: 0.5, pointerEvents: 'none'} : undefined
                }>
                {row}
              </View>
              {pending?.failed ? (
                <SendFailure
                  reason={pending.failure}
                  onRetry={() => feed.retry(pending.seq)}
                  onDiscard={() => feed.discard(pending.seq)}
                />
              ) : null}
            </View>
          )
        }}
        onEndReached={() => void feed.loadOlder()}
        onEndReachedThreshold={0.3}
        maintainVisibleContentPosition={{minIndexForVisible: 0}}
        ListEmptyComponent={
          <View style={[a.p_2xl, a.align_center]}>
            <Text style={[t.atoms.text_contrast_medium]}>
              <Trans>No messages yet. Say hello!</Trans>
            </Text>
          </View>
        }
        ListFooterComponent={
          state.loadingOlder ? (
            <View style={[a.p_md, a.align_center]}>
              <Loader size="sm" />
            </View>
          ) : undefined
        }
        style={[a.flex_1]}
      />
      {state.forwardCursor || state.hasNewer ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (state.forwardCursor) void feed.loadNewer()
            else feed.jumpToLatest()
          }}
          style={[
            a.absolute,
            a.rounded_full,
            a.px_md,
            a.py_sm,
            {
              bottom: 12,
              alignSelf: 'center',
              backgroundColor: t.palette.primary_500,
            },
          ]}>
          <Text style={[a.font_semi_bold, {color: t.palette.white}]}>
            {state.forwardCursor ? (
              <Trans>Load newer messages</Trans>
            ) : (
              <Trans>Jump to present</Trans>
            )}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

function SendFailure({
  reason,
  onRetry,
  onDiscard,
}: {
  reason: string | undefined
  onRetry: () => void
  onDiscard: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  return (
    <View
      style={[
        a.flex_row,
        a.flex_wrap,
        a.align_center,
        a.gap_sm,
        a.pb_sm,
        a.pr_md,
        // Lines up with the message text, past the avatar.
        {paddingLeft: 56},
      ]}>
      <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
        {reason || l`Could not send`}
      </Text>
      <Pressable accessibilityRole="button" onPress={onRetry}>
        <Text
          style={[a.text_xs, a.font_semi_bold, {color: t.palette.primary_500}]}>
          <Trans>Retry</Trans>
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onDiscard}>
        <Text style={[a.text_xs, a.font_semi_bold]}>
          <Trans>Discard</Trans>
        </Text>
      </Pressable>
    </View>
  )
}
