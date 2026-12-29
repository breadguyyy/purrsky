import {asSpaceRef, nextTid} from '@colibri-social/lib'
import {
  type AttachmentView,
  type Did,
  type Facet,
  type MessageView,
  type ReactionEmojiRef,
  type ReactionView,
} from '@colibri-social/sdk'
import {placementOf} from '@colibri-social/sdk'
import {
  type OutboxEntry,
  type OutboxEvent,
  type OutboxOp,
  type OutboxTicket,
} from '@colibri-social/sdk/outbox'

import {type ColibriRuntime} from '../runtime/createColibriRuntime'
import {colibriEventBus, type ColibriFeedEvent} from './liveSync'
import {createMarkRead} from './markRead'

export type ColibriChannelFeedState = {
  messages: MessageView[]
  cursor: string | undefined
  forwardCursor: string | undefined
  hasNewer: boolean
  loading: boolean
  loadingOlder: boolean
  loadingNewer: boolean
  error: string | undefined
  outbox: readonly OutboxEntry[]
}

export type SendColibriMessageInput = {
  text: string
  facets?: Facet[]
  parent?: string
  parentAuthor?: string
  attachments?: AttachmentView[]
  suppressedEmbeds?: string[]
  files?: never[]
}

const initialFeedState: ColibriChannelFeedState = {
  messages: [],
  cursor: undefined,
  forwardCursor: undefined,
  hasNewer: false,
  loading: false,
  loadingOlder: false,
  loadingNewer: false,
  error: undefined,
  outbox: [],
}

function byNewest(left: MessageView, right: MessageView) {
  const a = placementOf(left)
  const b = placementOf(right)
  return a > b ? -1 : a < b ? 1 : 0
}

function upsertMessage(
  messages: MessageView[],
  incoming: MessageView,
): MessageView[] {
  const next = messages.filter(message => message.rkey !== incoming.rkey)
  next.push(incoming)
  next.sort(byNewest)
  return next
}

function patchReaction(
  messages: MessageView[],
  event: Extract<ColibriFeedEvent, {type: 'reaction'}>,
  viewerDid: string,
): MessageView[] {
  return messages.map(message => {
    if (
      message.rkey !== event.target.rkey ||
      message.author.did !== event.target.did
    ) {
      return message
    }
    const reactions = [...message.reactions]
    const index = reactions.findIndex(
      reaction =>
        reaction.emoji === event.emoji &&
        (reaction.customEmoji?.uri ?? '') === (event.customEmoji?.uri ?? ''),
    )
    if (event.action === 'add') {
      const existing: ReactionView =
        index >= 0
          ? reactions[index]
          : {
              emoji: event.emoji,
              customEmoji: event.customEmoji,
              count: 0,
              reactors: [],
              viewerReacted: false,
            }
      const actor = event.actor as Did
      const reactors = existing.reactors.includes(actor)
        ? existing.reactors
        : [...existing.reactors, actor]
      const bridgedReactors = existing.bridgedReactors
      const next: ReactionView = {
        ...existing,
        reactors,
        bridgedReactors,
        count: reactors.length + (bridgedReactors?.length ?? 0),
        viewerReacted: existing.viewerReacted || event.actor === viewerDid,
      }
      if (index >= 0) reactions[index] = next
      else reactions.push(next)
    } else if (index >= 0) {
      const existing = reactions[index]
      const reactors = existing.reactors.filter(actor => actor !== event.actor)
      const bridgedReactors = existing.bridgedReactors
      const next: ReactionView = {
        ...existing,
        reactors,
        bridgedReactors,
        count: reactors.length + (bridgedReactors?.length ?? 0),
        viewerReacted:
          event.actor === viewerDid ? false : existing.viewerReacted,
      }
      if (next.count <= 0) reactions.splice(index, 1)
      else reactions[index] = next
    }
    return {...message, reactions}
  })
}

/** Live events keep a feed current. This only bounds what they can miss. */
const REFRESH_AFTER_MS = 60_000

export class ColibriChannelFeed {
  readonly channel: string
  readonly community: string
  private runtime: ColibriRuntime
  private state: ColibriChannelFeedState = initialFeedState
  private listeners = new Set<() => void>()
  private stops: (() => void)[] = []
  private rollbacks = new Map<number, () => void>()
  private started = false
  private loaded = false
  private syncedAt = 0
  private refreshing = false

  constructor(runtime: ColibriRuntime, community: string, channel: string) {
    this.runtime = runtime
    this.community = community
    this.channel = channel
  }

  getSnapshot = () => this.state

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private set(patch: Partial<ColibriChannelFeedState>) {
    this.state = {...this.state, ...patch}
    for (const listener of this.listeners) listener()
  }

  /**
   * Called each time the channel is opened. A feed that was kept shows what it
   * has at once, and catches up on edits and deletes it may have missed.
   */
  open() {
    if (!this.started) {
      this.start()
    } else if (this.state.hasNewer || this.state.forwardCursor) {
      // It was left in the middle of its history. Opening starts at the end.
      this.loaded = false
      this.set({messages: [], hasNewer: false, forwardCursor: undefined})
      void this.reload()
    } else if (this.state.error && !this.state.messages.length) {
      void this.reload()
    } else if (Date.now() - this.syncedAt > REFRESH_AFTER_MS) {
      void this.refresh()
    }
  }

