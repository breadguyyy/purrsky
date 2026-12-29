import {type GifView, type LinkEmbed} from '@colibri-social/sdk'
import {type Preferences} from '@colibri-social/sdk/preferences'
import {useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import * as Toast from '#/components/Toast'
import {colibriKeys} from './keys'
import {useColibriPreferencesActions} from './preferences'
import {useColibriPreferencesQuery} from './queries'

/** The user's saved GIFs, newest first, kept with their Colibri account. */
export function useGifFavorites() {
  const {t: l} = useLingui()
  const queryClient = useQueryClient()
  const preferences = useColibriPreferencesQuery().data
  const {updateSettings} = useColibriPreferencesActions()
  const favorites = preferences?.gifFavorites ?? []

  const toggle = async (gif: GifView) => {
    if (!preferences) return
    const rest = favorites.filter(favorite => favorite.url !== gif.url)
    const gifFavorites =
      rest.length === favorites.length ? [gif, ...favorites] : rest
    queryClient.setQueryData<Preferences>(colibriKeys.preferences(), {
      ...preferences,
      gifFavorites,
    })
    try {
      await updateSettings(preferences, {gifFavorites})
    } catch {
      queryClient.setQueryData(colibriKeys.preferences(), preferences)
      Toast.show(l`Could not save your favorite GIFs`, {type: 'error'})
    }
  }

  return {
    favorites,
    isFavorite: (url: string) =>
      favorites.some(favorite => favorite.url === url),
    toggle,
  }
}

/** Where the GIFs of the usual pickers live. */
const GIF_LINK =
  /^https:\/\/(static\.klipy\.com|(media|c)\d*\.tenor\.com|(media|i)\d*\.giphy\.com)\/\S+\.(gif|webp)$/i

/**
 * Stands in for the preview of a message that is just a GIF. The server only
 * adds one a while after sending, and only to links that are marked as such.
 */
export function embedForGifLink(text: string): LinkEmbed[] {
  const link = text.trim()
  if (!GIF_LINK.test(link)) return []
  const url = link as LinkEmbed['uri']
  return [{uri: url, image: {url}}]
}

/** The GIF behind a link in a message, if that is what it links to. */
export function gifFromEmbed(embed: LinkEmbed): GifView | undefined {
  const {image} = embed
  if (!image || embed.title || !/\.(gif|webp)(\?|$)/i.test(embed.uri)) {
    return undefined
  }
  return {
    id: embed.uri,
    url: embed.uri,
    // The address of the embed's own image expires, so that can't be saved.
    previewUrl: embed.uri,
    width: image.width ?? 320,
    height: image.height ?? 240,
  }
}
