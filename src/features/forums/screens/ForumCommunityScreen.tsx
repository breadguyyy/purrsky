import {useCallback, useEffect, useMemo, useState} from 'react'
import {Pressable, ScrollView, View} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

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
import {ArrowTopRight_Stroke2_Corner0_Rounded as ExternalIcon} from '#/components/icons/Arrow'
import {
  Bookmark_Filled_Corner0_Rounded as BookmarkFilledIcon,
  Bookmark_Stroke2_Corner0_Rounded as BookmarkIcon,
} from '#/components/icons/Bookmark'
import {Bubbles_Stroke2_Corner2_Rounded as ForumsIcon} from '#/components/icons/Bubble'
import {StandardSite as StandardSiteIcon} from '#/components/icons/community/StandardSite'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {
  ForumSpacesUnavailableError,
  isForumScopeError,
} from '../api/write'
import {ForumPostCard} from '../components/ForumPostCard'
import {getForumProvider} from '../providers/registry'
import {
  useCreateForumPostMutation,
  useForumPostsInfiniteQuery,
} from '../state/queries'
import {
  isCommunitySaved,
  toggleSavedCommunity,
  useForumsStore,
} from '../state/store'
import {formatCompactCount} from '../threadTree'
import {type ForumPost, type ForumSort} from '../types'
import {parseSpacePostUri} from '../url'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ForumCommunity'>