  start() {
    if (this.started) return
    this.started = true
    this.stops.push(
      colibriEventBus.subscribe(event => this.onFeedEvent(event)),
      this.runtime.outbox.onChange(entries => this.onOutboxChange(entries)),
      this.runtime.outbox.subscribe(event => this.onOutboxEvent(event)),
    )
    this.onOutboxChange(this.runtime.outbox.entries())
    void this.reload()
  }

  dispose() {
    for (const stop of this.stops) stop()
    this.stops = []
    this.started = false
  }

  private ref() {
    return asSpaceRef(this.channel)
  }

  private onOutboxChange(entries: readonly OutboxEntry[]) {
    const outbox = entries.filter(entry => {
      const op = entry.op
      return 'channel' in op && op.channel === this.channel
    })
    this.set({outbox})
  }

  private onOutboxEvent(event: OutboxEvent) {
    const {op} = event.entry
    const destination =
      op.t === 'forward'
        ? op.to
        : op.t === 'deleteThread'
          ? op.thread
          : op.channel
    if (destination !== this.channel) return

    if (event.type === 'sent') {
      this.rollbacks.delete(event.entry.seq)
      // The live event can get here first, and it knows more than the send does.
      const delivered =
        op.t === 'send' &&
        this.state.messages.some(message => message.rkey === op.rkey)
      if (event.message && !delivered) {
        this.set({messages: upsertMessage(this.state.messages, event.message)})
      }
      return
    }
    if (event.type === 'failed' || event.type === 'dropped') {
      this.rollbacks.get(event.entry.seq)?.()
      this.rollbacks.delete(event.entry.seq)
      return
    }
    if (event.type === 'landedAfterDiscard' && event.message) {
      this.set({messages: upsertMessage(this.state.messages, event.message)})
    }
  }

  private onFeedEvent(event: ColibriFeedEvent) {
    switch (event.type) {
      case 'message':
      case 'messageUpdate':
        if (event.channel === this.channel) {
          this.set({
            messages: upsertMessage(this.state.messages, event.message),
          })
        }
        return
      case 'messageDelete':
        if (event.channel === this.channel) {
          this.set({
            messages: this.state.messages.filter(
              message => message.rkey !== event.rkey,
            ),
          })
        }
        return
      case 'reaction':
        if (event.channel === this.channel) {
          this.set({
            messages: patchReaction(
              this.state.messages,
              event,
              this.runtime.did,
            ),
          })
        }
        return
      case 'history':
        if (event.channel === this.channel) void this.reload()
        return
      case 'messagesMoved':
        if (event.space === this.channel) void this.reload()
        return
      case 'messageLabel':
        if (event.space !== this.channel) return
        if (event.action === 'create' && event.val === 'hidden') {
          this.set({
            messages: this.state.messages.filter(
              message =>
                !(
                  message.rkey === event.subject.rkey &&
                  message.author.did === event.subject.did
                ),
            ),
          })
        } else {
          void this.reload()
        }
        return
      default:
        return
    }
  }

  /** Brings the newest page up to date without losing older pages. */
  private async refresh() {
    if (this.refreshing || this.state.loading) return
    this.refreshing = true
    const before = new Set(this.state.messages.map(message => message.rkey))
    try {
      const page = await this.runtime.client.messages.list({
        channel: this.ref(),
        limit: 50,
      })
      // A jump into history happened meanwhile, and it replaces everything.
      if (this.state.loading || this.state.forwardCursor) return
      this.syncedAt = Date.now()
      const fresh = [...page.items].sort(byNewest)
      const listed = new Set(fresh.map(message => message.rkey))
      const joins = !page.cursor || fresh.some(m => before.has(m.rkey))
      const oldest = fresh.at(-1)
      const older =
        joins && oldest
          ? this.state.messages.filter(
              message => placementOf(message) < placementOf(oldest),
            )
          : []
      const arrived = this.state.messages.filter(
        message => !before.has(message.rkey) && !listed.has(message.rkey),
      )
      this.set({
        messages: [...arrived, ...fresh, ...older].sort(byNewest),
        cursor: older.length ? this.state.cursor : page.cursor,
        error: undefined,
      })
    } catch {
      // What is on screen is still good, and the next opening tries again.
    } finally {
      this.refreshing = false
    }
  }

