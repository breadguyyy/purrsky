import {useState} from 'react'
import {Pressable, View} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {makeProfileLink} from '#/lib/routes/links'
import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
  type NavigationProp,
} from '#/lib/routes/types'
import {SHARP_CORNERS} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {useSession} from '#/state/session'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme, utils} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {ArrowOutOfBox_Stroke2_Corner0_Rounded as ShareIcon} from '#/components/icons/Arrow'
import {
  Bubble_Stroke2_Corner2_Rounded as CommentIcon,
  Bubbles_Stroke2_Corner2_Rounded as ForumsIcon,
} from '#/components/icons/Bubble'
import {Leaflet as LeafletIcon} from '#/components/icons/community/Leaflet'
import {Offprint as OffprintIcon} from '#/components/icons/community/Offprint'
import {Pckt as PcktIcon} from '#/components/icons/community/Pckt'
import {StandardSite as StandardSiteIcon} from '#/components/icons/community/StandardSite'
import {
  Heart2_Filled_Stroke2_Corner0_Rounded as HeartFilledIcon,
  Heart2_Stroke2_Corner0_Rounded as HeartIcon,
} from '#/components/icons/Heart2'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ExternalIcon} from '#/components/icons/Square'
import * as Layout from '#/components/Layout'
import {useLightboxControls} from '#/components/Lightbox/state'
import {Link} from '#/components/Link'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {useForumCommunitiesQuery} from '#/features/forums/state/queries'
import {useForumsStore} from '#/features/forums/state/store'
import {DEFAULT_REDTHAT_PROVIDER_ID} from '#/features/forums/url'
import {ArticleBlockRenderer} from '../components/ArticleBlockRenderer'
import {
  useMyRecommendationsQuery,
  useMySubscriptionsQuery,
  useStandardDocumentQuery,
  useSyncAtmosphereStandardSiteQueries,
  useToggleRecommendationMutation,
  useToggleSubscriptionMutation,
} from '../state/queries'
import {type StandardFormat} from '../types'
import {formatDisplayName, parseAtRecordUri} from '../url'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ArticleReader'>

