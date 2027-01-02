import {useCallback, useMemo, useRef, useState} from 'react'
import {Pressable, ScrollView, View} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {type CommonNavigatorParams, type NavigationProp} from '#/lib/routes/types'
import {
  useOverwriteSavedFeedsMutation,
  usePreferencesQuery,
} from '#/state/queries/preferences'
import {useSession} from '#/state/session'
import {Pager, type PagerRef} from '#/view/com/pager/Pager'
import {TabBar} from '#/view/com/pager/TabBar'
import {List} from '#/view/com/util/List'
import * as Toast from '#/view/com/util/Toast'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme, web} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {Pin_Filled_Corner0_Rounded as PinFilledIcon} from '#/components/icons/Pin'
import {Pin_Stroke2_Corner0_Rounded as PinIcon} from '#/components/icons/Pin'
import {SettingsGear2_Stroke2_Corner0_Rounded as GearIcon} from '#/components/icons/SettingsGear2'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ExternalIcon} from '#/components/icons/Square'
import * as Layout from '#/components/Layout'
import {Link} from '#/components/Link'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {accentForeground} from '#/features/themes/accentForeground'
import {
  ATMOSPHERE_NSID_FILTERS,
  FORYOU_FEED_CATALOG,
  FORYOU_FEED_CREATOR_DID,
  resolveCollectionLabel,
} from '../pure'
import {
  useForYouAtmosphereInfiniteQuery,
  useForYouStatsQuery,
} from '../state/queries'
import {useForYouIntegrationEnabled} from '../state/store'
import {
  type ForYouFeedCatalogItem,
  type HydratedAtmosphereRecord,
} from '../types'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ForYou'>

const STATS_DAYS_OPTIONS = [7, 30, 90] as const

function AtmosphereRecordRow({
  item,
  onOpenExternal,
}: {
  item: HydratedAtmosphereRecord
  onOpenExternal: (url: string) => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const badge = resolveCollectionLabel(item.collection)
  const displayAuthor =
    item.authorDisplayName ||
    (item.authorHandle && item.authorHandle !== 'handle.invalid'
      ? `@${item.authorHandle}`
      : item.did.slice(0, 18) + '…')

  const cardBody = (
    <View
      style={[
        a.px_lg,
        a.py_md,
        a.gap_xs,
        a.border_b,
        t.atoms.border_contrast_low,
      ]}>
      <View style={[a.flex_row, a.align_center, a.justify_between, a.gap_sm]}>
        <View style={[a.flex_row, a.align_center, a.gap_xs, a.flex_1]}>
          <UserAvatar size={20} avatar={item.authorAvatar} type="user" />
          <Text
            numberOfLines={1}
            style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium, a.flex_shrink]}>
            {displayAuthor}
          </Text>
        </View>
        <View
          style={[
            a.px_xs,
            a.py_2xs,
            a.rounded_xs,
            t.atoms.bg_contrast_50,
            a.flex_row,
            a.align_center,
            a.gap_2xs,
          ]}>
          <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_high]}>
            {badge}
          </Text>
          {item.target.kind === 'external' && (
            <ExternalIcon size="xs" style={t.atoms.text_contrast_medium} />
          )}
        </View>
      </View>

      <Text
        numberOfLines={2}
        style={[a.text_md, a.font_bold, a.leading_snug, t.atoms.text]}>
        {item.title || `${badge} · ${item.rkey}`}
      </Text>

      {item.description ? (
        <Text
          numberOfLines={3}
          style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
          {item.description}
        </Text>
      ) : null}

      {item.feedContext ? (
        <Text
          numberOfLines={1}
          style={[a.text_xs, t.atoms.text_contrast_low]}>
          {item.feedContext}
        </Text>
      ) : null}
    </View>
  )

  if (item.target.kind === 'external') {
    const url = item.target.url
    return (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={item.title || badge}
        onPress={() => onOpenExternal(url)}>
        {({pressed}) => (
          <View style={[pressed && t.atoms.bg_contrast_25]}>{cardBody}</View>
        )}
      </Pressable>
    )
  }

  return (
    <Link to={item.target.to} label={item.title || l`Open ${badge}`}>
      {({pressed}) => (
        <View style={[pressed && t.atoms.bg_contrast_25]}>{cardBody}</View>
      )}
    </Link>
  )
}