  async reload() {
    const showLoader = !this.loaded
    this.set(
      showLoader ? {loading: true, error: undefined} : {error: undefined},
    )
    try {
      const page = await this.runtime.client.messages.list({
        channel: this.ref(),
        limit: 50,
      })
      this.loaded = true
      this.syncedAt = Date.now()
      this.set({
        messages: [...page.items].sort(byNewest),
        cursor: page.cursor,
        forwardCursor: page.forwardCursor,
        hasNewer: false,
        loading: false,
      })
    } catch (error) {
      this.set({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  async loadOlder() {
    if (!this.state.cursor || this.state.loadingOlder) return
    this.set({loadingOlder: true})
    try {
      const page = await this.runtime.client.messages.list({
        channel: this.ref(),
        cursor: this.state.cursor,
        limit: 50,
      })
      const known = new Set(this.state.messages.map(message => message.rkey))
      const older = page.items.filter(message => !known.has(message.rkey))
      this.set({
        messages: [...this.state.messages, ...older].sort(byNewest),
        cursor: page.cursor,
        loadingOlder: false,
      })
    } catch (error) {
      this.set({
        loadingOlder: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  async loadNewer() {
    if (!this.state.forwardCursor || this.state.loadingNewer) return
    this.set({loadingNewer: true})
    try {
      const page = await this.runtime.client.messages.list({
        channel: this.ref(),
        cursor: this.state.forwardCursor,
        reverse: true,
        limit: 50,
      })
      let messages = [...this.state.messages]
      for (const message of page.items) {
        messages = upsertMessage(messages, message)
      }
      this.set({
        messages,
        forwardCursor: page.forwardCursor,
        hasNewer: !!page.forwardCursor,
        loadingNewer: false,
      })
    } catch (error) {
      this.set({
        loadingNewer: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  async loadAround(rkey: string) {
    this.set({loading: true, error: undefined})
    try {
      const page = await this.runtime.client.messages.list({
        channel: this.ref(),
        around: rkey,
        limit: 50,
      })
      this.loaded = true
      this.set({
        messages: [...page.items].sort(byNewest),
        cursor: page.cursor,
        forwardCursor: page.forwardCursor,
        hasNewer: !!page.forwardCursor,
        loading: false,
      })
    } catch (error) {
      this.set({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  jumpToLatest() {
    void this.reload()
  }

  markRead(rkey?: string) {
    // While older history is on screen there are newer unread messages below.
    if (!this.state.hasNewer && !this.state.forwardCursor) {
      colibriEventBus.emit({type: 'read', channel: this.channel})
    }
    return createMarkRead(this.runtime)(this.community, this.channel, rkey)
  }

  send(input: SendColibriMessageInput): OutboxTicket {
    const rkey = nextTid()
    const op: OutboxOp = {
      t: 'send',
      channel: this.ref(),
      rkey,
      text: input.text,
      facets: input.facets,
      parent: input.parent,
      parentAuthor: input.parentAuthor as Did | undefined,
      attachments: input.attachments,
      suppressedEmbeds: input.suppressedEmbeds,
      files: input.files ?? [],
    }
    return this.runtime.outbox.enqueue(op)
  }

  edit(
    rkey: string,
    text: string,
    facets?: Facet[],
    suppressedEmbeds?: string[],
  ) {
    const previous = this.state.messages
    this.set({
      messages: previous.map(message =>
        message.rkey === rkey
          ? {
              ...message,
              text,
              facets,
              suppressedEmbeds:
                suppressedEmbeds as MessageView['suppressedEmbeds'],
            }
          : message,
      ),
    })
    const ticket = this.runtime.outbox.enqueue({
      t: 'edit',
      channel: this.ref(),
      rkey,
      text,
      facets,
      suppressedEmbeds,
    })
    this.rollbacks.set(ticket.seq, () => this.set({messages: previous}))
    return ticket
  }

  delete(rkey: string) {
    const previous = this.state.messages
    this.set({
      messages: previous.filter(message => message.rkey !== rkey),
    })
    const ticket = this.runtime.outbox.enqueue({
      t: 'delete',
      channel: this.ref(),
      rkey,
    })
    this.rollbacks.set(ticket.seq, () => this.set({messages: previous}))
    return ticket
  }

  react(message: MessageView, emoji: string, customEmoji?: ReactionEmojiRef) {
    const existing = message.reactions.find(
      reaction =>
        reaction.emoji === emoji &&
        (reaction.customEmoji?.uri ?? '') === (customEmoji?.uri ?? ''),
    )
    const add = !existing?.viewerReacted
    const previous = this.state.messages
    const optimisticEvent: Extract<ColibriFeedEvent, {type: 'reaction'}> = {
      type: 'reaction',
      action: add ? 'add' : 'remove',
      channel: this.channel,
      target: {did: message.author.did, rkey: message.rkey},
      emoji,
      customEmoji,
      actor: this.runtime.did,
    }
    this.set({
      messages: patchReaction(previous, optimisticEvent, this.runtime.did),
    })
    const ticket = this.runtime.outbox.enqueue({
      t: 'react',
      channel: this.ref(),
      rkey: message.rkey,
      emoji,
      customEmoji,
      add,
      author: message.author.did,
    })
    this.rollbacks.set(ticket.seq, () => this.set({messages: previous}))
    return ticket
  }

  retry(seq: number) {
    this.runtime.outbox.retry(seq)
  }

  discard(seq: number) {
    this.rollbacks.get(seq)?.()
    this.rollbacks.delete(seq)
    this.runtime.outbox.discard(seq)
  }
}
