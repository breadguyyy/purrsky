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
import {useSession} from '#/state/session'
import {List} from '#/view/com/util/List'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as SegmentedControl from '#/components/forms/SegmentedControl'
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
import {useArticlesStore} from '../state/store'
import {type StandardDocument, type StandardFormat} from '../types'
import {formatDisplayName, parseAtRecordUri} from '../url'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'Articles'>
type ArticlesTab = 'reading' | 'writing'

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
  const {hasSession} = useSession()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS

  useSyncAtmosphereStandardSiteQueries()
  const draft = useArticlesStore(state => state.draft)
  const subsQuery = useMySubscriptionsQuery()
  const feedQuery = useSubscribedArticlesQuery()
  const myPubsQuery = useMyPublicationsQuery()
  const myDocsQuery = useMyDocumentsQuery()
  const createPub = useCreatePublicationMutation()

  const [tab, setTab] = useState<ArticlesTab>('reading')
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
      setLookupError(l`Enter a handle (e.g. pckt.blog) or at:// URI`)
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
        setLookupError(l`No standard.site articles found on that account.`)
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

  const handleCreatePublication = useCallback(async () => {
    if (!pubName.trim() || !pubUrl.trim()) return
    await createPub.mutateAsync({
      name: pubName,
      url: pubUrl,
      description: pubDesc,
    })
    setPubName('')
    setPubUrl('')
    setPubDesc('')
    setShowNewPub(false)
  }, [pubName, pubUrl, pubDesc, createPub])

  const activeReadingDocs = useMemo(
    () => (lookupDocs !== null ? lookupDocs : feedQuery.data ?? []),
    [lookupDocs, feedQuery.data],
  )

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
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.title}
        onPress={() => openArticle(item)}
        style={[
          a.flex_row,
          a.gap_md,
          a.px_lg,
          a.py_md,
          a.border_b,
          t.atoms.border_contrast_low,
          t.atoms.bg,
        ]}>
        <View style={[a.flex_1, a.gap_xs]}>
          <View style={[a.flex_row, a.align_center, a.gap_xs]}>
            {item.publication?.icon ? (
              <Image
                source={{uri: item.publication.icon}}
                accessibilityIgnoresInvertColors
                contentFit="cover"
                style={[{width: 16, height: 16, borderRadius: 4}]}
              />
            ) : (
              <PlatformIcon format={item.format} />
            )}
            <Text
              numberOfLines={1}
              style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium, a.flex_shrink]}>
              {item.publication?.name ?? formatDisplayName(item.format)}
            </Text>
            <Text style={[a.text_xs, t.atoms.text_contrast_low]}>·</Text>
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              {formatDisplayName(item.format)}
            </Text>
          </View>
          <Text numberOfLines={2} style={[a.text_md, a.font_bold, a.leading_snug]}>
            {item.title}
          </Text>
          {item.description ? (
            <Text
              numberOfLines={2}
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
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
            style={[{width: 84, height: 84, borderRadius: 10}, sharp]}
          />
        ) : null}
      </Pressable>
    )
  }

  const renderTabBar = () => (
    <View style={[a.px_lg, a.py_sm, a.border_b, t.atoms.border_contrast_low, t.atoms.bg]}>
      <SegmentedControl.Root
        label={l`Articles view`}
        type="tabs"
        size="small"
        value={tab}
        onChange={setTab}>
        <SegmentedControl.Item value="reading" label={l`Reading`}>
          <SegmentedControl.ItemText>
            <Trans>Reading</Trans>
          </SegmentedControl.ItemText>
        </SegmentedControl.Item>
        <SegmentedControl.Item value="writing" label={l`My writing`}>
          <SegmentedControl.ItemText>
            <Trans>My writing</Trans>
          </SegmentedControl.ItemText>
        </SegmentedControl.Item>
      </SegmentedControl.Root>
    </View>
  )

  return (
    <Layout.Screen testID="articlesHomeScreen">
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

      {tab === 'reading' ? (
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
            <View>
              {renderTabBar()}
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
                  <Trans>Open blog by handle or at:// URI</Trans>
                </Text>
                <View style={[a.flex_row, a.align_center, a.gap_sm]}>
                  <View style={[a.flex_1]}>
                    <TextField.Root isInvalid={Boolean(lookupError)}>
                      <TextField.Input
                        label={l`Blog handle or AT-URI`}
                        placeholder="pckt.blog"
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
                  <View style={[a.flex_row, a.align_center, a.justify_between, a.pt_2xs]}>
                    <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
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
                        <Trans>Back to subscriptions</Trans>
                      </ButtonText>
                    </Button>
                  </View>
                ) : null}
              </View>
            </View>
          }
          renderItem={({item}) => renderArticleRow({item})}
          ListEmptyComponent={
            <View style={[a.px_xl, a.py_3xl, a.align_center, a.gap_md]}>
              {lookupLoading || subsQuery.isLoading || feedQuery.isLoading ? (
                <Loader size="lg" />
              ) : lookupDocs !== null ? (
                <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                  <Trans>No articles published on this account.</Trans>
                </Text>
              ) : !hasSession ? (
                <Text style={[a.text_sm, a.text_center, t.atoms.text_contrast_medium]}>
                  <Trans>
                    Look up any Leaflet, pckt, Offprint, or Standard.site blog
                    above, or sign in to view your subscriptions.
                  </Trans>
                </Text>
              ) : (subsQuery.data?.length ?? 0) === 0 ? (
                <Text style={[a.text_sm, a.text_center, t.atoms.text_contrast_medium]}>
                  <Trans>
                    No publication subscriptions yet. Open a blog above (try
                    pckt.blog) or tap any Standard.site article in your feed to
                    subscribe!
                  </Trans>
                </Text>
              ) : (
                <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                  <Trans>No recent articles from your subscriptions.</Trans>
                </Text>
              )}
            </View>
          }
        />
      ) : (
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
            <View>
              {renderTabBar()}
              {!hasSession ? (
                <View style={[a.p_lg]}>
                  <Admonition type="info">
                    <Trans>
                      Sign in to manage your Standard.site publications and
                      articles.
                    </Trans>
                  </Admonition>
                </View>
              ) : (
                <View style={[a.gap_sm]}>
                  {draft ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => navigation.navigate('ArticleComposer')}
                      style={[
                        a.mx_lg,
                        a.mt_md,
                        a.p_md,
                        a.rounded_md,
                        a.border,
                        t.atoms.border_contrast_low,
                        {backgroundColor: t.palette.primary_25},
                        sharp,
                      ]}>
                      <Text style={[a.text_xs, a.font_bold, {color: t.palette.primary_600}]}>
                        <Trans>Resume saved draft</Trans>
                      </Text>
                      <Text numberOfLines={1} style={[a.text_md, a.font_bold]}>
                        {draft.title || l`Untitled draft`}
                      </Text>
                    </Pressable>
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
                      <Text style={[a.text_xs, a.font_bold, t.atoms.text_contrast_medium]}>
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
                            placeholder="https://example.com"
                            autoCapitalize="none"
                            autoCorrect={false}
                            value={pubUrl}
                            onChangeText={setPubUrl}
                          />
                        </TextField.Root>
                        <TextField.Root>
                          <TextField.Input
                            label={l`Description (optional)`}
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
                            !pubUrl.trim()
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
                        <View style={[a.flex_row, a.align_center, a.gap_sm, a.flex_1]}>
                          <PlatformIcon format={pub.format} />
                          <View style={[a.flex_1]}>
                            <Text numberOfLines={1} style={[a.text_sm, a.font_bold]}>
                              {pub.name}
                            </Text>
                            <Text numberOfLines={1} style={[a.text_xs, t.atoms.text_contrast_medium]}>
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
                      a.py_xs,
                      t.atoms.bg_contrast_25,
                      a.border_b,
                      t.atoms.border_contrast_low,
                    ]}>
                    <Text style={[a.text_xs, a.font_bold, t.atoms.text_contrast_medium]}>
                      <Trans>Published documents</Trans>
                    </Text>
                  </View>
                </View>
              )}
            </View>
          }
          renderItem={({item}) => renderArticleRow({item, showEdit: true})}
          ListEmptyComponent={
            hasSession ? (
              <View style={[a.px_xl, a.py_2xl, a.align_center, a.gap_md]}>
                {myDocsQuery.isLoading ? (
                  <Loader size="lg" />
                ) : (
                  <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                    <Trans>You have not published any articles yet.</Trans>
                  </Text>
                )}
              </View>
            ) : undefined
          }
        />
      )}
    </Layout.Screen>
  )
}