function AtmosphereTab() {
  const t = useTheme()
  const {t: l} = useLingui()
  const {hasSession} = useSession()
  const openLink = useOpenLink()
  const primaryFg = accentForeground(t, t.palette.primary_500)
  const [selectedFilterId, setSelectedFilterId] = useState<string>('all')

  const activeFilter = useMemo(
    () =>
      ATMOSPHERE_NSID_FILTERS.find(f => f.id === selectedFilterId) ??
      ATMOSPHERE_NSID_FILTERS[0],
    [selectedFilterId],
  )

  const query = useForYouAtmosphereInfiniteQuery({
    nsid: activeFilter.nsid,
    enabled: hasSession,
  })

  const records = useMemo(() => {
    const pages = query.data?.pages ?? []
    const seen = new Set<string>()
    const out: HydratedAtmosphereRecord[] = []
    for (const page of pages) {
      for (const rec of page.records) {
        if (seen.has(rec.uri)) continue
        seen.add(rec.uri)
        out.push(rec)
      }
    }
    return out
  }, [query.data])

  const seedCounts = query.data?.pages[0]?.seedCounts ?? []

  const onEndReached = useCallback(() => {
    if (query.hasNextPage && !query.isFetchingNextPage) {
      void query.fetchNextPage()
    }
  }, [query])

  if (!hasSession) {
    return (
      <Layout.Center style={[a.p_lg]}>
        <Admonition type="info">
          <Trans>Sign in to view Atmosphere recommendations.</Trans>
        </Admonition>
      </Layout.Center>
    )
  }

  return (
    <List
      data={records}
      keyExtractor={item => item.uri}
      sideBorders
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      refreshing={query.isRefetching && !query.isFetchingNextPage}
      onRefresh={() => void query.refetch()}
      ListHeaderComponent={
        <View style={[a.border_b, t.atoms.border_contrast_low]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[a.px_lg, a.py_sm, a.gap_xs]}>
            {ATMOSPHERE_NSID_FILTERS.map(filter => {
              const active = filter.id === selectedFilterId
              return (
                <Pressable
                  key={filter.id}
                  accessibilityRole="button"
                  accessibilityState={{selected: active}}
                  onPress={() => setSelectedFilterId(filter.id)}
                  style={[
                    a.px_md,
                    a.py_xs,
                    a.rounded_full,
                    a.border,
                    active
                      ? [
                          {
                            backgroundColor: t.palette.primary_500,
                            borderColor: t.palette.primary_500,
                          },
                        ]
                      : [t.atoms.bg_contrast_25, t.atoms.border_contrast_low],
                  ]}>
                  <Text
                    style={[
                      a.text_xs,
                      a.font_semi_bold,
                      active ? {color: primaryFg} : t.atoms.text,
                    ]}>
                    {filter.label}
                  </Text>
                </Pressable>
              )
            })}
          </ScrollView>
          {seedCounts.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[a.px_lg, a.pb_sm, a.gap_xs]}>
              {seedCounts.map(sc => (
                <View
                  key={sc.source}
                  style={[
                    a.px_xs,
                    a.py_2xs,
                    a.rounded_xs,
                    t.atoms.bg_contrast_25,
                  ]}>
                  <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                    {`${sc.source}: ${sc.used}`}
                  </Text>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      }
      renderItem={({item}) => (
        <AtmosphereRecordRow
          item={item}
          onOpenExternal={url => void openLink(url)}
        />
      )}
      ListEmptyComponent={
        <View style={[a.p_xl, a.align_center, a.gap_md]}>
          {query.isLoading ? (
            <Loader size="lg" />
          ) : query.isError ? (
            <>
              <Text style={[a.text_sm, t.atoms.text_contrast_medium, a.text_center]}>
                {query.error instanceof Error
                  ? query.error.message
                  : l`Could not load Atmosphere feed.`}
              </Text>
              <Button
                label={l`Retry`}
                size="small"
                color="secondary"
                variant="solid"
                onPress={() => void query.refetch()}>
                <ButtonText>
                  <Trans>Retry</Trans>
                </ButtonText>
              </Button>
            </>
          ) : (
            <Text style={[a.text_sm, t.atoms.text_contrast_medium, a.text_center]}>
              <Trans>
                No Atmosphere recommendations found for this filter yet.
              </Trans>
            </Text>
          )}
        </View>
      }
      ListFooterComponent={
        query.isFetchingNextPage ? (
          <View style={[a.py_lg, a.align_center]}>
            <Loader size="md" />
          </View>
        ) : undefined
      }
    />
  )
}

function MetricTile({label, value}: {label: string; value: number}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.flex_1,
        {minWidth: '45%'},
        a.p_md,
        a.rounded_md,
        a.border,
        t.atoms.border_contrast_low,
        t.atoms.bg_contrast_25,
        a.gap_2xs,
      ]}>
      <Text style={[a.text_xl, a.font_bold, t.atoms.text]}>
        {value.toLocaleString()}
      </Text>
      <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>{label}</Text>
    </View>
  )
}

