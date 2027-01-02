import {useCallback, useMemo, useRef, useState} from 'react'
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
import {useSession} from '#/state/session'
import {Pager, type PagerRef} from '#/view/com/pager/Pager'
import {TabBar} from '#/view/com/pager/TabBar'
import {List} from '#/view/com/util/List'
import {atoms as a, useTheme, web} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as TextField from '#/components/forms/TextField'
import {Leaflet as LeafletIcon} from '#/components/icons/community/Leaflet'
import {Offprint as OffprintIcon} from '#/components/icons/community/Offprint'
import {Pckt as PcktIcon} from '#/components/icons/community/Pckt'
import {StandardSite as StandardSiteIcon} from '#/components/icons/community/StandardSite'
import {Pencil_Stroke2_Corner0_Rounded as WriteIcon} from '#/components/icons/Pencil'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {fetchRepoDocuments, resolveHandleDid} from '../api'
import {
  useCreatePublicationMutation,
  useMyDocumentsQuery,
  useMyPublicationsQuery,
  useMySubscriptionsQuery,
  useSubscribedArticlesQuery,
  useSyncAtmosphereStandardSiteQueries,
} from '../state/queries'
import {clearArticleDraft, useArticlesStore} from '../state/store'
import {type StandardDocument, type StandardFormat} from '../types'
import {formatDisplayName, parseAtRecordUri} from '../url'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'Articles'>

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

