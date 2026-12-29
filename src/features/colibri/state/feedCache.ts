import {type ColibriRuntime} from '../runtime/createColibriRuntime'
import {ColibriChannelFeed} from './channelFeed'

/** Channels kept loaded, counting the ones on screen. */
const MAX_FEEDS = 16
/** How many of the most used channels are loaded ahead and never dropped. */
const FAVORITES = 5
const VISITS_KEY = 'channel-visits'
const MAX_VISITS = 50
/** A visit counts half as much after this long. */
const VISIT_HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000

type Visit = {community: string; score: number; at: number}

/**
 * Keeps recent and often used channels loaded and up to date, so opening one
 * shows its messages right away.
 */
export class ColibriFeedCache {
  private runtime: ColibriRuntime
  /** Least recently used first. */
  private feeds = new Map<string, ColibriChannelFeed>()
  private inUse = new Map<ColibriChannelFeed, number>()
  private visits: Record<string, Visit>

  constructor(runtime: ColibriRuntime) {
    this.runtime = runtime
    this.visits = readVisits(runtime)
  }

  /** The channel's feed. It doesn't load anything until it is retained. */
  get(community: string, channel: string) {
    let feed = this.feeds.get(channel)
    if (!feed) {
      feed = new ColibriChannelFeed(this.runtime, community, channel)
      this.feeds.set(channel, feed)
    }
    return feed
  }

  /** Opens a feed for a screen. Call the result when the screen is done. */
  retain(feed: ColibriChannelFeed) {
    this.feeds.delete(feed.channel)
    this.feeds.set(feed.channel, feed)
    this.inUse.set(feed, (this.inUse.get(feed) ?? 0) + 1)
    this.countVisit(feed)
    feed.open()
    this.trim()
    return () => {
      const left = (this.inUse.get(feed) ?? 1) - 1
      if (left) this.inUse.set(feed, left)
      else this.inUse.delete(feed)
      this.trim()
    }
  }

  /** Loads the most used channels before they are asked for. */
  preload() {
    for (const channel of this.favorites()) {
      const visit = this.visits[channel]
      if (visit && !this.feeds.has(channel)) {
        this.get(visit.community, channel).start()
      }
    }
  }

  dispose() {
    for (const feed of this.feeds.values()) feed.dispose()
    this.feeds.clear()
    this.inUse.clear()
  }

  private favorites() {
    const now = Date.now()
    return Object.entries(this.visits)
      .sort(([, a], [, b]) => scoreAt(b, now) - scoreAt(a, now))
      .slice(0, FAVORITES)
      .map(([channel]) => channel)
  }

  private countVisit({channel, community}: ColibriChannelFeed) {
    const now = Date.now()
    const previous = this.visits[channel]
    this.visits[channel] = {
      community,
      score: (previous ? scoreAt(previous, now) : 0) + 1,
      at: now,
    }
    const kept = Object.entries(this.visits)
      .sort(([, a], [, b]) => scoreAt(b, now) - scoreAt(a, now))
      .slice(0, MAX_VISITS)
    this.visits = Object.fromEntries(kept)
    void this.runtime.store.set(VISITS_KEY, JSON.stringify(this.visits))
  }

  private trim() {
    if (this.feeds.size <= MAX_FEEDS) return
    const favorites = new Set(this.favorites())
    for (const [channel, feed] of this.feeds) {
      if (this.feeds.size <= MAX_FEEDS) return
      if (this.inUse.has(feed) || favorites.has(channel)) continue
      feed.dispose()
      this.feeds.delete(channel)
    }
  }
}

function scoreAt(visit: Visit, now: number) {
  return visit.score * 0.5 ** ((now - visit.at) / VISIT_HALF_LIFE_MS)
}

function readVisits(runtime: ColibriRuntime): Record<string, Visit> {
  const raw = runtime.store.get(VISITS_KEY)
  if (typeof raw !== 'string') return {}
  try {
    return JSON.parse(raw) as Record<string, Visit>
  } catch {
    return {}
  }
}

const caches = new WeakMap<ColibriRuntime, ColibriFeedCache>()

export function feedCacheFor(runtime: ColibriRuntime) {
  let cache = caches.get(runtime)
  if (!cache) {
    cache = new ColibriFeedCache(runtime)
    caches.set(runtime, cache)
  }
  return cache
}
