import {useState} from 'react'
import {
  Linking,
  type StyleProp,
  Text as RNText,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {type Facet} from '@colibri-social/sdk'
import {type EmojiView} from '@colibri-social/sdk/emoji'
import {useLingui} from '@lingui/react/macro'

import {
  hasEmojiShortcodeCandidate,
  replaceEmojiShortcodes,
  useEmojiShortcodeData,
} from '#/lib/strings/emoji-shortcodes'
import {atoms as a, useTheme} from '#/alf'
import {Text} from '#/components/Typography'
import {InlineBluemoji} from '#/features/bluemoji/InlineBluemoji'
import {InlineImage} from '#/features/bluemoji/InlineImage'
import {type BluemojiRef} from '#/features/bluemoji/util'
import {
  blockFeature,
  buildRichTextSegments,
  groupSegments,
  kindOf,
  type RichTextFeature,
  type RichTextSegment,
} from './segments'

const BLUEMOJI_ITEM_COLLECTION = 'blue.moji.collection.item'
const BASE_EMOJI_SIZE = 13.1

function bluemojiClaimFromCustomEmoji(
  uri: string,
  fallbackText: string,
): BluemojiRef | undefined {
  try {
    const parsed = new AtUri(uri)
    if (
      parsed.collection !== BLUEMOJI_ITEM_COLLECTION ||
      !parsed.host.startsWith('did:')
    ) {
      return undefined
    }
    return {
      did: parsed.host,
      name: fallbackText.replace(/^:+|:+$/g, '') || parsed.rkey,
      record: {uri},
    }
  } catch {
    return undefined
  }
}

function customEmojiKey(features: RichTextFeature[]) {
  const feature = features.find(item => kindOf(item) === 'customEmoji')
  if (!feature || !('uri' in feature) || typeof feature.uri !== 'string') {
    return undefined
  }
  return feature.uri
}

/**
 * Colibri clients can split a custom emoji's range with overlapping marks. An
 * emoji is one attachment, so coalesce adjacent segments that name the same
 * emoji before rendering.
 */
function mergeCustomEmojiSegments(segments: RichTextSegment[]) {
  const merged: RichTextSegment[] = []
  for (const segment of segments) {
    const previous = merged[merged.length - 1]
    const key = customEmojiKey(segment.features)
    if (previous && key && key === customEmojiKey(previous.features)) {
      const sameBlock =
        blockFeature(previous.features) === blockFeature(segment.features)
      const previousSpoiler = previous.features.some(
        feature => kindOf(feature) === 'spoiler',
      )
      const currentSpoiler = segment.features.some(
        feature => kindOf(feature) === 'spoiler',
      )
      if (sameBlock && previousSpoiler === currentSpoiler) {
        merged[merged.length - 1] = {
          start: previous.start,
          end: segment.end,
          text: previous.text + segment.text,
          features: previous.features,
        }
        continue
      }
    }
    merged.push(segment)
  }
  return merged
}

const MARKS = ['bold', 'italic', 'underline', 'strikethrough', 'code'] as const
const MARK_PRIORITY = new Map(MARKS.map((kind, index) => [kind, index]))

export type RichTextProps = {
  text: string
  facets?: readonly Facet[]
  customEmojis?: ReadonlyMap<string, EmojiView>
  onMention?: (did: string) => void
  onChannel?: (channel: string) => void
  onRole?: (role: string) => void
  onLink?: (uri: string) => void
}

/**
 * Renders Colibri facet rich text. Block features wrap the line in a View;
 * inline marks nest bold/italic/underline/strike/code, then link, then spoiler.
 */
export function RichTextView({
  text,
  facets,
  customEmojis,
  onMention,
  onChannel,
  onRole,
  onLink,
}: RichTextProps) {
  const groups = groupSegments(
    mergeCustomEmojiSegments(buildRichTextSegments(text, facets)),
  )

  const listNumbers = new Map<number, number>()
  const listCounters: number[] = []
  let previousWasList = false
  groups.forEach((group, index) => {
    const kind = group.block ? kindOf(group.block) : ''
    if (kind !== 'list' || !group.block) {
      previousWasList = false
      listCounters.length = 0
      return
    }
    const ordered = 'ordered' in group.block && Boolean(group.block.ordered)
    const indent =
      'indent' in group.block && typeof group.block.indent === 'number'
        ? group.block.indent
        : 0
    if (!previousWasList) listCounters.length = 0
    if (ordered) {
      listCounters[indent] = (listCounters[indent] ?? 0) + 1
      listNumbers.set(index, listCounters[indent])
    } else {
      listCounters[indent] = 0
    }
    previousWasList = true
  })

  return (
    <View style={[a.gap_xs]}>
      {groups.map((group, index) => (
        <RichTextBlock
          key={`${index}:${group.segments[0]?.start ?? 0}`}
          block={group.block}
          listNumber={listNumbers.get(index)}
          segments={group.segments}
          customEmojis={customEmojis}
          onMention={onMention}
          onChannel={onChannel}
          onRole={onRole}
          onLink={onLink}
        />
      ))}
    </View>
  )
}

function RichTextBlock({
  block,
  listNumber,
  segments,
  customEmojis,
  onMention,
  onChannel,
  onRole,
  onLink,
}: {
  block: RichTextFeature | undefined
  listNumber?: number
  segments: RichTextSegment[]
  customEmojis?: ReadonlyMap<string, EmojiView>
  onMention?: (did: string) => void
  onChannel?: (channel: string) => void
  onRole?: (role: string) => void
  onLink?: (uri: string) => void
}) {
  const t = useTheme()
  const kind = block ? kindOf(block) : ''
  const listBlock = kind === 'list' ? block : undefined
  const listOrdered =
    listBlock && 'ordered' in listBlock && Boolean(listBlock.ordered)
  const listIndent =
    listBlock && 'indent' in listBlock && typeof listBlock.indent === 'number'
      ? listBlock.indent
      : 0
  const headingLevel =
    block && 'level' in block && typeof block.level === 'number'
      ? block.level
      : 2
  const blockStyle: StyleProp<ViewStyle> =
    kind === 'quote'
      ? [a.pl_md, {borderLeftWidth: 3, borderLeftColor: t.palette.primary_500}]
      : kind === 'codeblock'
        ? [a.p_sm, a.rounded_sm, t.atoms.bg_contrast_25]
        : []
  const textStyle: StyleProp<TextStyle> =
    kind === 'heading'
      ? [a.font_bold, {fontSize: headingLevel === 1 ? 20 : 16}]
      : kind === 'subtext'
        ? [a.text_xs, t.atoms.text_contrast_medium]
        : []
  const emojiSize =
    kind === 'heading'
      ? headingLevel === 1
        ? 20
        : 16
      : kind === 'subtext'
        ? 11.3
        : BASE_EMOJI_SIZE

  const isCodeBlock = kind === 'codeblock'
  const content = segments.map(segment => (
    <RichTextInline
      key={`${segment.start}:${segment.end}`}
      segment={segment}
      customEmojis={customEmojis}
      emojiSize={emojiSize}
      isCodeBlock={isCodeBlock}
      onMention={onMention}
      onChannel={onChannel}
      onRole={onRole}
      onLink={onLink}
    />
  ))

  if (listBlock) {
    return (
      <View
        style={[
          a.flex_row,
          a.align_start,
          {paddingLeft: listIndent * 16},
        ]}>
        <Text
          style={[
            textStyle,
            {width: 22, marginRight: 6, textAlign: 'right'},
          ]}>
          {listOrdered ? `${listNumber ?? 1}.` : '•'}
        </Text>
        <Text style={[a.flex_1, textStyle]}>{content}</Text>
      </View>
    )
  }

  return (
    <View style={blockStyle}>
      <Text
        style={[
          textStyle,
          kind === 'codeblock' && {fontFamily: 'monospace'},
        ]}>
        {content}
      </Text>
    </View>
  )
}

function RichTextInline({
  segment,
  customEmojis,
  emojiSize,
  isCodeBlock,
  onMention,
  onChannel,
  onRole,
  onLink,
}: {
  segment: RichTextSegment
  customEmojis?: ReadonlyMap<string, EmojiView>
  emojiSize: number
  isCodeBlock?: boolean
  onMention?: (did: string) => void
  onChannel?: (channel: string) => void
  onRole?: (role: string) => void
  onLink?: (uri: string) => void
}) {
  const t = useTheme()
  const {i18n} = useLingui()
  const [revealed, setRevealed] = useState(false)
  const features = segment.features

  const find = (kind: string) => features.find(feature => kindOf(feature) === kind)
  const channel = find('channel')
  const mention = find('mention')
  const role = find('role')
  const time = find('time')
  const customEmoji = find('customEmoji')
  const customEmojiUri =
    customEmoji && 'uri' in customEmoji && typeof customEmoji.uri === 'string'
      ? customEmoji.uri
      : undefined
  const link = find('link')
  const spoiler = find('spoiler')
  const isCode = Boolean(isCodeBlock) || Boolean(find('code'))
  const emojiData = useEmojiShortcodeData(
    !isCode &&
      !channel &&
      !mention &&
      !role &&
      !time &&
      !customEmoji &&
      !link &&
      hasEmojiShortcodeCandidate(segment.text),
  )

  let content: React.ReactNode =
    !isCode && !channel && !mention && !role && !time && !customEmoji && !link
      ? replaceEmojiShortcodes(segment.text, emojiData)
      : segment.text
  let onPress: (() => void) | undefined

  if (channel && 'channel' in channel) {
    onPress = () => onChannel?.(channel.channel)
  } else if (mention && 'did' in mention) {
    onPress = () => onMention?.(mention.did)
  } else if (role && 'role' in role) {
    onPress = () => onRole?.(role.role)
  } else if (time && 'datetime' in time) {
    const style = 'style' in time ? time.style : undefined
    const options =
      style === 'time-short'
        ? {timeStyle: 'short' as const}
        : style === 'time-long'
          ? {timeStyle: 'medium' as const}
          : style === 'date-short'
            ? {dateStyle: 'short' as const}
            : style === 'date-long'
              ? {dateStyle: 'long' as const}
              : style === 'datetime-short'
                ? {dateStyle: 'short' as const, timeStyle: 'short' as const}
                : style === 'datetime-long'
                  ? {dateStyle: 'long' as const, timeStyle: 'short' as const}
                  : {dateStyle: 'medium' as const}
    content = i18n.date(new Date(time.datetime), options)
  } else if (customEmoji && customEmojiUri) {
    const bluemojiClaim = bluemojiClaimFromCustomEmoji(
      customEmojiUri,
      segment.text,
    )
    const resolved = customEmojis?.get(customEmojiUri)
    const literal = features.some(feature => kindOf(feature) === 'code')
    if ((!spoiler || revealed) && !literal) {
      if (bluemojiClaim) {
        return (
          <InlineBluemoji
            claim={bluemojiClaim}
            fallbackText={segment.text}
            size={emojiSize}
          />
        )
      }
      if (resolved?.image && !link) {
        return (
          <InlineImage
            source={{uri: resolved.image}}
            size={emojiSize}
            contentFit="contain"
            accessibilityLabel={resolved.alt?.trim() || resolved.name}
            accessibilityHint={undefined}
          />
        )
      }
    }
    content = segment.text || `:${customEmojiUri.split('/').pop()}:`
  } else if (link && 'uri' in link) {
    onPress = () => {
      if (onLink) onLink(link.uri)
      else void Linking.openURL(link.uri)
    }
  }

  if (spoiler && !revealed) {
    content = '•'.repeat(Math.max(3, Math.min(12, segment.text.length)))
    onPress = () => setRevealed(true)
  }

  const markKinds = features
    .map(kindOf)
    .filter(kind => MARK_PRIORITY.has(kind as (typeof MARKS)[number]))
    .sort(
      (left, right) =>
        (MARK_PRIORITY.get(left as (typeof MARKS)[number]) ?? 0) -
        (MARK_PRIORITY.get(right as (typeof MARKS)[number]) ?? 0),
    )
  const uniqueMarks = [...new Set(markKinds)]
  const hasSpoiler = !!spoiler

  let node: React.ReactNode = (
    <RNText
      style={[
        channel || mention || role || link ? {color: t.palette.primary_500} : null,
        customEmoji ? {fontWeight: '600'} : null,
        onPress ? {textDecorationLine: 'underline'} : null,
      ]}
      onPress={onPress}>
      {content}
    </RNText>
  )
  if (hasSpoiler && revealed) {
    node = <RNText>{node}</RNText>
  }
  for (const mark of [...uniqueMarks].reverse()) {
    const markStyle =
      mark === 'bold'
        ? a.font_bold
        : mark === 'italic'
          ? {fontStyle: 'italic' as const}
          : mark === 'underline'
            ? {textDecorationLine: 'underline' as const}
            : mark === 'strikethrough'
              ? {textDecorationLine: 'line-through' as const}
              : mark === 'code'
                ? {fontFamily: 'monospace', backgroundColor: t.atoms.bg_contrast_25.backgroundColor}
                : null
    node = <RNText style={markStyle}>{node}</RNText>
  }
  if (hasSpoiler) {
    node = (
      <RNText
        style={!revealed ? {backgroundColor: t.atoms.bg_contrast_50.backgroundColor} : null}
        onPress={() => setRevealed(true)}>
        {node}
      </RNText>
    )
  }
  return <>{node}</>
}
