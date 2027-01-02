import {useMemo, useState} from 'react'
import {Pressable, View} from 'react-native'
import {Image} from 'expo-image'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {Trans, useLingui} from '@lingui/react/macro'

import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {makeProfileLink} from '#/lib/routes/links'
import {SHARP_CORNERS} from '#/lib/shapes'
import {
  hasEmojiShortcodeCandidate,
  replaceEmojiShortcodes,
  useEmojiShortcodeData,
} from '#/lib/strings/emoji-shortcodes'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {TimeElapsed} from '#/view/com/util/TimeElapsed'
import {atoms as a, useTheme, utils} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {
  ArrowBottom_Stroke2_Corner0_Rounded as DownvoteIcon,
  ArrowOutOfBox_Stroke2_Corner0_Rounded as ShareIcon,
  ArrowTop_Stroke2_Corner0_Rounded as UpvoteIcon,
} from '#/components/icons/Arrow'
import {Bubble_Stroke2_Corner2_Rounded as CommentIcon} from '#/components/icons/Bubble'
import {StandardSite as StandardSiteIcon} from '#/components/icons/community/StandardSite'
import {Eye_Stroke2_Corner0_Rounded as EyeIcon} from '#/components/icons/Eye'
import {Globe_Stroke2_Corner0_Rounded as GlobeIcon} from '#/components/icons/Globe'
import {Pin_Filled_Corner0_Rounded as PinIcon} from '#/components/icons/Pin'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ExternalIcon} from '#/components/icons/Square'
import {useLightboxControls} from '#/components/Lightbox/state'
import {type ImageSource} from '#/components/Lightbox/types'
import {Link} from '#/components/Link'
import {RichText} from '#/components/RichText'
import {Text} from '#/components/Typography'
import {
  makeArticleReaderLink,
  parseAtRecordUri,
} from '#/features/articles/url'
import {type ForumVoteDirection} from '../api/write'
import {formatCompactCount, formatForumScore} from '../threadTree'
import {type ForumEmbed, type ForumImage, type ForumPost} from '../types'

function buildRichText(text: string, facets?: unknown[]): RichTextAPI {
  if (facets && facets.length > 0) {
    return new RichTextAPI({
      text,
      facets: facets as ConstructorParameters<typeof RichTextAPI>[0]['facets'],
    })
  }
  const rt = new RichTextAPI({text})
  rt.detectFacetsWithoutResolution()
  return rt
}

function toLightboxSources(images: readonly ForumImage[]): ImageSource[] {
  return images.map(img => {
    const dimensions = img.aspectRatio
      ? {width: img.aspectRatio.width, height: img.aspectRatio.height}
      : null
    return {
      uri: img.fullsize,
      thumbUri: img.thumb || img.fullsize,
      dimensions,
      thumbDimensions: dimensions,
      thumbRect: null,
      alt: img.alt,
      type: 'image',
    }
  })
}

