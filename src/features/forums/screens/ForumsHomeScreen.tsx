import {useCallback, useMemo, useState} from 'react'
import {Pressable, View} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
  type NavigationProp,
} from '#/lib/routes/types'
import {SHARP_CORNERS} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {List} from '#/view/com/util/List'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as SegmentedControl from '#/components/forms/SegmentedControl'
import * as TextField from '#/components/forms/TextField'
import {
  Bookmark_Filled_Corner0_Rounded as BookmarkFilledIcon,
  Bookmark_Stroke2_Corner0_Rounded as BookmarkIcon,
} from '#/components/icons/Bookmark'
import {Bubbles_Stroke2_Corner2_Rounded as ForumsIcon} from '#/components/icons/Bubble'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {ForumPostCard} from '../components/ForumPostCard'
import {getDefaultForumProvider} from '../providers/registry'
import {
  useForumCommunitiesQuery,
  useForumPostsInfiniteQuery,
} from '../state/queries'
import {
  isCommunitySaved,
  type SavedForumCommunity,
  toggleSavedCommunity,
  useForumsStore,
} from '../state/store'
import {formatCompactCount} from '../threadTree'
import {type ForumCommunity, type ForumPost, type ForumSort} from '../types'
import {parseForumUrl, parseSpacePostUri} from '../url'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'Forums'>
type HomeTab = 'feed' | 'communities'
type FeedScope = 'all' | 'saved'

