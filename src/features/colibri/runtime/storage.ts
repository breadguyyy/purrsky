import {MMKV} from 'react-native-mmkv'
import {type KvStore} from '@colibri-social/lib'
import {type KeyValueStore} from '@colibri-social/sdk'

const store = new MMKV({id: 'colibri'})

/**
 * Synchronous string storage for the SDK's session, node list, and catch-up
 * cursors. Keys are partitioned by account so switching accounts cannot leak
 * one account's state into another.
 */
export function createColibriKeyValueStore(did: string): KeyValueStore {
  const prefix = `account:${did}:`
  return {
    get: key => store.getString(prefix + key),
    set: (key, value) => store.set(prefix + key, value),
    delete: key => store.delete(prefix + key),
  }
}

/**
 * Async object store shaped like Colibri's `KvStore`, backed by MMKV. Used by
 * the persistent outbox queue and other structured caches.
 */
export function createColibriKvStore(did: string): KvStore {
  const root = `account:${did}:kv:`
  const keyFor = (table: string, key: string) => `${root}${table}:${key}`
  const read = <T>(key: string): T | undefined => {
    const raw = store.getString(key)
    if (raw === undefined) return undefined
    try {
      return JSON.parse(raw) as T
    } catch {
      return undefined
    }
  }
  const keysIn = (table: string) => {
    const prefix = `${root}${table}:`
    return store
      .getAllKeys()
      .filter(key => key.startsWith(prefix))
      .map(key => key.slice(prefix.length))
  }

  return {
    enabled: () => true,
    get: <T>(table: string, key: string) =>
      Promise.resolve(read<T>(keyFor(table, key))),
    values: <T>(table: string, prefix: string) =>
      Promise.resolve(
        keysIn(table)
          .filter(key => key.startsWith(prefix))
          .sort()
          .map(key => read<T>(keyFor(table, key)))
          .filter((value): value is T => value !== undefined),
      ),
    put: (table, key, value) => {
      store.set(keyFor(table, key), JSON.stringify(value))
      return Promise.resolve()
    },
    remove: (table, key) => {
      store.delete(keyFor(table, key))
      return Promise.resolve()
    },
    removeWhere: (table, match) => {
      for (const key of keysIn(table)) {
        if (match(key)) store.delete(keyFor(table, key))
      }
      return Promise.resolve()
    },
    clear: tables => {
      for (const table of tables) {
        for (const key of keysIn(table)) store.delete(keyFor(table, key))
      }
      return Promise.resolve()
    },
    evictOldest: () => Promise.resolve(),
    close: () => {},
  }
}

/** Drops all persisted Colibri state for one account, e.g. after deletion. */
export function clearColibriStorage(did: string) {
  const prefix = `account:${did}:`
  for (const key of store.getAllKeys()) {
    if (key.startsWith(prefix)) store.delete(key)
  }
}
