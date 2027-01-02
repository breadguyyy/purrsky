import Emojis, {type EmojiMartData} from '@emoji-mart/data'

import {
  hasEmojiShortcodeCandidate,
  replaceEmojiShortcodes,
  resolveEmojiShortcode,
} from '../emoji-shortcodes'

const data = Emojis as EmojiMartData

describe('emoji-shortcodes', () => {
  it('detects shortcode candidates quickly', () => {
    expect(hasEmojiShortcodeCandidate('hello world')).toBe(false)
    expect(hasEmojiShortcodeCandidate('12:30')).toBe(false)
    expect(hasEmojiShortcodeCandidate('hello :sob:')).toBe(true)
    expect(hasEmojiShortcodeCandidate(':+1:')).toBe(true)
  })

  it('resolves canonical shortcodes, aliases, and skin tones', () => {
    expect(resolveEmojiShortcode('sob', data)).toBe('😭')
    expect(resolveEmojiShortcode('fire', data)).toBe('🔥')
    expect(resolveEmojiShortcode('+1', data)).toBe('👍')
    expect(resolveEmojiShortcode('100', data)).toBe('💯')
    expect(resolveEmojiShortcode('thumbsup', data)).toBe('👍')
    expect(resolveEmojiShortcode('tada', data)).toBe('🎉')
    expect(resolveEmojiShortcode('+1', data, 3)).toBe('👍🏼')
    expect(resolveEmojiShortcode('not_a_real_emoji', data)).toBeUndefined()
  })

  it('replaces standalone, chained, and skin-tone shortcodes', () => {
    expect(replaceEmojiShortcodes('mood :sob:', data)).toBe('mood 😭')
    expect(replaceEmojiShortcodes(':fire::sob:', data)).toBe('🔥😭')
    expect(replaceEmojiShortcodes('nice :+1::skin-tone-3:!', data)).toBe(
      'nice 👍🏼!',
    )
    expect(replaceEmojiShortcodes(':thumbsup: :tada:', data)).toBe('👍 🎉')
    expect(replaceEmojiShortcodes('unknown :not_a_real_emoji:', data)).toBe(
      'unknown :not_a_real_emoji:',
    )
  })

  it('preserves escaped shortcodes, URLs, AT-URIs, namespaces, and timestamps', () => {
    expect(replaceEmojiShortcodes('\\:fire:', data)).toBe('\\:fire:')
    expect(replaceEmojiShortcodes('\\\\:fire:', data)).toBe('\\\\🔥')
    expect(replaceEmojiShortcodes('https://foo.bar/a:b:c', data)).toBe(
      'https://foo.bar/a:b:c',
    )
    expect(replaceEmojiShortcodes('at://did:plc:123:456', data)).toBe(
      'at://did:plc:123:456',
    )
    expect(replaceEmojiShortcodes('std::vector:test:', data)).toBe(
      'std::vector:test:',
    )
    expect(replaceEmojiShortcodes('12:30:00', data)).toBe('12:30:00')
    expect(replaceEmojiShortcodes('word:fire:word', data)).toBe(
      'word:fire:word',
    )
    expect(replaceEmojiShortcodes('https://host:80:443', data)).toBe(
      'https://host:80:443',
    )
  })

  it('returns input unchanged when data is null', () => {
    expect(replaceEmojiShortcodes('hi :fire:', null)).toBe('hi :fire:')
  })
})