export function ForumImageStrip({
  images,
  coverSensitive,
  sharp,
}: {
  images: readonly ForumImage[]
  coverSensitive?: boolean
  sharp?: typeof SHARP_CORNERS | false
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {openLightbox} = useLightboxControls()
  const [revealed, setRevealed] = useState(!coverSensitive)

  const sources = useMemo(() => toLightboxSources(images), [images])

  if (images.length === 0) return null

  if (!revealed) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={l`Show sensitive media`}
        onPress={() => setRevealed(true)}
        style={[
          a.rounded_md,
          a.border,
          t.atoms.border_contrast_low,
          t.atoms.bg_contrast_25,
          a.p_md,
          a.flex_row,
          a.align_center,
          a.justify_between,
          sharp,
        ]}>
        <View style={[a.flex_row, a.align_center, a.gap_sm]}>
          <EyeIcon size="sm" style={t.atoms.text_contrast_medium} />
          <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
            <Trans>Sensitive media hidden — tap to reveal</Trans>
          </Text>
        </View>
      </Pressable>
    )
  }

  const single = images.length === 1
  return (
    <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
      {images.slice(0, 4).map((img, index) => {
        const aspect =
          img.aspectRatio && img.aspectRatio.height > 0
            ? Math.min(
                2,
                Math.max(0.6, img.aspectRatio.width / img.aspectRatio.height),
              )
            : 16 / 9
        return (
          <Pressable
            key={`${img.thumb}-${index}`}
            accessibilityRole="imagebutton"
            accessibilityLabel={img.alt || l`Forum post image`}
            onPress={() => openLightbox({images: sources, index})}
            style={[
              a.overflow_hidden,
              a.rounded_md,
              a.border,
              t.atoms.border_contrast_low,
              t.atoms.bg_contrast_25,
              sharp,
              single
                ? [a.w_full, {aspectRatio: aspect, maxHeight: 360}]
                : {width: '48.5%', aspectRatio: 4 / 3},
            ]}>
            <Image
              source={{uri: img.thumb || img.fullsize}}
              accessibilityIgnoresInvertColors
              contentFit="cover"
              style={[a.w_full, a.h_full]}
            />
            {index === 3 && images.length > 4 && (
              <View
                style={[
                  a.absolute,
                  a.inset_0,
                  a.align_center,
                  a.justify_center,
                  {backgroundColor: 'rgba(0,0,0,0.55)'},
                ]}>
                <Text style={[a.text_lg, a.font_bold, {color: '#fff'}]}>
                  +{images.length - 4}
                </Text>
              </View>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

function ForumEmbedPreview({
  embed,
  coverSensitive,
  sharp,
}: {
  embed: ForumEmbed
  coverSensitive?: boolean
  sharp?: typeof SHARP_CORNERS | false
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()

  if (embed.kind === 'images') {
    return (
      <ForumImageStrip
        images={embed.images}
        coverSensitive={coverSensitive}
        sharp={sharp}
      />
    )
  }

  if (embed.kind === 'article') {
    const domain = embed.uri ? toNiceDomain(embed.uri) : undefined
    const articleParts = embed.articleUri
      ? parseAtRecordUri(embed.articleUri)
      : undefined
    const readerTo = articleParts
      ? makeArticleReaderLink({
          did: articleParts.did,
          rkey: articleParts.rkey,
          webUrl: embed.uri,
        })
      : undefined
    const cardStyle = [
      a.rounded_md,
      a.border,
      a.overflow_hidden,
      t.atoms.border_contrast_low,
      t.atoms.bg_contrast_25,
      sharp,
    ]
    const cardInner = (
      <>
        {embed.cover ? (
          <Image
            source={{uri: embed.cover}}
            accessibilityIgnoresInvertColors
            contentFit="cover"
            style={[a.w_full, {height: 156}]}
          />
        ) : null}
        <View style={[a.p_md, a.gap_xs]}>
          <View style={[a.flex_row, a.align_center, a.gap_xs]}>
            {embed.publication?.icon ? (
              <Image
                source={{uri: embed.publication.icon}}
                accessibilityIgnoresInvertColors
                contentFit="cover"
                style={[{width: 16, height: 16, borderRadius: 4}]}
              />
            ) : (
              <StandardSiteIcon size="xs" style={t.atoms.text_contrast_medium} />
            )}
            <Text
              numberOfLines={1}
              style={[
                a.text_xs,
                a.font_semi_bold,
                t.atoms.text_contrast_medium,
                a.flex_shrink,
              ]}>
              {embed.publication?.name ?? domain ?? l`Article`}
            </Text>
          </View>
          <Text numberOfLines={2} style={[a.text_md, a.font_bold, a.leading_snug]}>
            {embed.title}
          </Text>
          {embed.description ? (
            <Text
              numberOfLines={2}
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
              {embed.description}
            </Text>
          ) : null}
        </View>
      </>
    )

    if (readerTo) {
      return (
        <Link to={readerTo} label={embed.title} style={cardStyle}>
          {cardInner}
        </Link>
      )
    }

    return (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={embed.title}
        disabled={!embed.uri}
        onPress={() => {
          if (embed.uri) void openLink(embed.uri)
        }}
        style={cardStyle}>
        {cardInner}
      </Pressable>
    )
  }

  const domain = toNiceDomain(embed.uri)
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={embed.title || domain}
      onPress={() => void openLink(embed.uri)}
      style={[
        a.rounded_md,
        a.border,
        a.overflow_hidden,
        a.flex_row,
        t.atoms.border_contrast_low,
        t.atoms.bg_contrast_25,
        sharp,
      ]}>
      <View style={[a.flex_1, a.p_sm, a.gap_2xs, a.justify_center]}>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          <GlobeIcon size="xs" style={t.atoms.text_contrast_medium} />
          <Text
            numberOfLines={1}
            style={[a.text_xs, t.atoms.text_contrast_medium, a.flex_shrink]}>
            {domain}
          </Text>
        </View>
        {embed.title ? (
          <Text
            numberOfLines={2}
            style={[a.text_sm, a.font_semi_bold, a.leading_snug]}>
            {embed.title}
          </Text>
        ) : null}
        {embed.description ? (
          <Text
            numberOfLines={2}
            style={[a.text_xs, a.leading_snug, t.atoms.text_contrast_medium]}>
            {embed.description}
          </Text>
        ) : null}
      </View>
      {embed.thumb ? (
        <Image
          source={{uri: embed.thumb}}
          accessibilityIgnoresInvertColors
          contentFit="cover"
          style={[{width: 88, minHeight: 80}]}
        />
      ) : null}
    </Pressable>
  )
}

export function ForumPostCard({
  post,
  variant,
  showCommunity = true,
  onPressCommunity,
  onPressPost,
  viewerVote,
  voteDelta = 0,
  onVote,
  votePending,
  onShareToBsky,
}: {
  post: ForumPost
  variant: 'feed' | 'detail'
  showCommunity?: boolean
  onPressCommunity?: () => void
  onPressPost?: () => void
  viewerVote?: ForumVoteDirection
  voteDelta?: number
  onVote?: (dir: ForumVoteDirection | null) => void
  votePending?: boolean
  onShareToBsky?: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS
  const hasEmojiCandidate =
    hasEmojiShortcodeCandidate(post.title) ||
    (variant === 'feed' &&
      Boolean(post.text) &&
      hasEmojiShortcodeCandidate(post.text!))
  const emojiData = useEmojiShortcodeData(hasEmojiCandidate)

  const displayTitle = useMemo(
    () => replaceEmojiShortcodes(post.title, emojiData),
    [post.title, emojiData],
  )
  const displayFeedText = useMemo(
    () =>
      variant === 'feed' && post.text
        ? replaceEmojiShortcodes(post.text, emojiData)
        : undefined,
    [variant, post.text, emojiData],
  )

  const richText = useMemo(
    () => (post.text ? buildRichText(post.text, post.facets) : undefined),
    [post.text, post.facets],
  )

  const authorLabel = post.author.handle
    ? `@${post.author.handle}`
    : post.author.displayName || post.author.did
  const profileTo = makeProfileLink({
    did: post.author.did,
    handle: post.author.handle ?? post.author.did,
  })
  const coverSensitive = Boolean(post.nsfw || post.hasSelfLabels)

  const renderContent = (pressed = false) => (
    <View
      style={[
        a.px_lg,
        a.py_md,
        a.gap_sm,
        a.border_b,
        t.atoms.border_contrast_low,
        pressed ? t.atoms.bg_contrast_25 : t.atoms.bg,
      ]}>
      <View style={[a.flex_row, a.align_center, a.flex_wrap, a.gap_xs]}>
        {post.pinned ? (
          <PinIcon size="xs" style={{color: t.palette.primary_500}} />
        ) : null}
        {showCommunity ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={post.communityName}
            disabled={!onPressCommunity}
            onPress={onPressCommunity}
            style={[
              a.flex_row,
              a.align_center,
              a.gap_xs,
              a.px_xs,
              a.py_2xs,
              a.rounded_full,
              t.atoms.bg_contrast_25,
              a.flex_shrink,
            ]}>
            {post.communityAvatar ? (
              <Image
                source={{uri: post.communityAvatar}}
                accessibilityIgnoresInvertColors
                contentFit="cover"
                style={[{width: 16, height: 16, borderRadius: 4}]}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={[a.text_xs, a.font_bold, t.atoms.text, a.flex_shrink]}>
              {post.communityName}
            </Text>
          </Pressable>
        ) : null}
        <Link to={profileTo} label={authorLabel}>
          <Text
            numberOfLines={1}
            style={[a.text_xs, t.atoms.text_contrast_medium, a.flex_shrink]}>
            {authorLabel}
          </Text>
        </Link>
        <Text style={[a.text_xs, t.atoms.text_contrast_low]}>·</Text>
        <TimeElapsed timestamp={post.createdAt}>
          {({timeElapsed}) => (
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              {timeElapsed}
            </Text>
          )}
        </TimeElapsed>
      </View>

      <Text
        style={[
          variant === 'detail' ? a.text_xl : a.text_md,
          a.font_bold,
          a.leading_snug,
        ]}>
        {displayTitle}
      </Text>

      {post.topics.length > 0 ? (
        <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
          {post.topics.map(topic => (
            <View
              key={topic}
              style={[
                a.px_sm,
                a.py_2xs,
                a.rounded_full,
                {backgroundColor: utils.alpha(t.palette.primary_500, 0.12)},
                sharp,
              ]}>
              <Text
                style={[
                  a.text_xs,
                  a.font_semi_bold,
                  {color: t.palette.primary_600},
                ]}>
                {topic}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {richText ? (
        variant === 'detail' ? (
          <RichText
            value={richText}
            selectable
            style={[a.text_md, a.leading_snug]}
          />
        ) : (
          <Text
            numberOfLines={3}
            style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
            {displayFeedText ?? post.text}
          </Text>
        )
      ) : null}

      {post.embed ? (
        <ForumEmbedPreview
          embed={post.embed}
          coverSensitive={coverSensitive}
          sharp={sharp}
        />
      ) : null}

      <View style={[a.flex_row, a.align_center, a.justify_between, a.pt_2xs]}>
        <View style={[a.flex_row, a.align_center, a.gap_md]}>
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.gap_xs,
              a.px_sm,
              a.py_2xs,
              a.rounded_full,
              t.atoms.bg_contrast_25,
              sharp,
            ]}>
            {onVote ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={l`Upvote post`}
                  disabled={votePending}
                  hitSlop={6}
                  onPress={() => onVote(viewerVote === 'up' ? null : 'up')}>
                  <UpvoteIcon
                    size="xs"
                    style={{
                      color:
                        viewerVote === 'up'
                          ? t.palette.primary_500
                          : t.atoms.text_contrast_medium.color,
                    }}
                  />
                </Pressable>
                <Text
                  style={[
                    a.text_xs,
                    a.font_semi_bold,
                    viewerVote === 'up'
                      ? {color: t.palette.primary_500}
                      : viewerVote === 'down'
                        ? {color: t.palette.negative_500}
                        : t.atoms.text_contrast_high,
                    {fontVariant: ['tabular-nums']},
                  ]}>
                  {formatForumScore(post.ups + voteDelta, post.downs)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={l`Downvote post`}
                  disabled={votePending}
                  hitSlop={6}
                  onPress={() => onVote(viewerVote === 'down' ? null : 'down')}>
                  <DownvoteIcon
                    size="xs"
                    style={{
                      color:
                        viewerVote === 'down'
                          ? t.palette.negative_500
                          : t.atoms.text_contrast_medium.color,
                    }}
                  />
                </Pressable>
              </>
            ) : (
              <>
                <UpvoteIcon size="xs" style={t.atoms.text_contrast_medium} />
                <Text
                  style={[
                    a.text_xs,
                    a.font_semi_bold,
                    t.atoms.text_contrast_high,
                    {fontVariant: ['tabular-nums']},
                  ]}>
                  {formatForumScore(post.ups, post.downs)}
                </Text>
              </>
            )}
          </View>
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.gap_xs,
              a.px_sm,
              a.py_2xs,
              a.rounded_full,
              t.atoms.bg_contrast_25,
              sharp,
            ]}>
            <CommentIcon size="xs" style={t.atoms.text_contrast_medium} />
            <Text
              style={[
                a.text_xs,
                a.font_semi_bold,
                t.atoms.text_contrast_high,
                {fontVariant: ['tabular-nums']},
              ]}>
              {formatCompactCount(post.commentCount)}
            </Text>
          </View>
        </View>

        {variant === 'detail' ? (
          <View style={[a.flex_row, a.align_center, a.gap_xs]}>
            {onShareToBsky ? (
              <Button
                label={l`Share to Bluesky`}
                size="tiny"
                color="secondary"
                onPress={onShareToBsky}>
                <ButtonIcon icon={ShareIcon} />
                <ButtonText>
                  <Trans>Share</Trans>
                </ButtonText>
              </Button>
            ) : null}
            {post.webUrl ? (
              <Button
                label={l`Open on web`}
                size="tiny"
                color="secondary"
                onPress={() => {
                  if (post.webUrl) void openLink(post.webUrl)
                }}>
                <ButtonText>
                  <Trans>Open on web</Trans>
                </ButtonText>
                <ButtonIcon icon={ExternalIcon} position="right" />
              </Button>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  )

  if (variant === 'feed' && onPressPost) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={displayTitle}
        onPress={onPressPost}>
        {({pressed}) => renderContent(pressed)}
      </Pressable>
    )
  }

  return renderContent(false)
}