export function ArticlesHomeScreen({}: Props) {
  const t = useTheme()
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const {hasSession, currentAccount} = useSession()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS
  const pagerRef = useRef<PagerRef>(null)

  useSyncAtmosphereStandardSiteQueries()
  const draft = useArticlesStore(state => state.draft)
  const subsQuery = useMySubscriptionsQuery()
  const feedQuery = useSubscribedArticlesQuery()
  const myPubsQuery = useMyPublicationsQuery()
  const myDocsQuery = useMyDocumentsQuery()
  const createPub = useCreatePublicationMutation()

  const [lookupInput, setLookupInput] = useState('')
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupError, setLookupError] = useState<string | undefined>()
  const [lookupDocs, setLookupDocs] = useState<StandardDocument[] | null>(null)
  const [lookupLabel, setLookupLabel] = useState<string | undefined>()

  const [showNewPub, setShowNewPub] = useState(false)
  const [pubName, setPubName] = useState('')
  const [pubUrl, setPubUrl] = useState('')
  const [pubDesc, setPubDesc] = useState('')

  const openArticle = useCallback(
    (doc: StandardDocument) => {
      navigation.navigate('ArticleReader', {
        did: doc.did,
        rkey: doc.rkey,
        url: doc.canonicalUrl,
      })
    },
    [navigation],
  )

  const handleLookup = useCallback(async () => {
    const raw = lookupInput.trim()
    if (!raw) {
      setLookupError(l`Enter a handle or at:// URI`)
      return
    }
    setLookupError(undefined)
    if (raw.startsWith('at://')) {
      const parsed = parseAtRecordUri(raw)
      if (!parsed) {
        setLookupError(l`Invalid at:// URI`)
        return
      }
      if (parsed.collection === 'site.standard.document') {
        navigation.navigate('ArticleReader', {
          did: parsed.did,
          rkey: parsed.rkey,
        })
        return
      }
    }
    setLookupLoading(true)
    try {
      const targetDid = raw.startsWith('at://')
        ? parseAtRecordUri(raw)?.did ?? raw
        : await resolveHandleDid(raw)
      const docs = await fetchRepoDocuments(targetDid, 25)
      setLookupLabel(raw.replace(/^@/, ''))
      setLookupDocs(docs)
      if (docs.length === 0) {
        setLookupError(l`No articles found.`)
      }
    } catch (err) {
      setLookupDocs(null)
      setLookupError(
        err instanceof Error ? err.message : l`Could not load articles.`,
      )
    } finally {
      setLookupLoading(false)
    }
  }, [lookupInput, navigation, l])

  const defaultPubUrl = currentAccount?.handle
    ? `https://${currentAccount.handle}`
    : ''

  const handleCreatePublication = useCallback(async () => {
    const finalUrl = pubUrl.trim() || defaultPubUrl
    if (!pubName.trim() || !finalUrl) return
    await createPub.mutateAsync({
      name: pubName,
      url: finalUrl,
      description: pubDesc,
    })
    setPubName('')
    setPubUrl('')
    setPubDesc('')
    setShowNewPub(false)
  }, [pubName, pubUrl, defaultPubUrl, pubDesc, createPub])

  const activeReadingDocs = useMemo(
    () => (lookupDocs !== null ? lookupDocs : feedQuery.data ?? []),
    [lookupDocs, feedQuery.data],
  )

  const draftWordCount = useMemo(() => {
    if (!draft?.bodyMarkdown) return 0
    return draft.bodyMarkdown.trim().split(/\s+/).filter(Boolean).length
  }, [draft?.bodyMarkdown])

  const renderArticleRow = ({
    item,
    showEdit = false,
  }: {
    item: StandardDocument
    showEdit?: boolean
  }) => {
    const dateStr = item.publishedAt
      ? new Date(item.publishedAt).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        })
      : ''
    const hasPubName = Boolean(item.publication?.name)
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.title}
        onPress={() => openArticle(item)}
        style={({pressed}) => [
          a.flex_row,
          a.gap_md,
          a.px_lg,
          a.py_md,
          a.border_b,
          t.atoms.border_contrast_low,
          pressed ? t.atoms.bg_contrast_25 : t.atoms.bg,
        ]}>
        <View style={[a.flex_1, a.gap_xs]}>
          <View style={[a.flex_row, a.align_center, a.gap_xs]}>
            {item.publication?.icon ? (
              <Image
                source={{uri: item.publication.icon}}
                accessibilityIgnoresInvertColors
                contentFit="cover"
                style={[{width: 18, height: 18, borderRadius: 4}]}
              />
            ) : (
              <PlatformIcon format={item.format} />
            )}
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
            {hasPubName ? (
              <>
                <Text style={[a.text_xs, t.atoms.text_contrast_low]}>·</Text>
                <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                  {formatDisplayName(item.format)}
                </Text>
              </>
            ) : null}
          </View>
          <Text numberOfLines={2} style={[a.text_lg, a.font_bold, a.leading_snug]}>
            {item.title}
          </Text>
          {item.description ? (
            <Text
              numberOfLines={2}
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
              {item.description}
            </Text>
          ) : null}
          <View style={[a.flex_row, a.align_center, a.justify_between]}>
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              {dateStr ? `${dateStr} · ` : ''}
              {l`${item.readingMinutes} min read`}
            </Text>
            {showEdit ? (
              <Button
                label={l`Edit article`}
                size="tiny"
                color="secondary"
                onPress={() =>
                  navigation.navigate('ArticleComposer', {
                    editRkey: item.rkey,
                    publicationUri: item.site.startsWith('at://')
                      ? item.site
                      : undefined,
                  })
                }>
                <ButtonText>
                  <Trans>Edit</Trans>
                </ButtonText>
              </Button>
            ) : null}
          </View>
        </View>
        {item.coverUrl ? (
          <Image
            source={{uri: item.coverUrl}}
            accessibilityIgnoresInvertColors
            contentFit="cover"
            style={[
              a.rounded_md,
              a.border,
              t.atoms.border_contrast_low,
              {width: 92, height: 72},
              sharp,
            ]}
          />
        ) : null}
      </Pressable>
    )
  }

  return (
    <Layout.Screen testID="articlesHomeScreen">
      <Pager
        ref={pagerRef}
        testID="articlesPager"
        initialPage={0}
        renderTabBar={props => (
          <Layout.Center style={[a.z_10, web([a.sticky, {top: 0}])]}>
            <Layout.Header.Outer noBottomBorder>
              <Layout.Header.BackButton />
              <Layout.Header.Content align="left">
                <Layout.Header.TitleText>
                  <Trans>Articles</Trans>
                </Layout.Header.TitleText>
              </Layout.Header.Content>
              <Button
                label={l`Write article`}
                size="small"
                color="primary"
                onPress={() => navigation.navigate('ArticleComposer')}>
                <ButtonIcon icon={WriteIcon} />
                <ButtonText>
                  <Trans>Write</Trans>
                </ButtonText>
              </Button>
            </Layout.Header.Outer>
            <TabBar
              testID="articlesTabBar"
              items={[l`Reading`, l`Writing`]}
              {...props}
            />
          </Layout.Center>
        )}>
        <View key="reading" style={a.flex_1}>
          <List
            data={activeReadingDocs}
            keyExtractor={item => item.uri}
            sideBorders
            refreshing={feedQuery.isRefetching}
            onRefresh={() => {
              if (lookupDocs === null) void feedQuery.refetch()
            }}
            contentContainerStyle={{paddingBottom: 96}}
            ListHeaderComponent={
              <View
                style={[
                  a.px_lg,
                  a.py_sm,
                  a.gap_xs,
                  a.border_b,
                  t.atoms.border_contrast_low,
                  t.atoms.bg,
                ]}>
                <View style={[a.flex_row, a.align_center, a.gap_sm]}>
                  <View style={[a.flex_1]}>
                    <TextField.Root isInvalid={Boolean(lookupError)}>
                      <TextField.Input
                        label={l`Blog handle or AT-URI`}
                        placeholder={l`Handle or at:// URI (e.g. pckt.blog)`}
                        value={lookupInput}
                        onChangeText={val => {
                          setLookupInput(val)
                          if (lookupError) setLookupError(undefined)
                        }}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="go"
                        onSubmitEditing={() => void handleLookup()}
                      />
                    </TextField.Root>
                  </View>
                  <Button
                    label={l`Open`}
                    size="small"
                    color="primary"
                    disabled={lookupLoading}
                    onPress={() => void handleLookup()}>
                    <ButtonText>
                      <Trans>Open</Trans>
                    </ButtonText>
                  </Button>
                </View>
                {lookupError ? (
                  <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
                    {lookupError}
                  </Text>
                ) : null}
                {lookupDocs !== null ? (
                  <View
                    style={[
                      a.flex_row,
                      a.align_center,
                      a.justify_between,
                      a.pt_2xs,
                    ]}>
                    <Text
                      style={[
                        a.text_xs,
                        a.font_semi_bold,
                        t.atoms.text_contrast_medium,
                      ]}>
                      {l`Showing ${lookupLabel ?? ''}`}
                    </Text>
                    <Button
                      label={l`Clear`}
                      size="tiny"
                      color="secondary"
                      onPress={() => {
                        setLookupDocs(null)
                        setLookupLabel(undefined)
                        setLookupInput('')
                      }}>
                      <ButtonText>
                        <Trans>Clear</Trans>
                      </ButtonText>
                    </Button>
                  </View>
                ) : null}
              </View>
            }
            renderItem={({item}) => renderArticleRow({item})}
            ListEmptyComponent={
              <View style={[a.px_xl, a.py_3xl, a.align_center, a.gap_md]}>
                {lookupLoading || subsQuery.isLoading || feedQuery.isLoading ? (
                  <Loader size="lg" />
                ) : lookupDocs !== null ? (
                  <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                    <Trans>No articles found.</Trans>
                  </Text>
                ) : !hasSession ? (
                  <Text
                    style={[a.text_sm, a.text_center, t.atoms.text_contrast_medium]}>
                    <Trans>Sign in for subscriptions or search above.</Trans>
                  </Text>
                ) : (subsQuery.data?.length ?? 0) === 0 ? (
                  <Text
                    style={[a.text_sm, a.text_center, t.atoms.text_contrast_medium]}>
                    <Trans>No subscriptions yet.</Trans>
                  </Text>
                ) : (
                  <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                    <Trans>No recent articles.</Trans>
                  </Text>
                )}
              </View>
            }
          />
        </View>

        <View key="writing" style={a.flex_1}>
          <List
            data={myDocsQuery.data ?? []}
            keyExtractor={item => item.uri}
            sideBorders
            refreshing={myDocsQuery.isRefetching || myPubsQuery.isRefetching}
            onRefresh={() => {
              void myPubsQuery.refetch()
              void myDocsQuery.refetch()
            }}
            contentContainerStyle={{paddingBottom: 96}}
            ListHeaderComponent={
              !hasSession ? (
                <View style={[a.p_lg]}>
                  <Admonition type="info">
                    <Trans>Sign in to publish articles.</Trans>
                  </Admonition>
                </View>
              ) : (
                <View style={[a.gap_sm]}>
                  {draft ? (
                    <View
                      style={[
                        a.mx_lg,
                        a.mt_md,
                        a.p_md,
                        a.rounded_md,
                        a.border,
                        t.atoms.border_contrast_low,
                        {backgroundColor: t.palette.primary_25},
                        a.flex_row,
                        a.align_center,
                        a.gap_sm,
                        sharp,
                      ]}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => navigation.navigate('ArticleComposer')}
                        style={[a.flex_1, a.gap_2xs]}>
                        <Text
                          style={[
                            a.text_xs,
                            a.font_bold,
                            {color: t.palette.primary_600},
                          ]}>
                          {draftWordCount > 0
                            ? l`Draft · ${draftWordCount} words`
                            : l`Saved draft`}
                        </Text>
                        <Text numberOfLines={1} style={[a.text_md, a.font_bold]}>
                          {draft.title || l`Untitled draft`}
                        </Text>
                      </Pressable>
                      <Button
                        label={l`Discard draft`}
                        size="tiny"
                        color="secondary"
                        onPress={() => clearArticleDraft()}>
                        <ButtonText>
                          <Trans>Discard</Trans>
                        </ButtonText>
                      </Button>
                    </View>
                  ) : null}

                  <View
                    style={[
                      a.px_lg,
                      a.py_md,
                      a.gap_sm,
                      a.border_b,
                      t.atoms.border_contrast_low,
                      t.atoms.bg,
                    ]}>
                    <View style={[a.flex_row, a.align_center, a.justify_between]}>
                      <Text
                        style={[
                          a.text_sm,
                          a.font_bold,
                          t.atoms.text_contrast_medium,
                        ]}>
                        <Trans>Publications</Trans>
                      </Text>
                      <Button
                        label={l`New publication`}
                        size="tiny"
                        color="secondary"
                        onPress={() => setShowNewPub(prev => !prev)}>
                        <ButtonIcon icon={PlusIcon} />
                        <ButtonText>
                          {showNewPub ? l`Cancel` : l`New`}
                        </ButtonText>
                      </Button>
                    </View>

                    {showNewPub ? (
                      <View style={[a.gap_xs]}>
                        <TextField.Root>
                          <TextField.Input
                            label={l`Publication name`}
                            placeholder={l`My Blog`}
                            value={pubName}
                            onChangeText={setPubName}
                          />
                        </TextField.Root>
                        <TextField.Root>
                          <TextField.Input
                            label={l`Publication URL`}
                            placeholder={
                              defaultPubUrl
                                ? l`Optional (${defaultPubUrl})`
                                : 'https://example.com'
                            }
                            autoCapitalize="none"
                            autoCorrect={false}
                            value={pubUrl}
                            onChangeText={setPubUrl}
                          />
                        </TextField.Root>
                        <TextField.Root>
                          <TextField.Input
                            label={l`Description (optional)`}
                            placeholder={l`Description (optional)`}
                            value={pubDesc}
                            onChangeText={setPubDesc}
                          />
                        </TextField.Root>
                        {createPub.isError ? (
                          <Admonition type="error">
                            {createPub.error instanceof Error
                              ? createPub.error.message
                              : l`Could not create publication.`}
                          </Admonition>
                        ) : null}
                        <Button
                          label={l`Create publication`}
                          size="small"
                          color="primary"
                          disabled={
                            createPub.isPending ||
                            !pubName.trim() ||
                            !(pubUrl.trim() || defaultPubUrl)
                          }
                          onPress={() => void handleCreatePublication()}>
                          <ButtonText>
                            <Trans>Create publication</Trans>
                          </ButtonText>
                        </Button>
                      </View>
                    ) : null}

                    {(myPubsQuery.data ?? []).map(pub => (
                      <View
                        key={pub.uri}
                        style={[
                          a.flex_row,
                          a.align_center,
                          a.justify_between,
                          a.gap_sm,
                          a.p_sm,
                          a.rounded_md,
                          a.border,
                          t.atoms.border_contrast_low,
                          t.atoms.bg_contrast_25,
                          sharp,
                        ]}>
                        <View
                          style={[a.flex_row, a.align_center, a.gap_sm, a.flex_1]}>
                          <PlatformIcon format={pub.format} />
                          <View style={[a.flex_1]}>
                            <Text numberOfLines={1} style={[a.text_sm, a.font_bold]}>
                              {pub.name}
                            </Text>
                            <Text
                              numberOfLines={1}
                              style={[a.text_xs, t.atoms.text_contrast_medium]}>
                              {formatDisplayName(pub.format)} · {pub.url}
                            </Text>
                          </View>
                        </View>
                        <Button
                          label={l`Write in ${pub.name}`}
                          size="tiny"
                          color="secondary"
                          onPress={() =>
                            navigation.navigate('ArticleComposer', {
                              publicationUri: pub.uri,
                            })
                          }>
                          <ButtonText>
                            <Trans>Write</Trans>
                          </ButtonText>
                        </Button>
                      </View>
                    ))}
                  </View>

                  <View
                    style={[
                      a.px_lg,
                      a.py_sm,
                      t.atoms.bg_contrast_25,
                      a.border_b,
                      t.atoms.border_contrast_low,
                    ]}>
                    <Text
                      style={[
                        a.text_sm,
                        a.font_bold,
                        t.atoms.text_contrast_medium,
                      ]}>
                      <Trans>Published</Trans>
                    </Text>
                  </View>
                </View>
              )
            }
            renderItem={({item}) => renderArticleRow({item, showEdit: true})}
            ListEmptyComponent={
              hasSession ? (
                <View style={[a.px_xl, a.py_2xl, a.align_center, a.gap_md]}>
                  {myDocsQuery.isLoading ? (
                    <Loader size="lg" />
                  ) : (
                    <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                      <Trans>No published articles yet.</Trans>
                    </Text>
                  )}
                </View>
              ) : undefined
            }
          />
        </View>
      </Pager>
    </Layout.Screen>
  )
}
