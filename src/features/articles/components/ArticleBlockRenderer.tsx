import {useMemo} from 'react'
import {Pressable, ScrollView, View} from 'react-native'
import {Image} from 'expo-image'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {useLingui} from '@lingui/react/macro'

import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {SHARP_CORNERS} from '#/lib/shapes'
import {
  hasEmojiShortcodeCandidate,
  replaceEmojiShortcodes,
  useEmojiShortcodeData,
} from '#/lib/strings/emoji-shortcodes'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {usePostQuery} from '#/state/queries/post'
import {TimeElapsed} from '#/view/com/util/TimeElapsed'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {HighlightedCode} from '#/components/HighlightedCode'
import {Globe_Stroke2_Corner0_Rounded as GlobeIcon} from '#/components/icons/Globe'
import {Bubble_Stroke2_Corner2_Rounded as PostIcon} from '#/components/icons/Bubble'
import {useLightboxControls} from '#/components/Lightbox/state'
import {type ImageSource} from '#/components/Lightbox/types'
import {Link} from '#/components/Link'
import {RichText} from '#/components/RichText'
import {Text} from '#/components/Typography'
import {
  type ArticleBlock,
  type ArticleListItem,
  type InlineSpan,
} from '../types'
import {parseAtRecordUri} from '../url'

function InlineSpans({
  spans,
  baseStyle,
}: {
  spans: readonly InlineSpan[]
  baseStyle?: object[]
}) {
  const t = useTheme()
  const openLink = useOpenLink()
  const hasCandidate = useMemo(
    () =>
      spans.some(
        span =>
          !span.link &&
          !span.mentionDid &&
          !span.marks?.includes('code') &&
          hasEmojiShortcodeCandidate(span.text),
      ),
    [spans],
  )
  const emojiData = useEmojiShortcodeData(hasCandidate)

  return (
    <Text selectable style={baseStyle}>
      {spans.map((span, idx) => {
        const marks = new Set(span.marks ?? [])
        const spanStyle: object[] = []
        if (marks.has('bold')) spanStyle.push({fontWeight: '700'})
        if (marks.has('italic')) spanStyle.push({fontStyle: 'italic'})
        if (marks.has('code')) {
          spanStyle.push({
            fontFamily: 'monospace',
            backgroundColor: t.palette.contrast_50,
            fontSize: 14,
          })
        }
        const decorations: Array<'underline' | 'line-through'> = []
        if (marks.has('underline')) decorations.push('underline')
        if (marks.has('strikethrough')) decorations.push('line-through')
        if (decorations.length > 0) {
          spanStyle.push({textDecorationLine: decorations.join(' ')})
        }
        if (marks.has('highlight')) {
          spanStyle.push({backgroundColor: t.palette.primary_100})
        }

        if (span.link) {
          return (
            <Text
              key={idx}
              style={[
                ...spanStyle,
                {color: t.palette.primary_500, textDecorationLine: 'underline'},
              ]}
              onPress={() => void openLink(span.link!)}>
              {span.text}
            </Text>
          )
        }
        if (span.mentionDid) {
          return (
            <Link
              key={idx}
              to={`/profile/${encodeURIComponent(span.mentionDid)}`}
              label={span.text}>
              <Text style={[...spanStyle, {color: t.palette.primary_500}]}>
                {span.text}
              </Text>
            </Link>
          )
        }
        const renderedText = marks.has('code')
          ? span.text
          : replaceEmojiShortcodes(span.text, emojiData)
        return (
          <Text key={idx} style={spanStyle}>
            {renderedText}
          </Text>
        )
      })}
    </Text>
  )
}