export function ForumsHomeScreen({}: Props) {
  const t = useTheme()
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS

  const provider = getDefaultForumProvider()
  const savedCommunities = useForumsStore(state => state.savedCommunities)
  const customHosts = useForumsStore(state => state.customHosts)
  const showNsfw = useForumsStore(state => state.showNsfw)

  const [tab, setTab] = useState<HomeTab>('feed')
  const [scope, setScope] = useState<FeedScope>('all')
  const [sort, setSort] = useState<ForumSort>('hot')
  const [openInput, setOpenInput] = useState('')
  const [openError, setOpenError] = useState<string | undefined>()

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

  const savedCommunityIds = useMemo(
    () =>
      savedCommunities
        .filter(c => c.providerId === provider.id)
        .map(c => c.handle || c.did),
    [savedCommunities, provider.id],
  )

  const feedEnabled =
    tab === 'feed' && (scope === 'all' || savedCommunityIds.length > 0)

  const postsQuery = useForumPostsInfiniteQuery({
    providerId: provider.id,
    host: provider.defaultHost,
    communities: scope === 'saved' ? savedCommunityIds : undefined,
    sort,
    nsfw: showNsfw,
    enabled: feedEnabled,
  })

  const communitiesQuery = useForumCommunitiesQuery({
    providerId: provider.id,
    host: provider.defaultHost,
    nsfw: showNsfw,
    enabled: tab === 'communities',
  })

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

  const communities = communitiesQuery.data?.communities ?? []

  const openCommunity = useCallback(
    (community: string, providerId = provider.id, host = provider.defaultHost) => {
      navigation.navigate('ForumCommunity', {
        provider: providerId,
        community,
        host: host === provider.defaultHost ? undefined : host,
      })
    },
    [navigation, provider.id, provider.defaultHost],
  )

  const openPost = useCallback(
    (post: ForumPost) => {
      const parsed = parseSpacePostUri(post.uri)
      if (!parsed) return
      navigation.navigate('ForumThread', {
        provider: post.providerId,
        community: post.communityHandle || post.communityDid || parsed.communityDid,
        author: post.author.did || parsed.authorDid,
        rkey: parsed.rkey,
        host: post.host === provider.defaultHost ? undefined : post.host,
        postUri: post.uri,
      })
    },
    [navigation, provider.defaultHost],
  )

  const handleOpenByInput = useCallback(() => {
    const raw = openInput.trim()
    if (!raw) {
      setOpenError(l`Enter a community handle or URL`)
      return
    }
    setOpenError(undefined)
    if (/^https?:\/\//i.test(raw)) {
      const extraHosts = customHosts.map(h => ({
        providerId: h.id,
        host: h.host,
      }))
      const target = parseForumUrl(raw, extraHosts)
      if (!target) {
        setOpenError(l`Unrecognized forum URL`)
        return
      }
      setOpenInput('')
      if (target.kind === 'post') {
        navigation.navigate('ForumThread', {
          provider: target.providerId,
          community: target.community,
          author: target.author,
          rkey: target.rkey,
          host: target.host === provider.defaultHost ? undefined : target.host,
        })
      } else {
        openCommunity(target.community, target.providerId, target.host)
      }
      return
    }
    const cleaned = raw.replace(/^@/, '')
    if (!cleaned.includes('.') && !cleaned.startsWith('did:')) {
      setOpenError(l`Enter a valid handle (e.g. redthat-chatter.redth.at) or URL`)
      return
    }
    setOpenInput('')
    openCommunity(cleaned)
  }, [openInput, customHosts, navigation, openCommunity, provider.defaultHost, l])

  const renderHeaderControls = () => (
    <View style={[a.border_b, t.atoms.border_contrast_low, t.atoms.bg]}>
      <View style={[a.px_lg, a.pt_sm, a.pb_sm]}>
        <SegmentedControl.Root
          label={l`Forums view`}
          type="tabs"
          size="small"
          value={tab}
          onChange={setTab}>
          <SegmentedControl.Item value="feed" label={l`Feed`}>
            <SegmentedControl.ItemText>
              <Trans>Feed</Trans>
            </SegmentedControl.ItemText>
          </SegmentedControl.Item>
          <SegmentedControl.Item value="communities" label={l`Communities`}>
            <SegmentedControl.ItemText>
              <Trans>Communities</Trans>
            </SegmentedControl.ItemText>
          </SegmentedControl.Item>
        </SegmentedControl.Root>
      </View>

      {tab === 'feed' ? (
        <View style={[a.px_lg, a.pb_sm, a.gap_xs]}>
          <View style={[a.flex_row, a.align_center, a.justify_between, a.gap_sm, a.flex_wrap]}>
            <View style={[a.flex_row, a.align_center, a.gap_xs]}>
              <Button
                label={l`All communities`}
                size="tiny"
                color={scope === 'all' ? 'primary' : 'secondary'}
                onPress={() => setScope('all')}>
                <ButtonText>
                  <Trans>All</Trans>
                </ButtonText>
              </Button>
              <Button
                label={l`Saved communities`}
                size="tiny"
                color={scope === 'saved' ? 'primary' : 'secondary'}
                onPress={() => setScope('saved')}>
                <ButtonText>
                  {savedCommunityIds.length > 0
                    ? l`Saved (${savedCommunityIds.length})`
                    : l`Saved`}
                </ButtonText>
              </Button>
            </View>

            <View style={[a.flex_row, a.align_center, a.gap_xs]}>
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
          </View>
        </View>
      ) : null}
    </View>
  )

  const renderCommunityRow = ({
    item,
  }: {
    item: ForumCommunity | SavedForumCommunity
  }) => {
    const saved = isCommunitySaved(
      savedCommunities,
      item.providerId,
      item.host,
      item.did,
    )
    const description = 'description' in item ? item.description : undefined
    const postCount = 'postCount' in item ? item.postCount : undefined
    const memberCount = 'memberCount' in item ? item.memberCount : undefined

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.name}
        onPress={() =>
          openCommunity(item.handle || item.did, item.providerId, item.host)
        }
        style={[
          a.flex_row,
          a.align_center,
          a.gap_md,
          a.px_lg,
          a.py_md,
          a.border_b,
          t.atoms.border_contrast_low,
          t.atoms.bg,
        ]}>
        {item.avatar ? (
          <Image
            source={{uri: item.avatar}}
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
          <Text numberOfLines={1} style={[a.text_md, a.font_bold]}>
            {item.name}
          </Text>
          {item.handle ? (
            <Text
              numberOfLines={1}
              style={[a.text_xs, t.atoms.text_contrast_medium]}>
              @{item.handle}
            </Text>
          ) : null}
          {description ? (
            <Text
              numberOfLines={2}
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
              {description}
            </Text>
          ) : null}
          {typeof memberCount === 'number' || typeof postCount === 'number' ? (
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              {typeof memberCount === 'number'
                ? l`${formatCompactCount(memberCount)} people`
                : ''}
              {typeof memberCount === 'number' && typeof postCount === 'number'
                ? ' · '
                : ''}
              {typeof postCount === 'number'
                ? l`${formatCompactCount(postCount)} posts`
                : ''}
            </Text>
          ) : null}
        </View>
        <Button
          label={saved ? l`Remove from saved` : l`Save community`}
          size="small"
          color={saved ? 'primary_subtle' : 'secondary'}
          shape="round"
          onPress={() =>
            toggleSavedCommunity({
              providerId: item.providerId,
              host: item.host,
              did: item.did,
              handle: item.handle,
              name: item.name,
              avatar: item.avatar,
            })
          }>
          <ButtonIcon icon={saved ? BookmarkFilledIcon : BookmarkIcon} />
        </Button>
      </Pressable>
    )
  }

  return (
    <Layout.Screen testID="forumsHomeScreen">
      <Layout.Header.Outer noBottomBorder>
        <Layout.Header.BackButton />
        <Layout.Header.Content align="left">
          <View style={[a.flex_row, a.align_center, a.gap_sm]}>
            <Layout.Header.TitleText>
              <Trans>Forums</Trans>
            </Layout.Header.TitleText>
            <View
              style={[
                a.px_sm,
                a.py_2xs,
                a.rounded_full,
                t.atoms.bg_contrast_50,
              ]}>
              <Text
                style={[a.text_xs, a.font_medium, t.atoms.text_contrast_medium]}>
                {provider.label}
              </Text>
            </View>
          </View>
        </Layout.Header.Content>
      </Layout.Header.Outer>

      {tab === 'feed' ? (
        <List
          data={posts}
          keyExtractor={item => item.uri}
          sideBorders
          ListHeaderComponent={renderHeaderControls}
          renderItem={({item}) => (
            <ForumPostCard
              post={item}
              variant="feed"
              onPressCommunity={() =>
                openCommunity(
                  item.communityHandle || item.communityDid,
                  item.providerId,
                  item.host,
                )
              }
              onPressPost={() => openPost(item)}
            />
          )}
          refreshing={postsQuery.isRefetching && !postsQuery.isFetchingNextPage}
          onRefresh={() => {
            if (feedEnabled) void postsQuery.refetch()
          }}
          onEndReached={() => {
            if (
              feedEnabled &&
              postsQuery.hasNextPage &&
              !postsQuery.isFetchingNextPage
            ) {
              void postsQuery.fetchNextPage()
            }
          }}
          onEndReachedThreshold={0.5}
          contentContainerStyle={{paddingBottom: 96}}
          ListEmptyComponent={
            <View style={[a.px_xl, a.py_3xl, a.align_center, a.gap_md]}>
              {scope === 'saved' && savedCommunityIds.length === 0 ? (
                <>
                  <ForumsIcon size="xl" style={t.atoms.text_contrast_low} />
                  <Text
                    style={[
                      a.text_md,
                      a.font_semi_bold,
                      a.text_center,
                    ]}>
                    <Trans>No saved communities yet</Trans>
                  </Text>
                  <Text
                    style={[
                      a.text_sm,
                      a.text_center,
                      t.atoms.text_contrast_medium,
                    ]}>
                    <Trans>
                      Save communities from the Communities tab to build your
                      own forum feed.
                    </Trans>
                  </Text>
                  <Button
                    label={l`Browse communities`}
                    size="small"
                    color="primary"
                    onPress={() => setTab('communities')}>
                    <ButtonText>
                      <Trans>Browse communities</Trans>
                    </ButtonText>
                  </Button>
                </>
              ) : postsQuery.isLoading ? (
                <Loader size="lg" />
              ) : postsQuery.isError ? (
                <>
                  <Text style={[a.text_sm, a.text_center, t.atoms.text_contrast_medium]}>
                    {postsQuery.error instanceof Error
                      ? postsQuery.error.message
                      : l`Failed to load forum posts.`}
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
                  <Trans>No posts found.</Trans>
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
      ) : (
        <List
          data={communities}
          keyExtractor={item => `${item.providerId}:${item.host}:${item.did}`}
          sideBorders
          ListHeaderComponent={
            <View>
              {renderHeaderControls()}
              <View
                style={[
                  a.px_lg,
                  a.py_md,
                  a.gap_xs,
                  a.border_b,
                  t.atoms.border_contrast_low,
                  t.atoms.bg,
                ]}>
                <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
                  <Trans>Open community by handle or URL</Trans>
                </Text>
                <View style={[a.flex_row, a.align_center, a.gap_sm]}>
                  <View style={[a.flex_1]}>
                    <TextField.Root isInvalid={Boolean(openError)}>
                      <TextField.Input
                        label={l`Community handle or URL`}
                        placeholder="redthat-chatter.redth.at"
                        value={openInput}
                        onChangeText={val => {
                          setOpenInput(val)
                          if (openError) setOpenError(undefined)
                        }}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="go"
                        onSubmitEditing={handleOpenByInput}
                      />
                    </TextField.Root>
                  </View>
                  <Button
                    label={l`Open`}
                    size="small"
                    color="primary"
                    onPress={handleOpenByInput}>
                    <ButtonText>
                      <Trans>Open</Trans>
                    </ButtonText>
                  </Button>
                </View>
                {openError ? (
                  <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
                    {openError}
                  </Text>
                ) : null}
              </View>

              {savedCommunities.length > 0 ? (
                <View>
                  <View
                    style={[
                      a.px_lg,
                      a.py_xs,
                      t.atoms.bg_contrast_25,
                      a.border_b,
                      t.atoms.border_contrast_low,
                    ]}>
                    <Text
                      style={[
                        a.text_xs,
                        a.font_bold,
                        t.atoms.text_contrast_medium,
                      ]}>
                      <Trans>Saved</Trans>
                    </Text>
                  </View>
                  {savedCommunities.map(saved => (
                    <View key={`saved:${saved.providerId}:${saved.host}:${saved.did}`}>
                      {renderCommunityRow({item: saved})}
                    </View>
                  ))}
                  <View
                    style={[
                      a.px_lg,
                      a.py_xs,
                      t.atoms.bg_contrast_25,
                      a.border_b,
                      t.atoms.border_contrast_low,
                    ]}>
                    <Text
                      style={[
                        a.text_xs,
                        a.font_bold,
                        t.atoms.text_contrast_medium,
                      ]}>
                      <Trans>Public</Trans>
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>
          }
          renderItem={renderCommunityRow}
          refreshing={communitiesQuery.isRefetching}
          onRefresh={() => void communitiesQuery.refetch()}
          contentContainerStyle={{paddingBottom: 96}}
          ListEmptyComponent={
            <View style={[a.px_xl, a.py_3xl, a.align_center, a.gap_md]}>
              {communitiesQuery.isLoading ? (
                <Loader size="lg" />
              ) : communitiesQuery.isError ? (
                <>
                  <Text style={[a.text_sm, a.text_center, t.atoms.text_contrast_medium]}>
                    {communitiesQuery.error instanceof Error
                      ? communitiesQuery.error.message
                      : l`Failed to load communities.`}
                  </Text>
                  <Button
                    label={l`Retry`}
                    size="small"
                    color="secondary"
                    onPress={() => void communitiesQuery.refetch()}>
                    <ButtonText>
                      <Trans>Retry</Trans>
                    </ButtonText>
                  </Button>
                </>
              ) : (
                <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                  <Trans>No public communities found.</Trans>
                </Text>
              )}
            </View>
          }
        />
      )}
    </Layout.Screen>
  )
}
