import {ScrollView, View} from 'react-native'
import {Image} from 'expo-image'
import {bareName, type EmojiView} from '@colibri-social/sdk/emoji'
import {Trans} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Text} from '#/components/Typography'
import {EmojiGrid, Tile, TileGrid} from '#/features/bluemoji/Picker'
import {useColibriPickerExtras} from '../state/emojiLookup'
import {HoverPressable as Pressable} from './HoverPressable'

export type CustomEmoji = Pick<EmojiView, 'id' | 'name'>

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🎉']

/**
 * The emoji picker used by both the message composer and reaction popover.
 */
export function EmojiPickerPanel({
  community,
  onSelectUnicode,
  onSelectCustom,
}: {
  community?: string
  onSelectUnicode?: (emoji: string) => void
  onSelectCustom: (emoji: CustomEmoji) => void
}) {
  const t = useTheme()
  const groups = useColibriPickerExtras(community)

  const renderExtra = (query: string) => {
    const q = query.trim().toLowerCase()
    const sections = groups.flatMap(group => {
      const matches = q
        ? group.emojis.filter(
            emoji =>
              emoji.name.toLowerCase().includes(q) ||
              emoji.alt?.toLowerCase().includes(q),
          )
        : group.emojis
      if (!matches.length) return []
      return (
        <View key={group.id} style={[a.gap_xs]}>
          <Text style={[a.text_xs, a.font_semi_bold, a.px_xs]}>
            {group.name ?? <Trans>Other emoji</Trans>}
          </Text>
          <TileGrid>
            {matches.map(emoji => (
              <Tile
                key={emoji.id}
                label={emoji.alt || emoji.name}
                onPress={() => onSelectCustom(emoji)}
                render={() =>
                  emoji.image ? (
                    <Image
                      source={{uri: emoji.image}}
                      style={{width: 32, height: 32}}
                      contentFit="contain"
                      accessibilityIgnoresInvertColors
                    />
                  ) : (
                    <Text style={[a.text_xs]}>:{emoji.name}:</Text>
                  )
                }
              />
            ))}
          </TileGrid>
        </View>
      )
    })
    return sections.length ? sections : null
  }

  const grid = (
    <EmojiGrid
      renderExtra={groups.length ? renderExtra : undefined}
      onSelect={item =>
        onSelectCustom({id: item.uri, name: bareName(item.record.name)})
      }
    />
  )

  // Web already scrolls the custom tab and has a full Unicode tab.
  if (!onSelectUnicode) return grid

  return (
    <View style={[a.gap_sm, a.p_sm, a.flex_shrink]}>
      <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
        {QUICK_REACTIONS.map(emoji => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={emoji}
            accessibilityHint=""
            key={emoji}
            onPress={() => onSelectUnicode(emoji)}
            style={({hovered, pressed}) => [
              a.px_sm,
              a.py_xs,
              a.rounded_md,
              a.transition_all,
              (hovered || pressed) && t.atoms.bg_contrast_25,
              {transform: [{scale: pressed ? 0.9 : hovered ? 1.1 : 1}]},
            ]}>
            <Text style={[a.text_xl]}>{emoji}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        style={{maxHeight: 260}}>
        {grid}
      </ScrollView>
    </View>
  )
}
