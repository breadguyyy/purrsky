import {useEffect, useRef, useState} from 'react'
import {View} from 'react-native'
import {toDatetimeString} from '@atproto/syntax'
import {type MessageView, type ProfileView} from '@colibri-social/sdk'
import {placementOf} from '@colibri-social/sdk'
import {type OutboxEntry, type OutboxOp} from '@colibri-social/sdk/outbox'
import {Trans, useLingui} from '@lingui/react/macro'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {ArrowBottom_Stroke2_Corner0_Rounded as ArrowDownIcon} from '#/components/icons/Arrow'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {useColibriRuntime} from '../runtime/provider'
import {
  type ColibriChannelFeed,
  type ColibriChannelFeedState,
} from '../state/channelFeed'
import {continuesGroup} from '../state/messageGroups'
import {type ColibriSpaceLayout, useColibriViewerQuery} from '../state/queries'
import {MessageItem} from './MessageItem'
import {MessageScroller, type MessageScrollerRef} from './MessageScroller'
import {type MessageHandlers, useMessageSurface} from './messageSurface'

type Row =
  | {
      type: 'message'
      key: string
      message: MessageView
      grouped: boolean
      pending?: OutboxEntry
    }
  | {type: 'divider'; key: string}

const HIGHLIGHT_MS = 2000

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
  selectionMode = false,
  ...handlers
}: MessageHandlers & {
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
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const scroller = useRef<MessageScrollerRef>(null)
  const [highlightRkey, setHighlightRkey] = useState<string | undefined>()
  const [tappedRkey, setTappedRkey] = useState<string | undefined>()
  const [away, setAway] = useState(false)
  const jumpHandled = useNonReactiveCallback(onJumpHandled)
  const toggleTapped = useNonReactiveCallback((rkey: string) =>
    setTappedRkey(current => (current === rkey ? undefined : rkey)),
  )
  const surface = useMessageSurface({
    feed,
    community,
    channel,
    layout,
    messages: state.messages,
    ...handlers,
  })

  const {runtime} = useColibriRuntime()
  const viewer = useColibriViewerQuery().data
  const author =
    viewer ??
    layout?.members.find(member => member.actor.did === runtime?.did)?.actor
  const shown: {message: MessageView; pending?: OutboxEntry}[] = []
  if (author) {
    // The live connection can deliver a message before its send returns.
    const delivered = new Set(state.messages.map(message => message.rkey))
    for (const entry of [...state.outbox].reverse()) {
      if (entry.op.t !== 'send' || delivered.has(entry.op.rkey)) continue
      shown.push({
        message: pendingMessage(entry, entry.op, author, state.messages),
        pending: entry,
      })
    }
  }
  for (const message of state.messages) shown.push({message})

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

  const rows: Row[] = []
  shown.forEach(({message, pending}, index) => {
    const isOldestUnread = message === oldestUnread
    rows.push({
      type: 'message',
      key: message.rkey,
      message,
      pending,
      grouped:
        !isOldestUnread && continuesGroup(message, shown[index + 1]?.message),
    })
    // Rows are newest first, so this ends up above the message.
    if (isOldestUnread) rows.push({type: 'divider', key: 'unread-divider'})
  })

  const canJump =
    !!jumpToRkey && state.messages.some(message => message.rkey === jumpToRkey)
  useEffect(() => {
    if (!jumpToRkey || !canJump) return
    scroller.current?.scrollToKey(jumpToRkey)
    setHighlightRkey(jumpToRkey)
    jumpHandled()
  }, [jumpToRkey, canJump, jumpHandled])

  useEffect(() => {
    if (!highlightRkey) return
    const timer = setTimeout(() => setHighlightRkey(undefined), HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [highlightRkey])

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
        <Button
          label={l`Try again`}
          size="small"
          color="primary"
          onPress={() => void feed.reload()}>
          <ButtonText>
            <Trans>Try again</Trans>
          </ButtonText>
        </Button>
      </View>
    )
  }

  const inHistory = state.hasNewer || !!state.forwardCursor

  return (
    <View style={[a.flex_1]}>
      <MessageScroller
        ref={scroller}
        rows={rows}
        onNearStart={() => void feed.loadOlder()}
        onAwayFromEnd={setAway}
        renderRow={row =>
          row.type === 'divider' ? (
            <UnreadDivider />
          ) : (
            <MessageItem
              message={row.message}
              surface={surface}
              grouped={row.grouped}
              pending={row.pending}
              blocked={blockedDids?.has(row.message.author.did)}
              selected={selectedKeys?.has(row.key)}
              selectionMode={selectionMode}
              highlight={highlightRkey === row.key}
              tapped={tappedRkey === row.key}
              onTap={toggleTapped}
            />
          )
        }
        empty={
          <View style={[a.p_2xl, a.align_center]}>
            <Text style={[t.atoms.text_contrast_medium]}>
              <Trans>No messages yet. Say hello!</Trans>
            </Text>
          </View>
        }
        header={
          state.loadingOlder ? (
            <View style={[a.p_md, a.align_center]}>
              <Loader size="sm" />
            </View>
          ) : (
            // Room for the buttons that hang over the top message.
            <View style={{height: 20}} />
          )
        }
        footer={
          state.forwardCursor ? (
            <View style={[a.p_md, a.align_center]}>
              <Button
                label={l`Load newer messages`}
                size="small"
                color="secondary"
                disabled={state.loadingNewer}
                onPress={() => {
                  scroller.current?.holdPosition()
                  void feed.loadNewer()
                }}>
                <ButtonText>
                  <Trans>Load newer messages</Trans>
                </ButtonText>
                {state.loadingNewer ? <ButtonIcon icon={Loader} /> : null}
              </Button>
            </View>
          ) : (
            <View style={{height: 12}} />
          )
        }
      />
      {away || inHistory ? (
        <View
          style={[
            a.absolute,
            a.align_center,
            a.pointer_events_box_none,
            {left: 0, right: 0, bottom: 12},
          ]}>
          <Button
            label={l`Jump to present`}
            size="small"
            color="primary"
            style={[a.shadow_md]}
            onPress={() => {
              if (inHistory) feed.jumpToLatest()
              // Other messages are about to replace the ones on screen.
              scroller.current?.scrollToEnd(!inHistory)
            }}>
            <ButtonText>
              <Trans>Jump to present</Trans>
            </ButtonText>
            <ButtonIcon icon={ArrowDownIcon} />
          </Button>
        </View>
      ) : null}
    </View>
  )
}

function UnreadDivider() {
  const t = useTheme()
  const line = [a.flex_1, {height: 1, backgroundColor: t.palette.negative_500}]
  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm, a.px_md, a.pt_sm]}>
      <View style={line} />
      <Text
        style={[a.text_xs, a.font_semi_bold, {color: t.palette.negative_500}]}>
        <Trans>New messages</Trans>
      </Text>
      <View style={line} />
    </View>
  )
}
