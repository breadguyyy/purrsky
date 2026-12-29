import {useState} from 'react'
import {ScrollView, TextInput, View} from 'react-native'
import {Image} from 'expo-image'
import {type EmojiView} from '@colibri-social/sdk/emoji'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Text} from '#/components/Typography'
import {HoverPressable as Pressable} from './HoverPressable'

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🎉']

/**
 * The emoji picker used by both the message composer and reaction popover.
 */
export function EmojiPickerPanel({
  customEmojis,
  onSelectUnicode,
  onSelectCustom,
  showQuick = true,
}: {
  customEmojis: readonly EmojiView[]
  onSelectUnicode: (emoji: string) => void
  onSelectCustom: (emoji: EmojiView) => void
  showQuick?: boolean
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const filtered = customEmojis.filter(
    emoji =>
      !q ||
      emoji.name.toLowerCase().includes(q) ||
      (emoji.alt ?? '').toLowerCase().includes(q),
  )

  return (
    <View style={[a.gap_sm, a.p_sm]}>
      <TextInput
        accessibilityLabel={l`Search emoji`}
        accessibilityHint=""
        value={query}
        onChangeText={setQuery}
        placeholder={l`Search emoji`}
        placeholderTextColor={t.atoms.text_contrast_medium.color}
        style={[
          a.p_sm,
          a.rounded_md,
          t.atoms.bg_contrast_25,
          t.atoms.text,
        ]}
      />
      {showQuick ? (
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
      ) : null}
      <ScrollView
        style={{maxHeight: 220}}
        contentContainerStyle={[a.flex_row, a.flex_wrap, a.gap_xs]}>
        {filtered.map(emoji => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={emoji.alt || emoji.name}
            accessibilityHint=""
            key={emoji.id}
            onPress={() => onSelectCustom(emoji)}
            style={({hovered, pressed}) => [
              a.align_center,
              a.justify_center,
              a.rounded_md,
              a.transition_all,
              {width: 40, height: 40},
              (hovered || pressed) && t.atoms.bg_contrast_25,
              {transform: [{scale: pressed ? 0.9 : hovered ? 1.1 : 1}]},
            ]}>
            {emoji.image ? (
              <Image
                source={{uri: emoji.image}}
                style={{width: 28, height: 28}}
                contentFit="contain"
                accessibilityIgnoresInvertColors
              />
            ) : (
              <Text style={[a.text_xs]}>:{emoji.name}:</Text>
            )}
          </Pressable>
        ))}
      </ScrollView>
      {!filtered.length ? (
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          <Trans>No custom emoji yet.</Trans>
        </Text>
      ) : null}
    </View>
  )
}
