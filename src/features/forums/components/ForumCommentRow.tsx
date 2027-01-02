import {useMemo} from 'react'
import {Pressable, View} from 'react-native'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {Trans, useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {SHARP_CORNERS} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {TimeElapsed} from '#/view/com/util/TimeElapsed'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme, utils} from '#/alf'
import {
  ArrowBottom_Stroke2_Corner0_Rounded as DownvoteIcon,
  ArrowTop_Stroke2_Corner0_Rounded as UpvoteIcon,
} from '#/components/icons/Arrow'
import {Link} from '#/components/Link'
import {RichText} from '#/components/RichText'
import {Text} from '#/components/Typography'
import {accentForeground} from '#/features/themes/accentForeground'
import {type ForumVoteDirection} from '../api/write'
import {formatForumScore, type VisibleCommentRow} from '../threadTree'
import {ForumImageStrip} from './ForumPostCard'

const MAX_VISUAL_DEPTH = 6
const INDENT_STEP_PX = 12

function buildCommentRichText(text: string, facets?: unknown[]): RichTextAPI {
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

export function ForumCommentRow({
  row,
  postAuthorDid,
  onToggleCollapse,
  viewerVote,
  voteDelta = 0,
  onVote,
  onReply,
}: {
  row: VisibleCommentRow
  postAuthorDid: string
  onToggleCollapse: (uri: string) => void
  viewerVote?: ForumVoteDirection
  voteDelta?: number
  onVote?: (dir: ForumVoteDirection | null) => void
  onReply?: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS
  const primaryFg = accentForeground(t, t.palette.primary_500)

  const {item, collapsed, hiddenDescendants} = row
  const visualDepth = Math.min(item.depth, MAX_VISUAL_DEPTH)
  const depthColors = useMemo(
    () => [
      utils.alpha(t.palette.primary_500, 0.45),
      utils.alpha(t.palette.positive_500, 0.45),
      utils.alpha(t.palette.contrast_400, 0.45),
      utils.alpha(t.palette.negative_400, 0.45),
      utils.alpha(t.palette.primary_300, 0.5),
    ],
    [t.palette],
  )
  const guideColor =
    visualDepth > 0
      ? depthColors[(visualDepth - 1) % depthColors.length]
      : undefined

  const comment = item.comment
  const richText = useMemo(
    () =>
      comment && comment.text
        ? buildCommentRichText(comment.text, comment.facets)
        : undefined,
    [comment],
  )

  const containerStyle = [
    a.pr_lg,
    item.depth === 0 ? [a.pt_md, a.pb_xs, a.border_t, t.atoms.border_contrast_low] : a.py_xs,
    t.atoms.bg,
    {
      paddingLeft: 16 + visualDepth * INDENT_STEP_PX,
    },
  ]

  if (item.missing || !comment) {
    const reasonText =
      item.missing?.reason === 'removed' ? l`[removed]` : l`[deleted]`
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={reasonText}
        onPress={() => onToggleCollapse(item.uri)}
        style={containerStyle}>
        <View
          style={[
            visualDepth > 0 && {
              borderLeftWidth: 2,
              borderLeftColor: guideColor,
              paddingLeft: 10,
            },
            a.flex_row,
            a.align_center,
            a.gap_sm,
          ]}>
          <Text style={[a.text_sm, a.italic, t.atoms.text_contrast_low]}>
            {reasonText}
          </Text>
          {collapsed && hiddenDescendants > 0 ? (
            <Text
              style={[
                a.text_xs,
                a.font_semi_bold,
                {color: t.palette.primary_500},
              ]}>
              +{hiddenDescendants}
            </Text>
          ) : null}
        </View>
      </Pressable>
    )
  }

  const isOp = comment.author.did === postAuthorDid
  const authorLabel = comment.author.handle
    ? `@${comment.author.handle}`
    : comment.author.displayName || comment.author.did
  const profileTo = makeProfileLink({
    did: comment.author.did,
    handle: comment.author.handle ?? comment.author.did,
  })

  return (
    <View style={containerStyle}>
      <View
        style={[
          visualDepth > 0 && {
            borderLeftWidth: 2,
            borderLeftColor: guideColor,
            paddingLeft: 10,
          },
          a.gap_xs,
        ]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            collapsed ? l`Expand comment thread` : l`Collapse comment thread`
          }
          onPress={() => onToggleCollapse(item.uri)}
          style={[a.flex_row, a.align_center, a.justify_between, a.gap_sm]}>
          <View style={[a.flex_row, a.align_center, a.gap_xs, a.flex_1]}>
            <UserAvatar
              type="user"
              size={20}
              avatar={comment.author.avatar}
              did={comment.author.did}
            />
            <Link to={profileTo} label={authorLabel}>
              <Text
                numberOfLines={1}
                style={[a.text_xs, a.font_semi_bold, t.atoms.text, a.flex_shrink]}>
                {authorLabel}
              </Text>
            </Link>
            {isOp ? (
              <View
                style={[
                  a.px_xs,
                  a.rounded_xs,
                  {backgroundColor: t.palette.primary_500},
                ]}>
                <Text
                  style={[a.text_2xs, a.font_bold, {color: primaryFg}]}>
                  <Trans>OP</Trans>
                </Text>
              </View>
            ) : null}
            <Text style={[a.text_xs, t.atoms.text_contrast_low]}>·</Text>
            <TimeElapsed timestamp={comment.createdAt}>
              {({timeElapsed}) => (
                <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                  {timeElapsed}
                </Text>
              )}
            </TimeElapsed>
          </View>

          <View style={[a.flex_row, a.align_center, a.gap_xs]}>
            {collapsed ? (
              <View
                style={[
                  a.px_sm,
                  a.py_2xs,
                  a.rounded_full,
                  {backgroundColor: utils.alpha(t.palette.primary_500, 0.14)},
                ]}>
                <Text
                  style={[
                    a.text_2xs,
                    a.font_semi_bold,
                    {color: t.palette.primary_600, fontVariant: ['tabular-nums']},
                  ]}>
                  {hiddenDescendants > 0 ? `+${hiddenDescendants}` : '…'}
                </Text>
              </View>
            ) : (
              <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
                <UpvoteIcon size="xs" style={t.atoms.text_contrast_medium} />
                <Text
                  style={[
                    a.text_xs,
                    t.atoms.text_contrast_medium,
                    {fontVariant: ['tabular-nums']},
                  ]}>
                  {formatForumScore(comment.ups, comment.downs)}
                </Text>
              </View>
            )}
          </View>
        </Pressable>

        {!collapsed ? (
          <View style={[a.gap_xs]}>
            {richText ? (
              <RichText
                value={richText}
                selectable
                style={[a.text_sm, a.leading_snug]}
              />
            ) : null}
            {comment.embed?.images ? (
              <ForumImageStrip
                images={comment.embed.images}
                coverSensitive={comment.hasSelfLabels}
                sharp={sharp}
              />
            ) : null}
            {onVote || onReply ? (
              <View style={[a.flex_row, a.align_center, a.gap_md, a.pt_2xs]}>
                {onVote ? (
                  <View style={[a.flex_row, a.align_center, a.gap_xs]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={l`Upvote comment`}
                      hitSlop={6}
                      onPress={() =>
                        onVote(viewerVote === 'up' ? null : 'up')
                      }>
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
                            : t.atoms.text_contrast_medium,
                        {fontVariant: ['tabular-nums']},
                      ]}>
                      {formatForumScore(comment.ups + voteDelta, comment.downs)}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={l`Downvote comment`}
                      hitSlop={6}
                      onPress={() =>
                        onVote(viewerVote === 'down' ? null : 'down')
                      }>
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
                  </View>
                ) : null}
                {onReply ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={l`Reply to comment`}
                    hitSlop={6}
                    onPress={onReply}>
                    <Text
                      style={[
                        a.text_xs,
                        a.font_semi_bold,
                        t.atoms.text_contrast_medium,
                      ]}>
                      <Trans>Reply</Trans>
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  )
}
