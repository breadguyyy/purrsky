import {useCallback, useImperativeHandle, useState} from 'react'
import {
  type ListRenderItemInfo,
  type StyleProp,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {useBottomBarOffset} from '#/lib/hooks/useBottomBarOffset'
import {type NavigationProp} from '#/lib/routes/types'
import {SHARP_CORNERS} from '#/lib/shapes'
import {logger} from '#/logger'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {EmptyState} from '#/view/com/util/EmptyState'
import {List, type ListRef} from '#/view/com/util/List'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {Leaflet as LeafletIcon} from '#/components/icons/community/Leaflet'
import {Offprint as OffprintIcon} from '#/components/icons/community/Offprint'
import {Pckt as PcktIcon} from '#/components/icons/community/Pckt'
import {StandardSite as StandardSiteIcon} from '#/components/icons/community/StandardSite'
import {PageText_Stroke2_Corner0_Rounded as ArticlesIcon} from '#/components/icons/PageText'
import {Link} from '#/components/Link'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {useRepoArticlesQuery} from '../state/queries'
import {type StandardDocument, type StandardFormat} from '../types'
import {formatDisplayName, makeArticleReaderLink} from '../url'

interface SectionRef {
  scrollToTop: () => void
}

function keyExtractor(item: StandardDocument) {
  return item.uri
}

function PlatformIcon({format}: {format: StandardFormat}) {
  const t = useTheme()
  switch (format) {
    case 'leaflet':
      return <LeafletIcon size="xs" style={t.atoms.text_contrast_medium} />
    case 'pckt':
      return <PcktIcon size="xs" style={t.atoms.text_contrast_medium} />
    case 'offprint':
      return <OffprintIcon size="xs" style={t.atoms.text_contrast_medium} />
    case 'markpub':
      return <StandardSiteIcon size="xs" style={t.atoms.text_contrast_medium} />
  }
}

/**
 * The profile's Articles tab. `site.standard.*` documents and publications
 * live on the author's PDS, so this mirrors `ProfilePacks` and loads only when
 * the tab is focused.
 */
export function ProfileArticles({
  ref,
  scrollElRef,
  did,
  headerOffset,
  enabled,
  style,
  testID,
  isMe,
}: {
  ref?: React.Ref<SectionRef>
  scrollElRef: ListRef
  did: string
  headerOffset: number
  enabled: boolean
  style?: StyleProp<ViewStyle>
  testID?: string
  isMe: boolean
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const bottomBarOffset = useBottomBarOffset(100)
  const {height} = useWindowDimensions()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS
  const [isPTRing, setIsPTRing] = useState(false)
  const {data, refetch, isError} = useRepoArticlesQuery({did, enabled})

  const publications = data?.publications ?? []
  const documents = data?.documents ?? []

  useImperativeHandle(ref, () => ({
    scrollToTop: () => {},
  }))

  const onRefresh = useCallback(async () => {
    setIsPTRing(true)
    try {
      await refetch()
    } catch (err) {
      logger.error('Failed to refresh standard.site articles', {message: err})
    }
    setIsPTRing(false)
  }, [refetch])

  const renderItem = useCallback(
    ({item, index}: ListRenderItemInfo<StandardDocument>) => {
      const readerTo = makeArticleReaderLink({
        did: item.did,
        rkey: item.rkey,
        webUrl: item.canonicalUrl,
      })
      const dateStr = item.publishedAt
        ? new Date(item.publishedAt).toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          })
        : undefined
      return (
        <View style={[a.px_md, index === 0 ? a.pt_lg : a.pt_sm]}>
          <Link
            to={readerTo}
            label={item.title}
            style={[
              a.rounded_md,
              a.border,
              a.overflow_hidden,
              t.atoms.border_contrast_low,
              t.atoms.bg_contrast_25,
              sharp,
            ]}>
            {item.coverUrl ? (
              <Image
                source={{uri: item.coverUrl}}
                accessibilityIgnoresInvertColors
                contentFit="cover"
                style={[a.w_full, {height: 140}]}
              />
            ) : null}
            <View style={[a.p_md, a.gap_xs]}>
              <View style={[a.flex_row, a.align_center, a.gap_xs]}>
                <PlatformIcon format={item.format} />
                <Text
                  numberOfLines={1}
                  style={[
                    a.text_xs,
                    a.font_semi_bold,
                    t.atoms.text_contrast_medium,
                    a.flex_shrink,
                  ]}>
                  {item.publication?.name ?? formatDisplayName(item.format)}
                </Text>
                {dateStr ? (
                  <>
                    <Text style={[a.text_xs, t.atoms.text_contrast_low]}>·</Text>
                    <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                      {dateStr}
                    </Text>
                  </>
                ) : null}
              </View>
              <Text
                numberOfLines={2}
                style={[a.text_md, a.font_bold, a.leading_snug, t.atoms.text]}>
                {item.title}
              </Text>
              {item.description ? (
                <Text
                  numberOfLines={2}
                  style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
                  {item.description}
                </Text>
              ) : null}
            </View>
          </Link>
        </View>
      )
    },
    [t, sharp],
  )

  return (
    <View testID={testID} style={style}>
      <List
        testID={testID ? `${testID}-flatlist` : undefined}
        ref={scrollElRef}
        data={documents}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        refreshing={isPTRing}
        headerOffset={headerOffset}
        contentContainerStyle={{
          minHeight: height + headerOffset,
          paddingBottom: bottomBarOffset,
        }}
        removeClippedSubviews={true}
        desktopFixedHeight
        onRefresh={() => void onRefresh()}
        ListHeaderComponent={
          publications.length > 0 ? (
            <View
              style={[
                a.px_md,
                a.pt_md,
                a.flex_row,
                a.flex_wrap,
                a.gap_xs,
              ]}>
              {publications.map(pub => (
                <View
                  key={pub.uri}
                  style={[
                    a.flex_row,
                    a.align_center,
                    a.gap_xs,
                    a.px_sm,
                    a.py_2xs,
                    a.rounded_full,
                    a.border,
                    t.atoms.border_contrast_low,
                    t.atoms.bg_contrast_25,
                    sharp,
                  ]}>
                  <PlatformIcon format={pub.format} />
                  <Text
                    numberOfLines={1}
                    style={[a.text_xs, a.font_semi_bold, t.atoms.text]}>
                    {pub.name}
                  </Text>
                </View>
              ))}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          data ? (
            isError ? (
              <View style={[a.px_lg, a.py_lg]}>
                <Text style={[t.atoms.text_contrast_medium]}>
                  <Trans>Could not load articles.</Trans>
                </Text>
              </View>
            ) : (
              <View style={[a.px_lg, a.align_center, a.justify_center]}>
                <EmptyState
                  icon={ArticlesIcon}
                  message={
                    isMe
                      ? l`You have not published any standard.site articles yet.`
                      : l`No standard.site articles yet.`
                  }
                />
                {isMe ? (
                  <Button
                    label={l`Write article`}
                    color="primary"
                    size="small"
                    style={[a.mt_sm]}
                    onPress={() => navigation.navigate('ArticleComposer')}>
                    <ButtonText>
                      <Trans>Write article</Trans>
                    </ButtonText>
                  </Button>
                ) : null}
              </View>
            )
          ) : (
            <View style={[a.py_2xl, a.align_center]}>
              <Loader size="lg" />
            </View>
          )
        }
      />
    </View>
  )
}
