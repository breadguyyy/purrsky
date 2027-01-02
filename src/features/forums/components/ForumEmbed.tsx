import {type StyleProp, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'

import {SHARP_CORNERS} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {atoms as a, useTheme} from '#/alf'
import {ArrowTop_Stroke2_Corner0_Rounded as UpvoteIcon} from '#/components/icons/Arrow'
import {
  Bubble_Stroke2_Corner2_Rounded as CommentIcon,
  Bubbles_Stroke2_Corner2_Rounded as ForumsIcon,
} from '#/components/icons/Bubble'
import {Link} from '#/components/Link'
import {ExternalEmbed} from '#/components/Post/Embed/ExternalEmbed'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import {getForumProvider} from '../providers/registry'
import {
  useForumPostsInfiniteQuery,
  useForumThreadByRefQuery,
} from '../state/queries'
import {formatCompactCount, formatForumScore} from '../threadTree'
import {type ForumTarget} from '../types'
import {makeForumCommunityLink, makeForumThreadLink} from '../url'

export function ForumEmbed({
  target,
  link,
  onOpen,
  style,
}: {
  target: ForumTarget
  link: app.bsky.embed.external.ViewExternal
  onOpen?: () => void
  style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS
  const provider = getForumProvider(target.providerId, target.host)

  const postThreadQuery = useForumThreadByRefQuery({
    providerId: target.providerId,
    host: target.host,
    community: target.community,
    author: target.kind === 'post' ? target.author : '',
    rkey: target.kind === 'post' ? target.rkey : '',
    enabled: target.kind === 'post',
  })

  const communityQuery = useForumPostsInfiniteQuery({
    providerId: target.providerId,
    host: target.host,
    communities: [target.community],
    limit: 1,
    enabled: target.kind === 'community',
  })

  if (!provider) {
    return <ExternalEmbed link={link} onOpen={onOpen} style={style} />
  }

  if (target.kind === 'post') {
    const post = postThreadQuery.data?.post
    if (!post) {
      return <ExternalEmbed link={link} onOpen={onOpen} style={style} />
    }
    const to = makeForumThreadLink({
      provider: target.providerId,
      community: target.community,
      author: target.author,
      rkey: target.rkey,
      host: target.host,
    })

    return (
      <View
        style={[
          a.rounded_md,
          a.border,
          a.overflow_hidden,
          t.atoms.border_contrast_low,
          t.atoms.bg,
          sharp,
          style,
        ]}>
        <Link to={to} label={post.title} onPress={onOpen}>
          <View style={[a.p_md, a.gap_xs]}>
            <View style={[a.flex_row, a.align_center, a.gap_xs]}>
              {post.communityAvatar ? (
                <Image
                  source={{uri: post.communityAvatar}}
                  accessibilityIgnoresInvertColors
                  contentFit="cover"
                  style={[{width: 18, height: 18, borderRadius: 5}]}
                />
              ) : (
                <ForumsIcon size="xs" style={t.atoms.text_contrast_medium} />
              )}
              <Text
                numberOfLines={1}
                style={[
                  a.text_xs,
                  a.font_semi_bold,
                  t.atoms.text_contrast_high,
                  a.flex_shrink,
                ]}>
                {post.communityName}
              </Text>
              <Text style={[a.text_xs, t.atoms.text_contrast_low]}>·</Text>
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                {provider.label}
              </Text>
            </View>
            <Text
              numberOfLines={2}
              style={[a.text_md, a.font_bold, a.leading_snug]}>
              {post.title}
            </Text>
            {post.text ? (
              <Text
                numberOfLines={2}
                style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
                {post.text}
              </Text>
            ) : null}
            <View style={[a.flex_row, a.align_center, a.gap_md, a.pt_2xs]}>
              <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
                <UpvoteIcon size="xs" style={t.atoms.text_contrast_medium} />
                <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                  {formatForumScore(post.ups, post.downs)}
                </Text>
              </View>
              <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
                <CommentIcon size="xs" style={t.atoms.text_contrast_medium} />
                <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                  {formatCompactCount(post.commentCount)}
                </Text>
              </View>
            </View>
          </View>
        </Link>
      </View>
    )
  }

  const community = communityQuery.data?.pages[0]?.community
  if (!community) {
    return <ExternalEmbed link={link} onOpen={onOpen} style={style} />
  }
  const to = makeForumCommunityLink({
    provider: target.providerId,
    community: community.handle || community.did,
    host: target.host,
  })

  return (
    <View
      style={[
        a.rounded_md,
        a.border,
        a.overflow_hidden,
        t.atoms.border_contrast_low,
        t.atoms.bg,
        sharp,
        style,
      ]}>
      <Link to={to} label={community.name || l`Forum community`} onPress={onOpen}>
        <View style={[a.flex_row, a.align_center, a.gap_md, a.p_md]}>
          {community.avatar ? (
            <Image
              source={{uri: community.avatar}}
              accessibilityIgnoresInvertColors
              contentFit="cover"
              style={[{width: 44, height: 44, borderRadius: 10}, sharp]}
            />
          ) : (
            <View
              style={[
                a.align_center,
                a.justify_center,
                t.atoms.bg_contrast_50,
                {width: 44, height: 44, borderRadius: 10},
                sharp,
              ]}>
              <ForumsIcon size="md" style={t.atoms.text_contrast_medium} />
            </View>
          )}
          <View style={[a.flex_1, a.gap_2xs]}>
            <View style={[a.flex_row, a.align_center, a.gap_xs]}>
              <Text numberOfLines={1} style={[a.text_md, a.font_bold, a.flex_shrink]}>
                {community.name}
              </Text>
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                · {provider.label}
              </Text>
            </View>
            {community.description ? (
              <Text
                numberOfLines={2}
                style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
                {community.description}
              </Text>
            ) : (
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                <Trans>Open community in Forums</Trans>
              </Text>
            )}
          </View>
        </View>
      </Link>
    </View>
  )
}