function PlatformBadgeIcon({format}: {format: StandardFormat}) {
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

export function ArticleReaderScreen({route}: Props) {
  const {did, rkey, url: fallbackUrl} = route.params
  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()
  const {openComposer} = useOpenComposer()
  const navigation = useNavigation<NavigationProp>()
  const {hasSession} = useSession()
  const {openLightbox} = useLightboxControls()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS
  const [showForumPicker, setShowForumPicker] = useState(false)
  const [readProgress, setReadProgress] = useState(0)

  useSyncAtmosphereStandardSiteQueries()
  const savedCommunities = useForumsStore(state => state.savedCommunities)
  const forumCommunitiesQuery = useForumCommunitiesQuery({
    providerId: DEFAULT_REDTHAT_PROVIDER_ID,
    enabled: showForumPicker,
  })

  const docQuery = useStandardDocumentQuery({did, rkey})
  const subsQuery = useMySubscriptionsQuery()
  const recsQuery = useMyRecommendationsQuery()
  const toggleSub = useToggleSubscriptionMutation()
  const toggleRec = useToggleRecommendationMutation()

  const doc = docQuery.data?.document
  const author = docQuery.data?.author
  const webUrl = doc?.canonicalUrl ?? fallbackUrl

  const existingSub = doc?.publication?.uri
    ? subsQuery.data?.find(s => s.targetUri === doc.publication!.uri)
    : undefined
  const existingRec = doc
    ? recsQuery.data?.find(r => r.targetUri === doc.uri)
    : undefined

  const publishedDate = doc?.publishedAt
    ? new Date(doc.publishedAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : undefined

  const openBlueskyThread = () => {
    const ref = doc?.bskyPostRef
    if (!ref) return
    const parsed = parseAtRecordUri(ref.uri)
    if (!parsed) return
    navigation.navigate('PostThread', {name: parsed.did, rkey: parsed.rkey})
  }

  return (
    <Layout.Screen testID="articleReaderScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content align="left">
          <Layout.Header.TitleText>
            {doc?.publication?.name ?? author?.displayName ?? l`Article`}
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        {webUrl ? (
          <Layout.Header.Slot>
            <Button
              label={l`Open original web page`}
              size="small"
              color="secondary"
              shape="round"
              onPress={() => void openLink(webUrl)}>
              <ButtonIcon icon={ExternalIcon} />
            </Button>
          </Layout.Header.Slot>
        ) : null}
      </Layout.Header.Outer>
      {doc ? (
        <View style={[a.w_full, {height: 2}, t.atoms.bg_contrast_25]}>
          <View
            style={{
              height: 2,
              width: `${Math.round(readProgress * 100)}%`,
              backgroundColor: t.palette.primary_500,
            }}
          />
        </View>
      ) : null}

      {!doc ? (
        <Layout.Center style={[a.flex_1, a.px_xl, a.py_3xl, a.align_center, a.gap_md]}>
          {docQuery.isLoading ? (
            <Loader size="lg" />
          ) : (
            <>
              <Text style={[a.text_sm, a.text_center, t.atoms.text_contrast_medium]}>
                {docQuery.error instanceof Error
                  ? docQuery.error.message
                  : l`Could not load this article.`}
              </Text>
              <View style={[a.flex_row, a.gap_sm]}>
                <Button
                  label={l`Retry`}
                  size="small"
                  color="secondary"
                  onPress={() => void docQuery.refetch()}>
                  <ButtonText>
                    <Trans>Retry</Trans>
                  </ButtonText>
                </Button>
                {fallbackUrl ? (
                  <Button
                    label={l`Open on web`}
                    size="small"
                    color="primary"
                    onPress={() => void openLink(fallbackUrl)}>
                    <ButtonText>
                      <Trans>Open on web</Trans>
                    </ButtonText>
                  </Button>
                ) : null}
              </View>
            </>
          )}
        </Layout.Center>
      ) : (
        <Layout.Content
          scrollEventThrottle={32}
          onScroll={e => {
            const {contentOffset, contentSize, layoutMeasurement} = e.nativeEvent
            const denom = Math.max(1, contentSize.height - layoutMeasurement.height)
            const next = Math.min(1, Math.max(0, contentOffset.y / denom))
            if (Math.abs(next - readProgress) >= 0.01 || next === 0 || next === 1) {
              setReadProgress(next)
            }
          }}
          contentContainerStyle={[
            a.px_lg,
            a.py_lg,
            a.gap_lg,
            {paddingBottom: 96, maxWidth: 660, width: '100%', alignSelf: 'center'},
          ]}>
          {/* Publication masthead */}
          {doc.publication ? (
            <View
              style={[
                a.flex_row,
                a.align_center,
                a.justify_between,
                a.gap_sm,
                a.p_sm,
                a.rounded_md,
                a.border,
                t.atoms.border_contrast_low,
                {backgroundColor: utils.alpha(t.palette.primary_500, 0.06)},
                sharp,
              ]}>
              <View style={[a.flex_row, a.align_center, a.gap_sm, a.flex_1]}>
                {doc.publication.icon ? (
                  <Image
                    source={{uri: doc.publication.icon}}
                    accessibilityIgnoresInvertColors
                    contentFit="cover"
                    style={[{width: 28, height: 28, borderRadius: 6}]}
                  />
                ) : (
                  <PlatformBadgeIcon format={doc.format} />
                )}
                <View style={[a.flex_1]}>
                  <Text
                    numberOfLines={1}
                    style={[a.text_sm, a.font_bold, t.atoms.text]}>
                    {doc.publication.name}
                  </Text>
                  <View style={[a.flex_row, a.align_center, a.gap_xs]}>
                    <PlatformBadgeIcon format={doc.format} />
                    <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                      {formatDisplayName(doc.format)}
                    </Text>
                  </View>
                </View>
              </View>
              {hasSession ? (
                <Button
                  label={existingSub ? l`Unsubscribe` : l`Subscribe`}
                  size="tiny"
                  color={existingSub ? 'secondary' : 'primary'}
                  disabled={toggleSub.isPending}
                  onPress={() =>
                    toggleSub.mutate({
                      publicationUri: doc.publication!.uri,
                      existingRecordUri: existingSub?.recordUri,
                    })
                  }>
                  <ButtonText>
                    {existingSub ? l`Subscribed` : l`Subscribe`}
                  </ButtonText>
                </Button>
              ) : null}
            </View>
          ) : (
            <View style={[a.flex_row, a.align_center, a.gap_xs]}>
              <PlatformBadgeIcon format={doc.format} />
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                {formatDisplayName(doc.format)}
              </Text>
            </View>
          )}

          {/* Cover image */}
          {doc.coverUrl ? (
            <Pressable
              accessibilityRole="imagebutton"
              accessibilityLabel={doc.title}
              onPress={() =>
                openLightbox({
                  images: [
                    {
                      uri: doc.coverUrl!,
                      thumbUri: doc.coverUrl!,
                      dimensions: null,
                      thumbDimensions: null,
                      thumbRect: null,
                      alt: doc.title,
                      type: 'image',
                    },
                  ],
                  index: 0,
                })
              }
              style={[
                a.w_full,
                a.overflow_hidden,
                a.rounded_lg,
                t.atoms.bg_contrast_25,
                {aspectRatio: 16 / 9, maxHeight: 320},
                sharp,
              ]}>
              <Image
                source={{uri: doc.coverUrl}}
                accessibilityIgnoresInvertColors
                contentFit="cover"
                style={[a.w_full, a.h_full]}
              />
            </Pressable>
          ) : null}

          {/* Title, description & byline */}
          <View style={[a.gap_sm]}>
            <Text style={[a.text_2xl, a.font_bold, a.leading_tight]}>
              {doc.title}
            </Text>
            {doc.description ? (
              <Text
                style={[a.text_md, a.leading_normal, t.atoms.text_contrast_medium]}>
                {doc.description}
              </Text>
            ) : null}

            <View style={[a.flex_row, a.align_center, a.flex_wrap, a.gap_xs, a.pt_xs]}>
              <Link
                to={makeProfileLink({
                  did: author?.did ?? did,
                  handle: author?.handle ?? did,
                })}
                label={author?.displayName || author?.handle || did}>
                <View style={[a.flex_row, a.align_center, a.gap_xs]}>
                  <UserAvatar
                    type="user"
                    size={22}
                    avatar={author?.avatar}
                    did={author?.did ?? did}
                  />
                  <Text style={[a.text_sm, a.font_semi_bold, t.atoms.text]}>
                    {author?.displayName || (author?.handle ? `@${author.handle}` : did)}
                  </Text>
                </View>
              </Link>
              {publishedDate ? (
                <>
                  <Text style={[a.text_xs, t.atoms.text_contrast_low]}>·</Text>
                  <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                    {publishedDate}
                  </Text>
                </>
              ) : null}
              <Text style={[a.text_xs, t.atoms.text_contrast_low]}>·</Text>
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                {l`${doc.readingMinutes} min read`}
              </Text>
            </View>

            {doc.tags.length > 0 ? (
              <View style={[a.flex_row, a.flex_wrap, a.gap_xs, a.pt_2xs]}>
                {doc.tags.map(tag => (
                  <View
                    key={tag}
                    style={[
                      a.px_sm,
                      a.py_2xs,
                      a.rounded_full,
                      t.atoms.bg_contrast_50,
                      sharp,
                    ]}>
                    <Text style={[a.text_xs, t.atoms.text_contrast_high]}>
                      #{tag}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          <View style={[a.border_b, t.atoms.border_contrast_low]} />

          {/* Body */}
          {doc.blocks.length > 0 ? (
            <ArticleBlockRenderer blocks={doc.blocks} />
          ) : (
            <Admonition type="info">
              <Trans>Body stored externally.</Trans>
            </Admonition>
          )}

          {/* Footer actions */}
          <View style={[a.border_t, t.atoms.border_contrast_low, a.pt_md, a.gap_sm]}>
            {(toggleSub.isError || toggleRec.isError) ? (
              <Admonition type="error">
                <Trans>Could not update record on your PDS.</Trans>
              </Admonition>
            ) : null}
            <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
              {hasSession ? (
                <Button
                  label={existingRec ? l`Remove recommendation` : l`Recommend article`}
                  size="small"
                  color={existingRec ? 'primary_subtle' : 'secondary'}
                  disabled={toggleRec.isPending}
                  onPress={() =>
                    toggleRec.mutate({
                      documentUri: doc.uri,
                      existingRecordUri: existingRec?.recordUri,
                    })
                  }>
                  <ButtonIcon icon={existingRec ? HeartFilledIcon : HeartIcon} />
                  <ButtonText>
                    {existingRec ? l`Recommended` : l`Recommend`}
                  </ButtonText>
                </Button>
              ) : null}
              {doc.bskyPostRef ? (
                <Button
                  label={l`Discuss on Bluesky`}
                  size="small"
                  color="secondary"
                  onPress={openBlueskyThread}>
                  <ButtonIcon icon={CommentIcon} />
                  <ButtonText>
                    <Trans>Discuss</Trans>
                  </ButtonText>
                </Button>
              ) : null}
              {hasSession && webUrl ? (
                <Button
                  label={l`Share to Bluesky`}
                  size="small"
                  color="secondary"
                  onPress={() => openComposer({externalUri: webUrl})}>
                  <ButtonIcon icon={ShareIcon} />
                  <ButtonText>
                    <Trans>Share</Trans>
                  </ButtonText>
                </Button>
              ) : null}
              {hasSession && doc.uri && doc.cid && webUrl ? (
                <Button
                  label={l`Discuss in Forums`}
                  size="small"
                  color={showForumPicker ? 'primary_subtle' : 'secondary'}
                  onPress={() => setShowForumPicker(prev => !prev)}>
                  <ButtonIcon icon={ForumsIcon} />
                  <ButtonText>
                    <Trans>Forums</Trans>
                  </ButtonText>
                </Button>
              ) : null}
              {webUrl ? (
                <Button
                  label={l`Open original web page`}
                  size="small"
                  color="secondary"
                  onPress={() => void openLink(webUrl)}>
                  <ButtonIcon icon={ExternalIcon} />
                  <ButtonText>
                    <Trans>Open web</Trans>
                  </ButtonText>
                </Button>
              ) : null}
            </View>

            {showForumPicker && doc.uri && doc.cid && webUrl ? (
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
                <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
                  <Trans>Share to a forum community</Trans>
                </Text>
                {(() => {
                  const shareArticle = {
                    articleUri: doc.uri,
                    articleCid: doc.cid,
                    uri: webUrl,
                    title: doc.title,
                    description: doc.description,
                  }
                  const seen = new Set<string>()
                  const options: Array<{
                    key: string
                    providerId: string
                    community: string
                    host?: string
                    name: string
                  }> = []
                  for (const saved of savedCommunities) {
                    const key = `${saved.providerId}:${saved.host}:${saved.did}`
                    if (seen.has(key)) continue
                    seen.add(key)
                    options.push({
                      key,
                      providerId: saved.providerId,
                      community: saved.handle || saved.did,
                      host: saved.host,
                      name: saved.name,
                    })
                  }
                  for (const found of forumCommunitiesQuery.data?.communities ?? []) {
                    const key = `${found.providerId}:${found.host}:${found.did}`
                    if (seen.has(key)) continue
                    seen.add(key)
                    options.push({
                      key,
                      providerId: found.providerId,
                      community: found.handle || found.did,
                      host: found.host,
                      name: found.name,
                    })
                    if (options.length >= 12) break
                  }
                  if (options.length === 0) {
                    return forumCommunitiesQuery.isLoading ? (
                      <Loader size="sm" />
                    ) : (
                      <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                        <Trans>No forum communities available yet.</Trans>
                      </Text>
                    )
                  }
                  return (
                    <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
                      {options.map(opt => (
                        <Button
                          key={opt.key}
                          label={opt.name}
                          size="tiny"
                          color="secondary"
                          onPress={() => {
                            setShowForumPicker(false)
                            navigation.navigate('ForumCommunity', {
                              provider: opt.providerId,
                              community: opt.community,
                              host: opt.host,
                              shareArticle,
                            })
                          }}>
                          <ButtonText>{opt.name}</ButtonText>
                        </Button>
                      ))}
                    </View>
                  )
                })()}
              </View>
            ) : null}
          </View>
        </Layout.Content>
      )}
    </Layout.Screen>
  )
}