function StatsTab() {
  const t = useTheme()
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const {hasSession} = useSession()
  const openLink = useOpenLink()
  const primaryFg = accentForeground(t, t.palette.primary_500)
  const [days, setDays] = useState<number>(30)
  const query = useForYouStatsQuery(days)

  const openTopPost = useCallback(
    (post: {uri: string; url: string}) => {
      try {
        const atUri = new AtUri(post.uri)
        if (atUri.host && atUri.rkey) {
          navigation.navigate('PostThread', {
            name: atUri.host,
            rkey: atUri.rkey,
          })
          return
        }
      } catch {
        // Fall back to external URL below.
      }
      void openLink(post.url)
    },
    [navigation, openLink],
  )

  if (!hasSession) {
    return (
      <Layout.Center style={[a.p_lg]}>
        <Admonition type="info">
          <Trans>Sign in to view stats.</Trans>
        </Admonition>
      </Layout.Center>
    )
  }

  return (
    <ScrollView
      style={[a.flex_1]}
      contentContainerStyle={[a.p_lg, a.gap_lg, {paddingBottom: 96}]}>
      <View style={[a.flex_row, a.gap_xs]}>
        {STATS_DAYS_OPTIONS.map(opt => {
          const active = days === opt
          return (
            <Pressable
              key={opt}
              accessibilityRole="button"
              accessibilityState={{selected: active}}
              onPress={() => setDays(opt)}
              style={[
                a.px_md,
                a.py_xs,
                a.rounded_full,
                a.border,
                active
                  ? {
                      backgroundColor: t.palette.primary_500,
                      borderColor: t.palette.primary_500,
                    }
                  : [t.atoms.bg_contrast_25, t.atoms.border_contrast_low],
              ]}>
              <Text
                style={[
                  a.text_xs,
                  a.font_semi_bold,
                  active ? {color: primaryFg} : t.atoms.text,
                ]}>
                {`${opt}d`}
              </Text>
            </Pressable>
          )
        })}
      </View>

      {query.isLoading ? (
        <View style={[a.py_2xl, a.align_center]}>
          <Loader size="lg" />
        </View>
      ) : query.isError ? (
        <View style={[a.gap_md, a.align_center, a.py_xl]}>
          <Text style={[a.text_sm, t.atoms.text_contrast_medium, a.text_center]}>
            {query.error instanceof Error
              ? query.error.message
              : l`Could not load stats.`}
          </Text>
          <Button
            label={l`Retry`}
            size="small"
            color="secondary"
            variant="solid"
            onPress={() => void query.refetch()}>
            <ButtonText>
              <Trans>Retry</Trans>
            </ButtonText>
          </Button>
        </View>
      ) : query.data ? (
        <>
          <View style={[a.gap_sm]}>
            <Text style={[a.text_sm, a.font_bold, t.atoms.text_contrast_medium]}>
              <Trans>Your activity</Trans>
            </Text>
            <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
              <MetricTile
                label={l`Posts viewed`}
                value={query.data.activity.postsViewed}
              />
              <MetricTile
                label={l`Likes given`}
                value={query.data.activity.likesGiven}
              />
              <MetricTile
                label={l`Show more`}
                value={query.data.activity.showMore}
              />
              <MetricTile
                label={l`Show less`}
                value={query.data.activity.showLess}
              />
            </View>
          </View>

          <View style={[a.gap_sm]}>
            <Text style={[a.text_sm, a.font_bold, t.atoms.text_contrast_medium]}>
              <Trans>Curator impact</Trans>
            </Text>
            <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
              <MetricTile
                label={l`Users helped`}
                value={query.data.curator.usersHelped}
              />
              <MetricTile
                label={l`Views created`}
                value={query.data.curator.viewsCreated}
              />
              <MetricTile
                label={l`Likes created`}
                value={query.data.curator.likesCreated}
              />
            </View>
            {query.data.curator.topPosts.slice(0, 5).map(post => (
              <Pressable
                key={`cur-${post.uri}`}
                accessibilityRole="link"
                onPress={() => openTopPost(post)}
                style={[
                  a.p_md,
                  a.rounded_md,
                  a.border,
                  t.atoms.border_contrast_low,
                  a.flex_row,
                  a.justify_between,
                  a.align_center,
                  a.gap_sm,
                ]}>
                <Text
                  numberOfLines={1}
                  style={[a.text_xs, t.atoms.text_contrast_medium, a.flex_1]}>
                  {post.url}
                </Text>
                <Text
                  style={[
                    a.text_xs,
                    a.font_bold,
                    t.atoms.text,
                    {fontVariant: ['tabular-nums']},
                  ]}>
                  {l`${post.likes} likes`}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={[a.gap_sm]}>
            <Text style={[a.text_sm, a.font_bold, t.atoms.text_contrast_medium]}>
              <Trans>Your posts</Trans>
            </Text>
            <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
              <MetricTile
                label={l`Total views`}
                value={query.data.author.totalViews}
              />
              <MetricTile
                label={l`Total likes`}
                value={query.data.author.totalLikes}
              />
            </View>
            {query.data.author.topPosts.slice(0, 5).map(post => (
              <Pressable
                key={`auth-${post.uri}`}
                accessibilityRole="link"
                onPress={() => openTopPost(post)}
                style={[
                  a.p_md,
                  a.rounded_md,
                  a.border,
                  t.atoms.border_contrast_low,
                  a.flex_row,
                  a.justify_between,
                  a.align_center,
                  a.gap_sm,
                ]}>
                <Text
                  numberOfLines={1}
                  style={[a.text_xs, t.atoms.text_contrast_medium, a.flex_1]}>
                  {post.url}
                </Text>
                <Text
                  style={[
                    a.text_xs,
                    a.font_bold,
                    t.atoms.text,
                    {fontVariant: ['tabular-nums']},
                  ]}>
                  {l`${post.likes} likes`}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </ScrollView>
  )
}

function FeedsTab() {
  const t = useTheme()
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const {hasSession} = useSession()
  const {data: prefs} = usePreferencesQuery()
  const {mutateAsync: overwriteFeeds, isPending} =
    useOverwriteSavedFeedsMutation()

  const pinnedUris = useMemo(() => {
    const set = new Set<string>()
    for (const sf of prefs?.savedFeeds ?? []) {
      if (sf.pinned && sf.type === 'feed') set.add(sf.value)
    }
    return set
  }, [prefs?.savedFeeds])

  const onTogglePin = useCallback(
    async (feed: ForYouFeedCatalogItem) => {
      if (!prefs) return
      const isPinned = pinnedUris.has(feed.uri)
      try {
        if (isPinned) {
          const next = prefs.savedFeeds.filter(sf => sf.value !== feed.uri)
          await overwriteFeeds(next)
          Toast.show(l`Unpinned ${feed.title}`)
        } else {
          const existing = prefs.savedFeeds.find(sf => sf.value === feed.uri)
          const without = prefs.savedFeeds.filter(sf => sf.value !== feed.uri)
          const timelineIdx = without.findIndex(sf => sf.type === 'timeline')
          const insertIdx = timelineIdx >= 0 ? timelineIdx + 1 : 0
          const entry = {
            id: existing?.id || `fy_${feed.id}_${Date.now().toString(36)}`,
            type: 'feed' as const,
            value: feed.uri,
            pinned: true,
          }
          const next = [
            ...without.slice(0, insertIdx),
            entry,
            ...without.slice(insertIdx),
          ]
          await overwriteFeeds(next)
          Toast.show(l`Pinned ${feed.title}`)
        }
      } catch (err) {
        Toast.show(
          err instanceof Error ? err.message : l`Could not update pinned feeds`,
          'error',
        )
      }
    },
    [prefs, pinnedUris, overwriteFeeds, l],
  )

  return (
    <ScrollView style={[a.flex_1]} contentContainerStyle={{paddingBottom: 96}}>
      {FORYOU_FEED_CATALOG.map(feed => {
        const pinned = pinnedUris.has(feed.uri)
        return (
          <View
            key={feed.id}
            style={[
              a.flex_row,
              a.align_center,
              a.justify_between,
              a.gap_md,
              a.px_lg,
              a.py_md,
              a.border_b,
              t.atoms.border_contrast_low,
            ]}>
            <Pressable
              accessibilityRole="button"
              style={[a.flex_1, a.gap_2xs]}
              onPress={() =>
                navigation.navigate('CustomFeed', {
                  name: FORYOU_FEED_CREATOR_DID,
                  rkey: feed.id,
                })
              }>
              <View style={[a.flex_row, a.align_center, a.gap_xs, a.flex_wrap]}>
                <Text style={[a.text_md, a.font_bold, t.atoms.text]}>
                  {feed.title}
                </Text>
                {feed.turboOnly && (
                  <View
                    style={[
                      a.px_xs,
                      a.py_2xs,
                      a.rounded_xs,
                      t.atoms.bg_contrast_50,
                    ]}>
                    <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_high]}>
                      <Trans>Turbo</Trans>
                    </Text>
                  </View>
                )}
              </View>
              <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                {feed.subtitle}
              </Text>
            </Pressable>
            {hasSession && prefs && (
              <Button
                label={pinned ? l`Unpin ${feed.title}` : l`Pin ${feed.title}`}
                size="small"
                color={pinned ? 'primary' : 'secondary'}
                variant={pinned ? 'solid' : 'outline'}
                disabled={isPending}
                onPress={() => void onTogglePin(feed)}>
                <ButtonIcon icon={pinned ? PinFilledIcon : PinIcon} />
                <ButtonText>
                  {pinned ? <Trans>Pinned</Trans> : <Trans>Pin</Trans>}
                </ButtonText>
              </Button>
            )}
          </View>
        )
      })}
    </ScrollView>
  )
}

export function ForYouHubScreen(_props: Props) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const forYouEnabled = useForYouIntegrationEnabled()
  const pagerRef = useRef<PagerRef>(null)

  const header = (
    <Layout.Header.Outer noBottomBorder={forYouEnabled}>
      <Layout.Header.BackButton />
      <Layout.Header.Content>
        <Layout.Header.TitleText>
          <Trans>For You</Trans>
        </Layout.Header.TitleText>
      </Layout.Header.Content>
      <Layout.Header.Slot>
        <Button
          label={l`For You settings`}
          size="small"
          variant="ghost"
          color="secondary"
          shape="round"
          onPress={() => navigation.navigate('ForYouSettings')}>
          <ButtonIcon icon={GearIcon} size="md" />
        </Button>
      </Layout.Header.Slot>
    </Layout.Header.Outer>
  )

  if (!forYouEnabled) {
    return (
      <Layout.Screen testID="forYouHubScreen">
        {header}
        <Layout.Center style={[a.flex_1, a.px_xl, a.py_3xl, a.align_center, a.gap_md]}>
          <Text style={[a.text_md, a.font_semi_bold, t.atoms.text]}>
            <Trans>For You integration is disabled</Trans>
          </Text>
          <Button
            label={l`Open settings`}
            size="small"
            color="primary"
            onPress={() => navigation.navigate('ForYouSettings')}>
            <ButtonText>
              <Trans>Open settings</Trans>
            </ButtonText>
          </Button>
        </Layout.Center>
      </Layout.Screen>
    )
  }

  return (
    <Layout.Screen testID="forYouHubScreen">
      <Pager
        ref={pagerRef}
        testID="forYouPager"
        initialPage={0}
        renderTabBar={props => (
          <Layout.Center style={[a.z_10, web([a.sticky, {top: 0}])]}>
            {header}
            <TabBar
              testID="forYouTabBar"
              items={[l`Atmosphere`, l`Stats`, l`Feeds`]}
              {...props}
            />
          </Layout.Center>
        )}>
        <View key="atmosphere" style={a.flex_1}>
          <AtmosphereTab />
        </View>
        <View key="stats" style={a.flex_1}>
          <Layout.Center style={a.flex_1}>
            <StatsTab />
          </Layout.Center>
        </View>
        <View key="feeds" style={a.flex_1}>
          <Layout.Center style={a.flex_1}>
            <FeedsTab />
          </Layout.Center>
        </View>
      </Pager>
    </Layout.Screen>
  )
}
