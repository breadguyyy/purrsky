import {type RichText} from '@bsky/sdk/richtext'
import {type EmojiMartData} from '@emoji-mart/data'

import {replaceEmojiShortcodes} from '#/lib/strings/emoji-shortcodes'
import {isOnlyEmoji} from '#/alf/typography'
import {getBluemojiFacet} from '#/features/bluemoji/util'

/** Count custom emoji as emoji, rather than their potentially long aliases. */
export function isOnlyEmojiRichText(
  richText: RichText,
  emojiData?: Pick<EmojiMartData, 'emojis' | 'aliases'> | null,
) {
  const text = [...richText.segments()]
    .map(segment => {
      if (
        !segment.link &&
        !segment.mention &&
        !segment.tag &&
        segment.facet?.features.some(feature => getBluemojiFacet(feature))
      ) {
        return '😀'
      }
      if (emojiData && !segment.link && !segment.mention && !segment.tag) {
        return replaceEmojiShortcodes(segment.text, emojiData)
      }
      return segment.text
    })
    .join('')
    .replace(/\s/gu, '')
  return isOnlyEmoji(text)
}
