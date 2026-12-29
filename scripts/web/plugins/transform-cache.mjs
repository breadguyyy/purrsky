import {createHash} from 'node:crypto'

/**
 * Memoizes a plugin's transform hook by file id, module type, and source
 * content. Rolldown's watch mode re-runs plugin hooks for the whole graph even
 * with incremental builds enabled; caching the pure transforms keeps rebuilds
 * limited to changed modules while leaving the module graph to Rolldown.
 */
export function installTransformCache(plugin) {
  const transform = plugin.transform
  if (!transform) return plugin

  const cache = new Map()
  const handler = typeof transform === 'function' ? transform : transform.handler
  const cached = async function (code, id, options) {
    const key = `${id}\0${options?.moduleType ?? ''}\0${createHash('sha1')
      .update(code)
      .digest('base64')}`
    if (cache.has(key)) return cache.get(key)
    const result = await handler.call(this, code, id, options)
    // Keep the cache bounded when a dev session touches many modules.
    if (cache.size > 5000) cache.clear()
    cache.set(key, result)
    return result
  }

  if (typeof transform === 'function') {
    plugin.transform = {handler: cached}
  } else {
    transform.handler = cached
  }
  return plugin
}
