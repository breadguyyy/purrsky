import {useCallback, useEffect, useMemo, useState} from 'react'
import {Pressable, ScrollView, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
  type NavigationProp,
} from '#/lib/routes/types'
import {SHARP_CORNERS} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {usePdsClient, useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {OAuthPermissionGate} from '#/components/dialogs/OAuthPermissionGate'
import * as SegmentedControl from '#/components/forms/SegmentedControl'
import * as TextField from '#/components/forms/TextField'
import {Image_Stroke2_Corner2_Rounded as ImageIcon} from '#/components/icons/Image'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {pickFile} from '#/features/drive/pickFile'
import {readFileBytes} from '#/features/drive/transfer'
import {uploadArticleImageBlob} from '../api'
import {ArticleBlockRenderer} from '../components/ArticleBlockRenderer'
import {emitStandardContent} from '../formats/emit'
import {blocksToMarkdown, markdownToBlocks} from '../formats/markdown'
import {
  useMyPublicationsQuery,
  usePublishArticleMutation,
  useStandardDocumentQuery,
} from '../state/queries'
import {
  clearArticleDraft,
  saveArticleDraft,
  useArticlesStore,
} from '../state/store'
import {type StandardFormat} from '../types'
import {formatDisplayName, parseAtRecordUri} from '../url'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ArticleComposer'>
type FormatChoice = 'auto' | StandardFormat
type ComposerMode = 'write' | 'preview'

const FORMAT_CHOICES: readonly FormatChoice[] = [
  'auto',
  'leaflet',
  'pckt',
  'offprint',
  'markpub',
]

function ArticleComposerInner({route}: Props) {
  const {publicationUri: initialPubUri, editRkey} = route.params ?? {}
  const t = useTheme()
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const pdsClient = usePdsClient()
  const {currentAccount} = useSession()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS

  const storedDraft = useArticlesStore(state => state.draft)
  const pubsQuery = useMyPublicationsQuery()
  const editQuery = useStandardDocumentQuery({
    did: currentAccount?.did ?? '',
    rkey: editRkey ?? '',
    enabled: Boolean(editRkey) && Boolean(currentAccount?.did),
  })
  const publishMutation = usePublishArticleMutation()

  const [mode, setMode] = useState<ComposerMode>('write')
  const [title, setTitle] = useState(() =>
    editRkey ? '' : storedDraft?.title ?? '',
  )
  const [description, setDescription] = useState(() =>
    editRkey ? '' : storedDraft?.description ?? '',
  )
  const [bodyMarkdown, setBodyMarkdown] = useState(() =>
    editRkey ? '' : storedDraft?.bodyMarkdown ?? '',
  )
  const [tagsText, setTagsText] = useState(() =>
    editRkey ? '' : storedDraft?.tagsText ?? '',
  )
  const [publicationUri, setPublicationUri] = useState<string | undefined>(
    () => initialPubUri ?? (editRkey ? undefined : storedDraft?.publicationUri),
  )
  const [formatOverride, setFormatOverride] = useState<FormatChoice>(() =>
    editRkey ? 'auto' : storedDraft?.formatOverride ?? 'auto',
  )
  const [crossPostToBsky, setCrossPostToBsky] = useState<boolean>(() =>
    editRkey ? false : storedDraft?.crossPostToBsky ?? false,
  )
  const [coverBlob, setCoverBlob] = useState<Record<string, unknown> | undefined>()
  const [coverName, setCoverName] = useState<string | undefined>()
  const [uploadingCover, setUploadingCover] = useState(false)
  const [loadedEdit, setLoadedEdit] = useState(false)

  useEffect(() => {
    if (!editRkey || loadedEdit || !editQuery.data?.document) return
    const doc = editQuery.data.document
    setTitle(doc.title)
    setDescription(doc.description ?? '')
    setBodyMarkdown(blocksToMarkdown(doc.blocks))
    setTagsText(doc.tags.join(', '))
    setPublicationUri(doc.site.startsWith('at://') ? doc.site : undefined)
    setFormatOverride(doc.format)
    setLoadedEdit(true)
  }, [editRkey, loadedEdit, editQuery.data])

  // Auto-save new drafts to MMKV
  useEffect(() => {
    if (editRkey) return
    const timer = setTimeout(() => {
      saveArticleDraft({
        title,
        description,
        bodyMarkdown,
        tagsText,
        publicationUri,
        formatOverride,
        crossPostToBsky,
      })
    }, 400)
    return () => clearTimeout(timer)
  }, [
    editRkey,
    title,
    description,
    bodyMarkdown,
    tagsText,
    publicationUri,
    formatOverride,
    crossPostToBsky,
  ])

  const publications = pubsQuery.data ?? []
  const selectedPub = publications.find(p => p.uri === publicationUri)
  const effectiveFormat: StandardFormat =
    formatOverride === 'auto'
      ? selectedPub?.format ?? 'markpub'
      : formatOverride

  const previewBlocks = useMemo(
    () => markdownToBlocks(bodyMarkdown),
    [bodyMarkdown],
  )
  const conversionPreview = useMemo(
    () => emitStandardContent(previewBlocks, effectiveFormat),
    [previewBlocks, effectiveFormat],
  )

  const insertSnippet = useCallback((snippet: string) => {
    setBodyMarkdown(prev => (prev ? `${prev}\n${snippet}` : snippet))
  }, [])

  const handlePickCover = useCallback(async () => {
    const picked = await pickFile()
    if (!picked) return
    setUploadingCover(true)
    try {
      const bytes = await readFileBytes(picked.uri)
      const blob = await uploadArticleImageBlob(
        pdsClient,
        bytes,
        picked.mimeType || 'image/jpeg',
      )
      setCoverBlob(blob)
      setCoverName(picked.name)
      Toast.show(l`Cover image uploaded.`)
    } catch {
      Toast.show(l`Could not upload cover image.`, {type: 'error'})
    } finally {
      setUploadingCover(false)
    }
  }, [pdsClient, l])

  const handlePublish = useCallback(async () => {
    if (!title.trim() || !bodyMarkdown.trim()) {
      Toast.show(l`Title and article body are required.`, {type: 'error'})
      return
    }
    const tags = tagsText
      .split(',')
      .map(tag => tag.trim().replace(/^#/, ''))
      .filter(Boolean)
    const site =
      selectedPub?.uri ??
      (currentAccount?.handle ? `https://${currentAccount.handle}` : 'https://standard.site')

    try {
      const res = await publishMutation.mutateAsync({
        editRkey,
        title,
        description,
        bodyMarkdown,
        tags,
        site,
        publication: selectedPub,
        targetFormat: effectiveFormat,
        coverBlob,
        crossPostToBsky,
        publishedAt: editQuery.data?.document.publishedAt,
      })
      if (!editRkey) clearArticleDraft()
      Toast.show(editRkey ? l`Article updated!` : l`Article published!`)
      const parsed = parseAtRecordUri(res.uri)
      if (parsed) {
        navigation.navigate('ArticleReader', {
          did: parsed.did,
          rkey: parsed.rkey,
        })
      } else {
        navigation.goBack()
      }
    } catch (err) {
      Toast.show(
        err instanceof Error ? err.message : l`Failed to publish article.`,
        {type: 'error'},
      )
    }
  }, [
    title,
    bodyMarkdown,
    tagsText,
    selectedPub,
    currentAccount?.handle,
    publishMutation,
    editRkey,
    description,
    effectiveFormat,
    coverBlob,
    crossPostToBsky,
    editQuery.data?.document.publishedAt,
    navigation,
    l,
  ])

  const canPublish =
    Boolean(title.trim()) &&
    Boolean(bodyMarkdown.trim()) &&
    !publishMutation.isPending &&
    !uploadingCover

  return (
    <Layout.Screen testID="articleComposerScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content align="left">
          <Layout.Header.TitleText>
            {editRkey ? l`Edit article` : l`Write article`}
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Button
          label={editRkey ? l`Update` : l`Publish`}
          size="small"
          color="primary"
          disabled={!canPublish}
          onPress={() => void handlePublish()}>
          <ButtonText>
            {publishMutation.isPending
              ? l`Saving…`
              : editRkey
                ? l`Update`
                : l`Publish`}
          </ButtonText>
        </Button>
      </Layout.Header.Outer>

      {editRkey && editQuery.isLoading ? (
        <Layout.Center style={[a.flex_1, a.align_center, a.justify_center]}>
          <Loader size="lg" />
        </Layout.Center>
      ) : (
        <Layout.Content
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            a.px_lg,
            a.py_md,
            a.gap_md,
            {paddingBottom: 96, maxWidth: 680, width: '100%', alignSelf: 'center'},
          ]}>
          {/* Publication target */}
          <View style={[a.gap_xs]}>
            <Text style={[a.text_xs, a.font_bold, t.atoms.text_contrast_medium]}>
              <Trans>Publication</Trans>
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[a.flex_row, a.gap_xs]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{selected: !publicationUri}}
                onPress={() => setPublicationUri(undefined)}
                style={[
                  a.px_sm,
                  a.py_2xs,
                  a.rounded_full,
                  !publicationUri
                    ? {backgroundColor: t.palette.primary_500}
                    : t.atoms.bg_contrast_50,
                  sharp,
                ]}>
                <Text
                  style={[
                    a.text_xs,
                    a.font_semi_bold,
                    !publicationUri ? {color: '#fff'} : t.atoms.text_contrast_high,
                  ]}>
                  <Trans>Standalone</Trans>
                </Text>
              </Pressable>
              {publications.map(pub => {
                const active = pub.uri === publicationUri
                return (
                  <Pressable
                    key={pub.uri}
                    accessibilityRole="button"
                    accessibilityState={{selected: active}}
                    onPress={() => setPublicationUri(pub.uri)}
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
                      {pub.name} ({formatDisplayName(pub.format)})
                    </Text>
                  </Pressable>
                )
              })}
            </ScrollView>
          </View>

          {/* Content format target */}
          <View style={[a.gap_xs]}>
            <Text style={[a.text_xs, a.font_bold, t.atoms.text_contrast_medium]}>
              {l`Wire format (emitting ${formatDisplayName(effectiveFormat)})`}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[a.flex_row, a.gap_xs]}>
              {FORMAT_CHOICES.map(choice => {
                const active = formatOverride === choice
                const label =
                  choice === 'auto'
                    ? l`Auto`
                    : formatDisplayName(choice)
                return (
                  <Pressable
                    key={choice}
                    accessibilityRole="button"
                    accessibilityState={{selected: active}}
                    onPress={() => setFormatOverride(choice)}
                    style={[
                      a.px_sm,
                      a.py_2xs,
                      a.rounded_full,
                      active
                        ? {backgroundColor: t.palette.primary_100}
                        : t.atoms.bg_contrast_25,
                      sharp,
                    ]}>
                    <Text
                      style={[
                        a.text_xs,
                        a.font_semi_bold,
                        active
                          ? {color: t.palette.primary_600}
                          : t.atoms.text_contrast_medium,
                      ]}>
                      {label}
                    </Text>
                  </Pressable>
                )
              })}
            </ScrollView>
          </View>

          {conversionPreview.issues.length > 0 ? (
            <Admonition type="warning">
              {l`${conversionPreview.issues.length} block formatting note(s) for ${formatDisplayName(effectiveFormat)}: ${conversionPreview.issues[0].message}`}
            </Admonition>
          ) : null}

          <TextField.Root>
            <TextField.Input
              label={l`Article title`}
              placeholder={l`Title`}
              value={title}
              onChangeText={setTitle}
            />
          </TextField.Root>

          <TextField.Root>
            <TextField.Input
              label={l`Subtitle or summary`}
              placeholder={l`Short description (optional)`}
              value={description}
              onChangeText={setDescription}
            />
          </TextField.Root>

          <View style={[a.flex_row, a.align_center, a.gap_sm]}>
            <View style={[a.flex_1]}>
              <TextField.Root>
                <TextField.Input
                  label={l`Tags`}
                  placeholder={l`Tags (comma-separated)`}
                  value={tagsText}
                  onChangeText={setTagsText}
                  autoCapitalize="none"
                />
              </TextField.Root>
            </View>
            <Button
              label={l`Upload cover image`}
              size="small"
              color={coverBlob ? 'primary_subtle' : 'secondary'}
              disabled={uploadingCover}
              onPress={() => void handlePickCover()}>
              <ButtonIcon icon={ImageIcon} />
              <ButtonText>
                {uploadingCover
                  ? l`Uploading…`
                  : coverName
                    ? l`Cover set`
                    : l`Cover`}
              </ButtonText>
            </Button>
          </View>

          <SegmentedControl.Root
            label={l`Editor mode`}
            type="tabs"
            size="small"
            value={mode}
            onChange={setMode}>
            <SegmentedControl.Item value="write" label={l`Write`}>
              <SegmentedControl.ItemText>
                <Trans>Write</Trans>
              </SegmentedControl.ItemText>
            </SegmentedControl.Item>
            <SegmentedControl.Item value="preview" label={l`Preview`}>
              <SegmentedControl.ItemText>
                <Trans>Preview</Trans>
              </SegmentedControl.ItemText>
            </SegmentedControl.Item>
          </SegmentedControl.Root>

          {mode === 'write' ? (
            <View style={[a.gap_xs]}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[a.flex_row, a.gap_xs]}>
                <Button
                  label={l`Heading`}
                  size="tiny"
                  color="secondary"
                  onPress={() => insertSnippet('## Heading')}>
                  <ButtonText>H2</ButtonText>
                </Button>
                <Button
                  label={l`Bold`}
                  size="tiny"
                  color="secondary"
                  onPress={() => insertSnippet('**bold text**')}>
                  <ButtonText>B</ButtonText>
                </Button>
                <Button
                  label={l`Italic`}
                  size="tiny"
                  color="secondary"
                  onPress={() => insertSnippet('*italic text*')}>
                  <ButtonText>I</ButtonText>
                </Button>
                <Button
                  label={l`Quote`}
                  size="tiny"
                  color="secondary"
                  onPress={() => insertSnippet('> quote')}>
                  <ButtonText>Quote</ButtonText>
                </Button>
                <Button
                  label={l`Code block`}
                  size="tiny"
                  color="secondary"
                  onPress={() => insertSnippet('```\ncode\n```')}>
                  <ButtonText>Code</ButtonText>
                </Button>
                <Button
                  label={l`Link`}
                  size="tiny"
                  color="secondary"
                  onPress={() => insertSnippet('[label](https://example.com)')}>
                  <ButtonText>Link</ButtonText>
                </Button>
              </ScrollView>

              <TextField.Root>
                <TextField.Input
                  label={l`Article body in Markdown`}
                  placeholder={l`Write your post in Markdown…`}
                  value={bodyMarkdown}
                  onChangeText={setBodyMarkdown}
                  multiline
                  textAlignVertical="top"
                  style={[{minHeight: 260}]}
                />
              </TextField.Root>
            </View>
          ) : (
            <View
              style={[
                a.p_md,
                a.rounded_md,
                a.border,
                t.atoms.border_contrast_low,
                t.atoms.bg,
                {minHeight: 220},
                sharp,
              ]}>
              {previewBlocks.length > 0 ? (
                <ArticleBlockRenderer blocks={previewBlocks} />
              ) : (
                <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                  <Trans>Nothing to preview yet.</Trans>
                </Text>
              )}
            </View>
          )}

          {!editRkey ? (
            <Button
              label={l`Cross-post to Bluesky`}
              size="small"
              color={crossPostToBsky ? 'primary_subtle' : 'secondary'}
              onPress={() => setCrossPostToBsky(prev => !prev)}>
              <ButtonText>
                {crossPostToBsky
                  ? l`✓ Cross-post to Bluesky with Standard.site card`
                  : l`Cross-post to Bluesky`}
              </ButtonText>
            </Button>
          ) : null}
        </Layout.Content>
      )}
    </Layout.Screen>
  )
}

export function ArticleComposerScreen(props: Props) {
  const {hasSession} = useSession()
  const {t: l} = useLingui()
  if (!hasSession) {
    return (
      <Layout.Screen testID="articleComposerScreen">
        <Layout.Header.Outer>
          <Layout.Header.BackButton />
          <Layout.Header.Content align="left">
            <Layout.Header.TitleText>
              {l`Write article`}
            </Layout.Header.TitleText>
          </Layout.Header.Content>
        </Layout.Header.Outer>
        <Layout.Center style={[a.p_lg]}>
          <Admonition type="info">
            <Trans>Sign in to write and publish Standard.site articles.</Trans>
          </Admonition>
        </Layout.Center>
      </Layout.Screen>
    )
  }
  return (
    <OAuthPermissionGate permission="standard" style={[a.p_lg]}>
      <ArticleComposerInner {...props} />
    </OAuthPermissionGate>
  )
}
