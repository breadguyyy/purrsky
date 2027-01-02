import {useCallback, useMemo, useRef, useState} from 'react'
import {Pressable, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
  type NavigationProp,
} from '#/lib/routes/types'
import {SHARP_CORNERS} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {useSession} from '#/state/session'
import {List} from '#/view/com/util/List'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {OAuthPermissionGate} from '#/components/dialogs/OAuthPermissionGate'
import * as TextField from '#/components/forms/TextField'
import {ArrowOutOfBox_Stroke2_Corner0_Rounded as ShareIcon} from '#/components/icons/Arrow'
import {Bubble_Stroke2_Corner2_Rounded as ReplyIcon} from '#/components/icons/Bubble'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ExternalIcon} from '#/components/icons/Square'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {
  ForumSpacesUnavailableError,
  type ForumVoteDirection,
  isForumScopeError,
} from '../api/write'
import {ForumCommentRow} from '../components/ForumCommentRow'
import {ForumPostCard} from '../components/ForumPostCard'
import {getForumProvider} from '../providers/registry'
import {
  useCreateForumCommentMutation,
  useForumThreadByRefQuery,
  useForumViewerVotesQuery,
  useForumVoteMutation,
} from '../state/queries'
import {buildVisibleComments, formatCompactCount} from '../threadTree'
import {type ForumCommentSort} from '../types'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ForumThread'>

function voteValue(dir: ForumVoteDirection | undefined): number {
  if (dir === 'up') return 1
  if (dir === 'down') return -1
  return 0
}