function ListItemsView({
  items,
  ordered,
  depth = 0,
}: {
  items: readonly ArticleListItem[]
  ordered: boolean
  depth?: number
}) {
  const t = useTheme()
  return (
    <View style={[a.gap_xs, depth > 0 && {paddingLeft: 18, marginTop: 4}]}>
      {items.map((item, idx) => (
        <View key={idx} style={[a.gap_2xs]}>
          <View style={[a.flex_row, a.align_start, a.gap_sm]}>
            <Text
              style={[
                a.text_md,
                a.leading_normal,
                t.atoms.text_contrast_medium,
                {minWidth: ordered ? 20 : 12},
              ]}>
              {typeof item.checked === 'boolean'
                ? item.checked
                  ? '☑'
                  : '☐'
                : ordered
                  ? `${idx + 1}.`
                  : '•'}
            </Text>
            <View style={[a.flex_1]}>
              <InlineSpans
                spans={item.spans}
                baseStyle={[a.text_md, a.leading_normal, t.atoms.text]}
              />
            </View>
          </View>
          {item.children && item.children.length > 0 ? (
            <ListItemsView
              items={item.children}
              ordered={ordered}
              depth={depth + 1}
            />
          ) : null}
        </View>
      ))}
    </View>
  )
}

function ArticleBskyPostEmbed({
  uri,
  sharp,
}: {
  uri: string
  sharp: typeof SHARP_CORNERS | false
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const parsed = parseAtRecordUri(uri)
  const postTo = parsed
    ? `/profile/${encodeURIComponent(parsed.did)}/post/${encodeURIComponent(parsed.rkey)}`
    : undefined
  const {data: post} = usePostQuery(uri)

  const record = post?.record as
    | {text?: string; facets?: unknown[]; createdAt?: string}
    | undefined
  const richText = useMemo(() => {
    const text = typeof record?.text === 'string' ? record.text.trim() : ''
    if (!text) return undefined
    if (Array.isArray(record?.facets) && record.facets.length > 0) {
      return new RichTextAPI({
        text,
        facets: record.facets as ConstructorParameters<
          typeof RichTextAPI
        >[0]['facets'],
      })
    }
    const rt = new RichTextAPI({text})
    rt.detectFacetsWithoutResolution()
    return rt
  }, [record?.text, record?.facets])

  const firstThumb = (
    post?.embed as {images?: Array<{thumb?: string}>} | undefined
  )?.images?.[0]?.thumb

  const cardStyle = [
    a.p_md,
    a.rounded_md,
    a.border,
    t.atoms.border_contrast_low,
    t.atoms.bg_contrast_25,
    a.gap_xs,
    sharp,
  ]

  const card = post ? (
    <View style={cardStyle}>
      <View style={[a.flex_row, a.align_center, a.gap_xs]}>
        <UserAvatar
          type="user"
          size={20}
          avatar={post.author.avatar}
          did={post.author.did}
        />
        <Text
          numberOfLines={1}
          style={[a.text_xs, a.font_bold, t.atoms.text, a.flex_shrink]}>
          {post.author.displayName || `@${post.author.handle}`}
        </Text>
        <Text
          numberOfLines={1}
          style={[a.text_xs, t.atoms.text_contrast_medium, a.flex_shrink]}>
          @{post.author.handle}
        </Text>
        {post.indexedAt ? (
          <>
            <Text style={[a.text_xs, t.atoms.text_contrast_low]}>·</Text>
            <TimeElapsed timestamp={post.indexedAt}>
              {({timeElapsed}) => (
                <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                  {timeElapsed}
                </Text>
              )}
            </TimeElapsed>
          </>
        ) : null}
      </View>
      {richText ? (
        <RichText
          value={richText}
          numberOfLines={6}
          style={[a.text_sm, a.leading_snug]}
        />
      ) : null}
      {firstThumb ? (
        <Image
          source={{uri: firstThumb}}
          accessibilityIgnoresInvertColors
          contentFit="cover"
          style={[a.w_full, a.rounded_sm, {height: 160}]}
        />
      ) : null}
    </View>
  ) : (
    <View
      style={[
        a.p_md,
        a.rounded_md,
        a.border,
        t.atoms.border_contrast_low,
        t.atoms.bg_contrast_25,
        a.flex_row,
        a.align_center,
        a.gap_sm,
        sharp,
      ]}>
      <PostIcon size="sm" style={{color: t.palette.primary_500}} />
      <Text
        numberOfLines={1}
        style={[
          a.text_sm,
          a.font_semi_bold,
          {color: t.palette.primary_500},
          a.flex_1,
        ]}>
        {l`View embedded Bluesky post`}
      </Text>
    </View>
  )

  if (postTo) {
    return (
      <Link
        to={postTo}
        label={
          post?.author.handle
            ? l`View post by @${post.author.handle}`
            : l`View embedded Bluesky post`
        }>
        {card}
      </Link>
    )
  }
  return card
}

export function ArticleBlockRenderer({
  blocks,
}: {
  blocks: readonly ArticleBlock[]
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()
  const {openLightbox} = useLightboxControls()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS

  const imageSources = useMemo<ImageSource[]>(() => {
    const out: ImageSource[] = []
    for (const block of blocks) {
      if (block.kind === 'image') {
        const dims = block.aspectRatio ?? null
        out.push({
          uri: block.src,
          thumbUri: block.src,
          dimensions: dims,
          thumbDimensions: dims,
          thumbRect: null,
          alt: block.alt,
          type: 'image',
        })
      }
    }
    return out
  }, [blocks])

  let imageCounter = 0

  return (
    <View style={[a.gap_md]}>
      {blocks.map((block, index) => {
        if (block.kind === 'heading') {
          const sizeStyle =
            block.level === 1
              ? a.text_2xl
              : block.level === 2
                ? a.text_xl
                : block.level === 3
                  ? a.text_lg
                  : a.text_md
          return (
            <View key={index} style={[block.level <= 2 && a.pt_sm]}>
              <InlineSpans
                spans={block.spans}
                baseStyle={[sizeStyle, a.font_bold, a.leading_snug, t.atoms.text]}
              />
            </View>
          )
        }

        if (block.kind === 'paragraph') {
          return (
            <InlineSpans
              key={index}
              spans={block.spans}
              baseStyle={[
                a.text_md,
                a.leading_normal,
                t.atoms.text,
                {fontSize: 16.5, lineHeight: 26},
              ]}
            />
          )
        }

        if (block.kind === 'blockquote') {
          return (
            <View
              key={index}
              style={[
                a.pl_md,
                a.pr_md,
                a.py_sm,
                t.atoms.bg_contrast_25,
                {
                  borderLeftWidth: 3,
                  borderLeftColor: t.palette.primary_400,
                  borderTopRightRadius: 8,
                  borderBottomRightRadius: 8,
                },
              ]}>
              <InlineSpans
                spans={block.spans}
                baseStyle={[
                  a.text_md,
                  a.leading_normal,
                  a.italic,
                  t.atoms.text_contrast_high,
                ]}
              />
            </View>
          )
        }

        if (block.kind === 'callout') {
          return (
            <View
              key={index}
              style={[
                a.p_md,
                a.rounded_md,
                a.border,
                t.atoms.border_contrast_low,
                {backgroundColor: t.palette.primary_25},
                a.gap_xs,
                sharp,
              ]}>
              {block.title ? (
                <Text style={[a.text_sm, a.font_bold, t.atoms.text]}>
                  {block.title}
                </Text>
              ) : null}
              <InlineSpans
                spans={block.spans}
                baseStyle={[a.text_sm, a.leading_normal, t.atoms.text]}
              />
            </View>
          )
        }

        if (block.kind === 'code') {
          return (
            <View
              key={index}
              style={[
                a.rounded_md,
                a.border,
                a.overflow_hidden,
                t.atoms.border_contrast_low,
                t.atoms.bg_contrast_25,
                sharp,
              ]}>
              {block.language ? (
                <View
                  style={[
                    a.px_sm,
                    a.py_2xs,
                    a.border_b,
                    t.atoms.border_contrast_low,
                    t.atoms.bg_contrast_50,
                  ]}>
                  <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
                    {block.language}
                  </Text>
                </View>
              ) : null}
              <ScrollView horizontal contentContainerStyle={[a.p_md]}>
                <HighlightedCode
                  code={block.code}
                  language={block.language ?? ''}
                  selectable
                  style={[
                    a.text_sm,
                    {backgroundColor: 'transparent', lineHeight: 20},
                  ]}
                />
              </ScrollView>
            </View>
          )
        }

        if (block.kind === 'list') {
          return (
            <ListItemsView
              key={index}
              items={block.items}
              ordered={block.ordered}
            />
          )
        }

        if (block.kind === 'hr') {
          return (
            <View key={index} style={[a.py_sm, a.align_center]}>
              <Text
                style={[
                  a.text_sm,
                  t.atoms.text_contrast_low,
                  {letterSpacing: 8},
                ]}>
                •••
              </Text>
            </View>
          )
        }

        if (block.kind === 'image') {
          const lightboxIndex = imageCounter++
          const ratio =
            block.aspectRatio && block.aspectRatio.height > 0
              ? Math.min(2.2, Math.max(0.55, block.aspectRatio.width / block.aspectRatio.height))
              : 16 / 10
          return (
            <View key={index} style={[a.gap_xs]}>
              <Pressable
                accessibilityRole="imagebutton"
                accessibilityLabel={block.alt || l`Article image`}
                onPress={() =>
                  openLightbox({images: imageSources, index: lightboxIndex})
                }
                style={[
                  a.w_full,
                  a.overflow_hidden,
                  a.rounded_md,
                  a.border,
                  t.atoms.border_contrast_low,
                  t.atoms.bg_contrast_25,
                  {aspectRatio: ratio, maxHeight: 420},
                  sharp,
                ]}>
                <Image
                  source={{uri: block.src}}
                  accessibilityIgnoresInvertColors
                  contentFit="cover"
                  style={[a.w_full, a.h_full]}
                />
              </Pressable>
              {block.alt ? (
                <Text
                  style={[
                    a.text_xs,
                    a.text_center,
                    t.atoms.text_contrast_medium,
                  ]}>
                  {block.alt}
                </Text>
              ) : null}
            </View>
          )
        }

        if (block.kind === 'website') {
          const domain = toNiceDomain(block.uri)
          return (
            <Pressable
              key={index}
              accessibilityRole="link"
              accessibilityLabel={block.title || domain}
              onPress={() => void openLink(block.uri)}
              style={[
                a.rounded_md,
                a.border,
                a.overflow_hidden,
                a.flex_row,
                t.atoms.border_contrast_low,
                t.atoms.bg_contrast_25,
                sharp,
              ]}>
              <View style={[a.flex_1, a.p_md, a.gap_2xs, a.justify_center]}>
                <View style={[a.flex_row, a.align_center, a.gap_xs]}>
                  <GlobeIcon size="xs" style={t.atoms.text_contrast_medium} />
                  <Text
                    numberOfLines={1}
                    style={[a.text_xs, t.atoms.text_contrast_medium, a.flex_shrink]}>
                    {domain}
                  </Text>
                </View>
                {block.title ? (
                  <Text
                    numberOfLines={2}
                    style={[a.text_sm, a.font_semi_bold, a.leading_snug]}>
                    {block.title}
                  </Text>
                ) : null}
                {block.description ? (
                  <Text
                    numberOfLines={2}
                    style={[a.text_xs, a.leading_snug, t.atoms.text_contrast_medium]}>
                    {block.description}
                  </Text>
                ) : null}
              </View>
              {block.thumb ? (
                <Image
                  source={{uri: block.thumb}}
                  accessibilityIgnoresInvertColors
                  contentFit="cover"
                  style={[{width: 88, minHeight: 80}]}
                />
              ) : null}
            </Pressable>
          )
        }

        if (block.kind === 'bskyPost') {
          return (
            <ArticleBskyPostEmbed
              key={index}
              uri={block.uri}
              sharp={sharp}
            />
          )
        }

        return block.fallbackText ? (
          <View
            key={index}
            style={[
              a.p_sm,
              a.rounded_md,
              t.atoms.bg_contrast_25,
              sharp,
            ]}>
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {block.fallbackText}
            </Text>
          </View>
        ) : null
      })}
    </View>
  )
}