export function ForumCommunityScreen({route}: Props) {
  const {
    provider: providerId,
    community: communityParam,
    host,
    shareArticle: initialShareArticle,
  } = route.params
  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()
  const {hasSession} = useSession()
  const navigation = useNavigation<NavigationProp>()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS

  const provider = getForumProvider(providerId, host)
  const effectiveHost = host ?? provider?.defaultHost
  const savedCommunities = useForumsStore(state => state.savedCommunities)

  const [sort, setSort] = useState<ForumSort>('hot')
  const [selectedTopic, setSelectedTopic] = useState<string | undefined>()
  const [showComposer, setShowComposer] = useState(Boolean(initialShareArticle))
  const [postTitle, setPostTitle] = useState(initialShareArticle?.title ?? '')
  const [postText, setPostText] = useState('')
  const [postLink, setPostLink] = useState('')
  const [postTopic, setPostTopic] = useState<string | undefined>()
  const [attachedArticle, setAttachedArticle] = useState(initialShareArticle)
  const [postError, setPostError] = useState<string | undefined>()
  const [spacesUnavailable, setSpacesUnavailable] = useState(false)
  const [showAuthGate, setShowAuthGate] = useState(false)

  useEffect(() => {
    if (initialShareArticle) {
      setAttachedArticle(initialShareArticle)
      setPostTitle(initialShareArticle.title)
      setShowComposer(true)
    }
  }, [initialShareArticle])

  const getSortLabel = (option: ForumSort) => {
    switch (option) {
      case 'hot':
        return l`Hot`
      case 'new':
        return l`New`
      case 'top':
        return l`Top`
      case 'drama':
        return l`Drama`
    }
  }

  const postsQuery = useForumPostsInfiniteQuery({
    providerId,
    host: effectiveHost,
    communities: [communityParam],
    topic: selectedTopic,
    sort,
    nsfw: true,
  })

  const community = postsQuery.data?.pages[0]?.community
  const createPostMutation = useCreateForumPostMutation(community?.did)

  const posts = useMemo(() => {
    const pages = postsQuery.data?.pages ?? []
    const seen = new Set<string>()
    const out: ForumPost[] = []
    for (const page of pages) {
      for (const post of page.posts) {
        if (seen.has(post.uri)) continue
        seen.add(post.uri)
        out.push(post)
      }
    }
    return out
  }, [postsQuery.data])

  const saved = community
    ? isCommunitySaved(
        savedCommunities,
        community.providerId,
        community.host,
        community.did,
      )
    : false

  const webUrl = provider
    ? provider.buildWebUrl({
        kind: 'community',
        providerId,
        host: effectiveHost ?? provider.defaultHost,
        community: community?.handle || communityParam,
      })
    : undefined

  const openPost = useCallback(
    (post: ForumPost) => {
      const parsed = parseSpacePostUri(post.uri)
      if (!parsed) return
      navigation.navigate('ForumThread', {
        provider: post.providerId,
        community:
          community?.handle || post.communityHandle || communityParam,
        author: post.author.did || parsed.authorDid,
        rkey: parsed.rkey,
        host:
          post.host === provider?.defaultHost ? undefined : post.host,
        postUri: post.uri,
      })
    },
    [navigation, community?.handle, communityParam, provider?.defaultHost],
  )

  const handlePublish = useCallback(() => {
    if (!postTitle.trim() || !community?.did) return
    setPostError(undefined)
    setSpacesUnavailable(false)
    setShowAuthGate(false)
    createPostMutation.mutate(
      {
        title: postTitle,
        text: postText || undefined,
        topic: postTopic,
        linkUrl: attachedArticle ? undefined : postLink || undefined,
        article: attachedArticle,
      },
      {
        onSuccess: () => {
          setPostTitle('')
          setPostText('')
          setPostLink('')
          setPostTopic(undefined)
          setAttachedArticle(undefined)
          setShowComposer(false)
          void postsQuery.refetch()
        },
        onError: err => {
          if (err instanceof ForumSpacesUnavailableError) {
            setSpacesUnavailable(true)
          } else if (isForumScopeError(err)) {
            setShowAuthGate(true)
          } else {
            setPostError(
              err instanceof Error ? err.message : l`Failed to publish post.`,
            )
          }
        },
      },
    )
  }, [
    postTitle,
    postText,
    postLink,
    postTopic,
    attachedArticle,
    community?.did,
    createPostMutation,
    postsQuery,
    l,
  ])

  const renderHeader = () => (
    <View style={[a.border_b, t.atoms.border_contrast_low, t.atoms.bg]}>
      <View style={[a.px_lg, a.py_md, a.gap_sm]}>
        <View style={[a.flex_row, a.align_center, a.gap_md]}>
          {community?.avatar ? (
            <Image
              source={{uri: community.avatar}}
              accessibilityIgnoresInvertColors
              contentFit="cover"
              style={[{width: 52, height: 52, borderRadius: 12}, sharp]}
            />
          ) : (
            <View
              style={[
                a.align_center,
                a.justify_center,
                t.atoms.bg_contrast_50,
                {width: 52, height: 52, borderRadius: 12},
                sharp,
              ]}>
              <ForumsIcon size="lg" style={t.atoms.text_contrast_medium} />
            </View>
          )}
          <View style={[a.flex_1, a.gap_2xs]}>
            <Text style={[a.text_lg, a.font_bold]} numberOfLines={2}>
              {community?.name ?? communityParam}
            </Text>
            {community?.handle ? (
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                @{community.handle}
              </Text>
            ) : null}
            {community &&
            (typeof community.memberCount === 'number' ||
              typeof community.postCount === 'number') ? (
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                {typeof community.memberCount === 'number'
                  ? l`${formatCompactCount(community.memberCount)} people`
                  : ''}
                {typeof community.memberCount === 'number' &&
                typeof community.postCount === 'number'
                  ? ' · '
                  : ''}
                {typeof community.postCount === 'number'
                  ? l`${formatCompactCount(community.postCount)} posts`
                  : ''}
              </Text>
            ) : null}
          </View>
        </View>

        {community?.description ? (
          <Text style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
            {community.description}
          </Text>
        ) : null}

        {showComposer && hasSession && community?.did ? (
          <View
            style={[
              a.p_md,
              a.rounded_md,
              a.border,
              t.atoms.border_contrast_low,
              t.atoms.bg_contrast_25,
              a.gap_sm,
              sharp,
            ]}>
            <OAuthPermissionGate permission="forums">
              <View
                style={[a.flex_row, a.align_center, a.justify_between]}>
                <Text style={[a.text_sm, a.font_bold, t.atoms.text]}>
                  <Trans>New post</Trans>
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={l`Close composer`}
                  onPress={() => setShowComposer(false)}>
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

              {attachedArticle ? (
                <View
                  style={[
                    a.p_sm,
                    a.rounded_sm,
                    a.border,
                    t.atoms.border_contrast_low,
                    t.atoms.bg,
                    a.flex_row,
                    a.align_center,
                    a.justify_between,
                    a.gap_sm,
                    sharp,
                  ]}>
                  <View
                    style={[
                      a.flex_row,
                      a.align_center,
                      a.gap_xs,
                      a.flex_1,
                    ]}>
                    <StandardSiteIcon
                      size="xs"
                      style={t.atoms.text_contrast_medium}
                    />
                    <Text
                      numberOfLines={1}
                      style={[a.text_xs, a.font_semi_bold, a.flex_1]}>
                      {attachedArticle.title}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={l`Remove attached article`}
                    onPress={() => setAttachedArticle(undefined)}>
                    <Text
                      style={[
                        a.text_xs,
                        t.atoms.text_contrast_medium,
                      ]}>
                      <Trans>Remove</Trans>
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              <TextField.Root>
                <TextField.Input
                  label={l`Post title`}
                  placeholder={l`Title`}
                  value={postTitle}
                  onChangeText={setPostTitle}
                />
              </TextField.Root>

              {community.topics.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={[a.flex_row, a.gap_xs]}>
                  {community.topics.map(topic => {
                    const active = postTopic === topic
                    return (
                      <Pressable
                        key={topic}
                        accessibilityRole="button"
                        accessibilityState={{selected: active}}
                        onPress={() =>
                          setPostTopic(active ? undefined : topic)
                        }
                        style={[
                          a.px_sm,
                          a.py_2xs,
                          a.rounded_full,
                          active
                            ? {backgroundColor: t.palette.primary_500}
                            : t.atoms.bg,
                          sharp,
                        ]}>
                        <Text
                          style={[
                            a.text_xs,
                            a.font_semi_bold,
                            active
                              ? {color: '#fff'}
                              : t.atoms.text_contrast_high,
                          ]}>
                          {topic}
                        </Text>
                      </Pressable>
                    )
                  })}
                </ScrollView>
              ) : null}

              <TextField.Root>
                <TextField.Input
                  label={l`Post body`}
                  placeholder={l`Body text (optional)`}
                  value={postText}
                  onChangeText={setPostText}
                  multiline
                  numberOfLines={4}
                  style={{minHeight: 88, textAlignVertical: 'top'}}
                />
              </TextField.Root>

              {!attachedArticle ? (
                <TextField.Root>
                  <TextField.Input
                    label={l`Link URL`}
                    placeholder={l`Link URL (optional)`}
                    value={postLink}
                    onChangeText={setPostLink}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                  />
                </TextField.Root>
              ) : null}

              {spacesUnavailable ? (
                <Admonition type="info">
                  <Trans>
                    Your PDS does not support ATProto Spaces yet. Open this
                    community on the web to post.
                  </Trans>
                </Admonition>
              ) : null}

              {showAuthGate ? (
                <Admonition type="warning">
                  <Trans>
                    Forum posting permission is required. Re-authorize your
                    account and try again.
                  </Trans>
                </Admonition>
              ) : null}

              {postError ? (
                <Admonition type="error">{postError}</Admonition>
              ) : null}

              <View style={[a.flex_row, a.justify_end]}>
                <Button
                  label={l`Publish post`}
                  size="small"
                  color="primary"
                  disabled={!postTitle.trim() || createPostMutation.isPending}
                  onPress={handlePublish}>
                  <ButtonText>
                    {createPostMutation.isPending
                      ? l`Publishing…`
                      : l`Publish`}
                  </ButtonText>
                </Button>
              </View>
            </OAuthPermissionGate>
          </View>
        ) : null}

        {community?.topics && community.topics.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[a.flex_row, a.gap_xs]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{selected: !selectedTopic}}
              onPress={() => setSelectedTopic(undefined)}
              style={[
                a.px_sm,
                a.py_2xs,
                a.rounded_full,
                !selectedTopic
                  ? {backgroundColor: t.palette.primary_500}
                  : t.atoms.bg_contrast_50,
                sharp,
              ]}>
              <Text
                style={[
                  a.text_xs,
                  a.font_semi_bold,
                  !selectedTopic ? {color: '#fff'} : t.atoms.text_contrast_high,
                ]}>
                <Trans>All topics</Trans>
              </Text>
            </Pressable>
            {community.topics.map(topic => {
              const active = selectedTopic === topic
              return (
                <Pressable
                  key={topic}
                  accessibilityRole="button"
                  accessibilityState={{selected: active}}
                  onPress={() => setSelectedTopic(active ? undefined : topic)}
                  style={[
                    a.px_sm,
                    a.py_2xs,
                    a.rounded_full,
                    active
                      ? {backgroundColor: t.palette.primary_500}
                      : t.atoms.bg_contrast_50,
                    sharp,
                  ]}>
                  <Text
                    style={[
                      a.text_xs,
                      a.font_semi_bold,
                      active ? {color: '#fff'} : t.atoms.text_contrast_high,
                    ]}>
                    {topic}
                  </Text>
                </Pressable>
              )
            })}
          </ScrollView>
        ) : null}

        {provider ? (
          <View style={[a.flex_row, a.align_center, a.gap_xs, a.pt_2xs]}>
            {provider.capabilities.sorts.map(option => (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{selected: sort === option}}
                onPress={() => setSort(option)}
                style={[
                  a.px_sm,
                  a.py_2xs,
                  a.rounded_full,
                  sort === option
                    ? {backgroundColor: t.palette.primary_100}
                    : t.atoms.bg_contrast_25,
                  sharp,
                ]}>
                <Text
                  style={[
                    a.text_xs,
                    a.font_semi_bold,
                    sort === option
                      ? {color: t.palette.primary_600}
                      : t.atoms.text_contrast_medium,
                  ]}>
                  {getSortLabel(option)}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  )

  return (
    <Layout.Screen testID="forumCommunityScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content align="left">
          <Layout.Header.TitleText>
            {community?.name ?? communityParam}
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          {hasSession && community ? (
            <Button
              label={l`New post`}
              size="small"
              color={showComposer ? 'primary_subtle' : 'primary'}
              shape="round"
              onPress={() => setShowComposer(prev => !prev)}>
              <ButtonIcon icon={PlusIcon} />
            </Button>
          ) : null}
          {community ? (
            <Button
              label={saved ? l`Remove from saved` : l`Save community`}
              size="small"
              color={saved ? 'primary_subtle' : 'secondary'}
              shape="round"
              onPress={() =>
                toggleSavedCommunity({
                  providerId: community.providerId,
                  host: community.host,
                  did: community.did,
                  handle: community.handle,
                  name: community.name,
                  avatar: community.avatar,
                })
              }>
              <ButtonIcon icon={saved ? BookmarkFilledIcon : BookmarkIcon} />
            </Button>
          ) : null}
          {webUrl ? (
            <Button
              label={l`Open on web`}
              size="small"
              color="secondary"
              shape="round"
              onPress={() => void openLink(webUrl)}>
              <ButtonIcon icon={ExternalIcon} />
            </Button>
          ) : null}
        </View>
      </Layout.Header.Outer>

      <List
        data={posts}
        keyExtractor={item => item.uri}
        sideBorders
        ListHeaderComponent={renderHeader}
        renderItem={({item}) => (
          <ForumPostCard
            post={item}
            variant="feed"
            showCommunity={false}
            onPressPost={() => openPost(item)}
          />
        )}
        refreshing={postsQuery.isRefetching && !postsQuery.isFetchingNextPage}
        onRefresh={() => void postsQuery.refetch()}
        onEndReached={() => {
          if (postsQuery.hasNextPage && !postsQuery.isFetchingNextPage) {
            void postsQuery.fetchNextPage()
          }
        }}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{paddingBottom: 96}}
        ListEmptyComponent={
          <View style={[a.px_xl, a.py_3xl, a.align_center, a.gap_md]}>
            {!provider ? (
              <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                <Trans>Unsupported forum provider.</Trans>
              </Text>
            ) : postsQuery.isLoading ? (
              <Loader size="lg" />
            ) : postsQuery.isError ? (
              <>
                <Text style={[a.text_sm, a.text_center, t.atoms.text_contrast_medium]}>
                  {postsQuery.error instanceof Error
                    ? postsQuery.error.message
                    : l`Failed to load community posts.`}
                </Text>
                <Button
                  label={l`Retry`}
                  size="small"
                  color="secondary"
                  onPress={() => void postsQuery.refetch()}>
                  <ButtonText>
                    <Trans>Retry</Trans>
                  </ButtonText>
                </Button>
              </>
            ) : (
              <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                <Trans>No posts in this community yet.</Trans>
              </Text>
            )}
          </View>
        }
        ListFooterComponent={
          postsQuery.isFetchingNextPage ? (
            <View style={[a.py_lg, a.align_center]}>
              <Loader size="md" />
            </View>
          ) : undefined
        }
      />
    </Layout.Screen>
  )
}