export function ForumThreadScreen({route}: Props) {
  const {
    provider: providerId,
    community: communityParam,
    author,
    rkey,
    host,
    postUri,
  } = route.params

  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()
  const {openComposer} = useOpenComposer()
  const {hasSession} = useSession()
  const navigation = useNavigation<NavigationProp>()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS

  const provider = getForumProvider(providerId, host)
  const effectiveHost = host ?? provider?.defaultHost
  const [commentSort, setCommentSort] = useState<ForumCommentSort>('best')
  const [collapsedUris, setCollapsedUris] = useState<Set<string>>(
    () => new Set(),
  )
  const [replyTarget, setReplyTarget] = useState<{
    parentUri: string
    parentCid: string
    label: string
  } | null>(null)
  const [replyText, setReplyText] = useState('')
  const [showAuthGate, setShowAuthGate] = useState(false)
  const [writeError, setWriteError] = useState<string | undefined>()
  const [spacesUnavailable, setSpacesUnavailable] = useState(false)
  const initialVotesRef = useRef<Record<string, ForumVoteDirection | undefined>>(
    {},
  )

  const getCommentSortLabel = (option: ForumCommentSort) => {
    switch (option) {
      case 'best':
        return l`Best`
      case 'new':
        return l`New`
      case 'top':
        return l`Top`
      case 'drama':
        return l`Drama`
    }
  }

  const threadQuery = useForumThreadByRefQuery({
    providerId,
    host: effectiveHost,
    community: communityParam,
    author,
    rkey,
    postUri,
    sort: commentSort,
  })

  const thread = threadQuery.data
  const post = thread?.post
  const communityDid = post?.communityDid || thread?.community?.did
  const viewerVotesQuery = useForumViewerVotesQuery(communityDid)
  const voteMutation = useForumVoteMutation(communityDid)
  const commentMutation = useCreateForumCommentMutation(communityDid)

  if (viewerVotesQuery.data) {
    for (const [uri, dir] of Object.entries(viewerVotesQuery.data)) {
      if (!(uri in initialVotesRef.current)) {
        initialVotesRef.current[uri] = dir
      }
    }
  }

  const visibleComments = useMemo(
    () => buildVisibleComments(thread?.comments ?? [], collapsedUris),
    [thread?.comments, collapsedUris],
  )

  const toggleCollapse = useCallback((uri: string) => {
    setCollapsedUris(prev => {
      const next = new Set(prev)
      if (next.has(uri)) next.delete(uri)
      else next.add(uri)
      return next
    })
  }, [])

  const openCommunity = useCallback(() => {
    const targetCommunity =
      thread?.community?.handle || post?.communityHandle || communityParam
    navigation.navigate('ForumCommunity', {
      provider: providerId,
      community: targetCommunity,
      host: host,
    })
  }, [
    navigation,
    thread?.community?.handle,
    post?.communityHandle,
    communityParam,
    providerId,
    host,
  ])

  const handleVote = useCallback(
    (subjectUri: string, subjectCid: string, direction: ForumVoteDirection | null) => {
      if (!hasSession || !communityDid) return
      if (!(subjectUri in initialVotesRef.current)) {
        initialVotesRef.current[subjectUri] = viewerVotesQuery.data?.[subjectUri]
      }
      setWriteError(undefined)
      setSpacesUnavailable(false)
      voteMutation.mutate(
        {subjectUri, subjectCid, direction},
        {
          onError: err => {
            if (err instanceof ForumSpacesUnavailableError) {
              setSpacesUnavailable(true)
            } else if (isForumScopeError(err)) {
              setShowAuthGate(true)
            } else {
              setWriteError(
                err instanceof Error ? err.message : l`Failed to save vote.`,
              )
            }
          },
        },
      )
    },
    [hasSession, communityDid, viewerVotesQuery.data, voteMutation, l],
  )

  const handleSubmitReply = useCallback(() => {
    if (!post || !replyTarget || !replyText.trim()) return
    setWriteError(undefined)
    setSpacesUnavailable(false)
    commentMutation.mutate(
      {
        rootUri: post.uri,
        rootCid: post.cid,
        parentUri: replyTarget.parentUri,
        parentCid: replyTarget.parentCid,
        text: replyText,
      },
      {
        onSuccess: () => {
          setReplyText('')
          setReplyTarget(null)
          void threadQuery.refetch()
        },
        onError: err => {
          if (err instanceof ForumSpacesUnavailableError) {
            setSpacesUnavailable(true)
          } else if (isForumScopeError(err)) {
            setShowAuthGate(true)
          } else {
            setWriteError(
              err instanceof Error ? err.message : l`Failed to post reply.`,
            )
          }
        },
      },
    )
  }, [post, replyTarget, replyText, commentMutation, threadQuery, l])

  const webUrl =
    post?.webUrl ??
    (provider
      ? provider.buildWebUrl({
          kind: 'post',
          providerId,
          host: effectiveHost ?? provider.defaultHost,
          community: communityParam,
          author,
          rkey,
        })
      : undefined)

  const headerTitle =
    thread?.community?.name ?? post?.communityName ?? communityParam

  const voteDeltaFor = (uri: string) => {
    if (!(uri in initialVotesRef.current)) return 0
    return (
      voteValue(viewerVotesQuery.data?.[uri]) -
      voteValue(initialVotesRef.current[uri])
    )
  }

  return (
    <Layout.Screen testID="forumThreadScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content align="left">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={headerTitle}
            onPress={openCommunity}>
            <Layout.Header.TitleText>{headerTitle}</Layout.Header.TitleText>
          </Pressable>
        </Layout.Header.Content>
        {webUrl ? (
          <Layout.Header.Slot>
            <Button
              label={l`Open on web`}
              size="small"
              color="secondary"
              shape="round"
              onPress={() => void openLink(webUrl)}>
              <ButtonIcon icon={ExternalIcon} />
            </Button>
          </Layout.Header.Slot>
        ) : null}
      </Layout.Header.Outer>

      {!post ? (
        <Layout.Center style={[a.flex_1, a.px_xl, a.py_3xl, a.align_center, a.gap_md]}>
          {!provider ? (
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              <Trans>Unsupported forum provider.</Trans>
            </Text>
          ) : threadQuery.isLoading ? (
            <Loader size="lg" />
          ) : (
            <>
              <Text style={[a.text_sm, a.text_center, t.atoms.text_contrast_medium]}>
                {threadQuery.error instanceof Error
                  ? threadQuery.error.message
                  : l`Failed to load forum thread.`}
              </Text>
              <Button
                label={l`Retry`}
                size="small"
                color="secondary"
                onPress={() => void threadQuery.refetch()}>
                <ButtonText>
                  <Trans>Retry</Trans>
                </ButtonText>
              </Button>
            </>
          )}
        </Layout.Center>
      ) : (
        <List
          data={visibleComments}
          keyExtractor={row => row.item.uri}
          sideBorders
          refreshing={threadQuery.isRefetching}
          onRefresh={() => void threadQuery.refetch()}
          contentContainerStyle={{paddingBottom: 96}}
          ListHeaderComponent={
            <View>
              <ForumPostCard
                post={post}
                variant="detail"
                onPressCommunity={openCommunity}
                viewerVote={viewerVotesQuery.data?.[post.uri]}
                voteDelta={voteDeltaFor(post.uri)}
                onVote={
                  hasSession && communityDid
                    ? dir => handleVote(post.uri, post.cid, dir)
                    : undefined
                }
                onShareToBsky={
                  hasSession && webUrl
                    ? () => openComposer({externalUri: webUrl})
                    : undefined
                }
              />

              <View
                style={[
                  a.px_lg,
                  a.py_sm,
                  a.gap_sm,
                  t.atoms.bg_contrast_25,
                  a.border_b,
                  t.atoms.border_contrast_low,
                ]}>
                <View
                  style={[
                    a.flex_row,
                    a.align_center,
                    a.justify_between,
                    a.gap_sm,
                  ]}>
                  {hasSession && communityDid ? (
                    <View style={[a.flex_row, a.align_center, a.gap_xs]}>
                      <Button
                        label={l`Reply to post`}
                        size="tiny"
                        color="primary"
                        onPress={() =>
                          setReplyTarget({
                            parentUri: post.uri,
                            parentCid: post.cid,
                            label: post.author.handle
                              ? `@${post.author.handle}`
                              : l`post`,
                          })
                        }>
                        <ButtonIcon icon={ReplyIcon} />
                        <ButtonText>
                          <Trans>Reply</Trans>
                        </ButtonText>
                      </Button>
                      {webUrl ? (
                        <Button
                          label={l`Share to Bluesky`}
                          size="tiny"
                          color="secondary"
                          onPress={() => openComposer({externalUri: webUrl})}>
                          <ButtonIcon icon={ShareIcon} />
                          <ButtonText>
                            <Trans>Share</Trans>
                          </ButtonText>
                        </Button>
                      ) : null}
                    </View>
                  ) : (
                    <Text
                      style={[a.text_xs, t.atoms.text_contrast_medium, a.flex_1]}>
                      <Trans>Sign in to vote or reply.</Trans>
                    </Text>
                  )}
                </View>

                {spacesUnavailable ? (
                  <Admonition type="info">
                    <Trans>PDS lacks Spaces support. Open on web to vote or reply.</Trans>
                  </Admonition>
                ) : null}

                {writeError ? (
                  <Admonition type="error">{writeError}</Admonition>
                ) : null}

                {showAuthGate && !replyTarget ? (
                  <View
                    style={[
                      a.p_md,
                      a.rounded_md,
                      a.border,
                      t.atoms.border_contrast_low,
                      t.atoms.bg,
                      sharp,
                    ]}>
                    <OAuthPermissionGate permission="forums">
                      <Button
                        label={l`Dismiss`}
                        size="tiny"
                        color="secondary"
                        onPress={() => setShowAuthGate(false)}>
                        <ButtonText>
                          <Trans>Permission granted — try again</Trans>
                        </ButtonText>
                      </Button>
                    </OAuthPermissionGate>
                  </View>
                ) : null}

                {replyTarget ? (
                  <View
                    style={[
                      a.p_md,
                      a.rounded_md,
                      a.border,
                      t.atoms.border_contrast_low,
                      t.atoms.bg,
                      a.gap_sm,
                      sharp,
                    ]}>
                    <OAuthPermissionGate permission="forums">
                      <View
                        style={[
                          a.flex_row,
                          a.align_center,
                          a.justify_between,
                          a.gap_sm,
                        ]}>
                        <Text
                          style={[
                            a.text_xs,
                            a.font_semi_bold,
                            t.atoms.text_contrast_medium,
                          ]}>
                          {l`Replying to ${replyTarget.label}`}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={l`Cancel reply`}
                          onPress={() => setReplyTarget(null)}>
                          <Text
                            style={[
                              a.text_xs,
                              a.font_semi_bold,
                              t.atoms.text_contrast_medium,
                            ]}>
                            <Trans>Cancel</Trans>
                          </Text>
                        </Pressable>
                      </View>
                      <TextField.Root>
                        <TextField.Input
                          label={l`Write a reply`}
                          placeholder={l`Write your reply…`}
                          value={replyText}
                          onChangeText={setReplyText}
                          multiline
                          numberOfLines={3}
                          style={{minHeight: 72, textAlignVertical: 'top'}}
                        />
                      </TextField.Root>
                      <View style={[a.flex_row, a.justify_end, a.gap_xs]}>
                        <Button
                          label={l`Post reply`}
                          size="small"
                          color="primary"
                          disabled={
                            !replyText.trim() || commentMutation.isPending
                          }
                          onPress={handleSubmitReply}>
                          <ButtonText>
                            {commentMutation.isPending
                              ? l`Posting…`
                              : l`Post reply`}
                          </ButtonText>
                        </Button>
                      </View>
                    </OAuthPermissionGate>
                  </View>
                ) : null}
              </View>

              {provider ? (
                <View
                  style={[
                    a.px_lg,
                    a.py_sm,
                    a.flex_row,
                    a.align_center,
                    a.justify_between,
                    a.gap_sm,
                    a.border_b,
                    t.atoms.border_contrast_low,
                    t.atoms.bg,
                  ]}>
                  <Text
                    style={[
                      a.text_xs,
                      a.font_semi_bold,
                      t.atoms.text_contrast_medium,
                      {fontVariant: ['tabular-nums']},
                    ]}>
                    {l`${formatCompactCount(post.commentCount)} comments`}
                  </Text>
                  <View style={[a.flex_row, a.align_center, a.gap_xs]}>
                    {provider.capabilities.commentSorts.map(option => (
                      <Pressable
                        key={option}
                        accessibilityRole="button"
                        accessibilityState={{selected: commentSort === option}}
                        onPress={() => setCommentSort(option)}
                        style={[
                          a.px_sm,
                          a.py_2xs,
                          a.rounded_full,
                          commentSort === option
                            ? {backgroundColor: t.palette.primary_100}
                            : t.atoms.bg_contrast_25,
                          sharp,
                        ]}>
                        <Text
                          style={[
                            a.text_xs,
                            a.font_semi_bold,
                            commentSort === option
                              ? {color: t.palette.primary_600}
                              : t.atoms.text_contrast_medium,
                          ]}>
                          {getCommentSortLabel(option)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          }
          renderItem={({item}) => {
            const comment = item.item.comment
            return (
              <ForumCommentRow
                row={item}
                postAuthorDid={post.author.did}
                onToggleCollapse={toggleCollapse}
                viewerVote={
                  comment ? viewerVotesQuery.data?.[comment.uri] : undefined
                }
                voteDelta={comment ? voteDeltaFor(comment.uri) : 0}
                onVote={
                  hasSession && communityDid && comment
                    ? dir => handleVote(comment.uri, comment.cid, dir)
                    : undefined
                }
                onReply={
                  hasSession && communityDid && comment
                    ? () =>
                        setReplyTarget({
                          parentUri: comment.uri,
                          parentCid: comment.cid,
                          label: comment.author.handle
                            ? `@${comment.author.handle}`
                            : l`comment`,
                        })
                    : undefined
                }
              />
            )
          }}
          ListEmptyComponent={
            <View style={[a.px_xl, a.py_2xl, a.align_center]}>
              <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                <Trans>No comments yet.</Trans>
              </Text>
            </View>
          }
        />
      )}
    </Layout.Screen>
  )
}
