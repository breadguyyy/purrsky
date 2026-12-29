import {spaceSkey} from '@colibri-social/lib'
import {type CategoryView, type ChannelView} from '@colibri-social/sdk'

type ChannelLayout = {
  categories: CategoryView[]
  channels: ChannelView[]
}

/**
 * Splits a Space's channels the way Colibri lists them: channels outside any
 * category first, then each category with its channels in display order.
 */
export function groupChannels({categories, channels}: ChannelLayout) {
  const remaining = new Map(channels.map(entry => [entry.space, entry]))
  const groups = categories.map(category => {
    const list: ChannelView[] = []
    const members = [
      ...category.channels,
      ...channels.filter(entry => entry.category === category.rkey),
    ]
    for (const {space} of members) {
      const entry = remaining.get(space)
      if (!entry) continue
      remaining.delete(space)
      list.push(entry)
    }
    return {category, channels: list}
  })
  return {uncategorized: [...remaining.values()], groups}
}

/**
 * The text channel to open for a Space: the preferred one if it is still
 * readable, otherwise the first in display order.
 */
export function pickTextChannel(
  layout: ChannelLayout,
  preferred: string | undefined,
): string | undefined {
  const {uncategorized, groups} = groupChannels(layout)
  const keys = [...uncategorized, ...groups.flatMap(group => group.channels)]
    .filter(
      entry =>
        entry.type === 'social.colibri.beta.channel.text' &&
        entry.viewer.canRead,
    )
    .map(entry => spaceSkey(entry.space))
  return keys.find(key => key && key === preferred) ?? keys.find(key => !!key)
}
