import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native'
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
import * as Toggle from '#/components/forms/Toggle'
import {Image_Stroke2_Corner2_Rounded as ImageIcon} from '#/components/icons/Image'
import {SettingsGear2_Stroke2_Corner0_Rounded as OptionsIcon} from '#/components/icons/SettingsGear2'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {pickFile} from '#/features/drive/pickFile'
import {readFileBytes} from '#/features/drive/transfer'
import {accentForeground} from '#/features/themes/accentForeground'
import {resolvePdsEndpoint, uploadArticleImageBlob} from '../api'
import {ArticleBlockRenderer} from '../components/ArticleBlockRenderer'
import {emitStandardContent} from '../formats/emit'
import {
  blocksToMarkdown,
  estimateReadingMinutes,
  markdownToBlocks,
} from '../formats/markdown'
import {extractBlobCid, pdsBlobUrl} from '../formats/parse'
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
  const primaryFg = accentForeground(t, t.palette.primary_500)

  const storedDraft = useArticlesStore(state => state.draft)
  const pubsQuery = useMyPublicationsQuery()
  const editQuery = useStandardDocumentQuery({
    did: currentAccount?.did ?? '',
    rkey: editRkey ?? '',
    enabled: Boolean(editRkey) && Boolean(currentAccount?.did),
  })
  const publishMutation = usePublishArticleMutation()

  const [mode, setMode] = useState<ComposerMode>('write')
  const [showOptions, setShowOptions] = useState(false)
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
  const [coverBlob, setCoverBlob] = useState<
    Record<string, unknown> | undefined
  >()
  const [coverName, setCoverName] = useState<string | undefined>()
  const [uploadingCover, setUploadingCover] = useState(false)
  const [uploadingInlineImage, setUploadingInlineImage] = useState(false)
  const [loadedEdit, setLoadedEdit] = useState(false)
  const [selection, setSelection] = useState({start: 0, end: 0})
  const bodyInputRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const autoSelectedPubRef = useRef(false)
  const inlineBlobsRef = useRef<Record<string, Record<string, unknown>>>({})

  const publications = pubsQuery.data ?? []

  // Auto-select the first publication once for fresh articles so the user can
  // start writing immediately while still being able to pick Standalone.
  useEffect(() => {
    if (
      autoSelectedPubRef.current ||
      editRkey ||
      initialPubUri ||
      storedDraft ||
      publicationUri ||
      publications.length === 0
    ) {
      return
    }
    autoSelectedPubRef.current = true
    setPublicationUri(publications[0].uri)
  }, [editRkey, initialPubUri, storedDraft, publicationUri, publications])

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

  const selectedPub = publications.find(p => p.uri === publicationUri)
  const effectiveFormat: StandardFormat =
    formatOverride === 'auto'
      ? selectedPub?.format ?? 'markpub'
      : formatOverride

  const wordCount = useMemo(() => {
    const trimmed = bodyMarkdown.trim()
    return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0
  }, [bodyMarkdown])
  const readMinutes = useMemo(
    () => estimateReadingMinutes(bodyMarkdown),
    [bodyMarkdown],
  )

  const parsedTags = useMemo(
    () =>
      tagsText
        .split(',')
        .map(tag => tag.trim().replace(/^#/, ''))
        .filter(Boolean),
    [tagsText],
  )

  const optionsSetCount =
    (coverBlob ? 1 : 0) +
    (parsedTags.length > 0 ? 1 : 0) +
    (!editRkey && crossPostToBsky ? 1 : 0) +
    (formatOverride !== 'auto' ? 1 : 0)

  const hasDraftContent = Boolean(
    title.trim() || description.trim() || bodyMarkdown.trim() || tagsText.trim(),
  )

  const previewBlocks = useMemo(
    () => markdownToBlocks(bodyMarkdown),
    [bodyMarkdown],
  )
  const conversionPreview = useMemo(
    () => emitStandardContent(previewBlocks, effectiveFormat),
    [previewBlocks, effectiveFormat],
  )

  const applyWrap = useCallback(
    (prefix: string, suffix: string, placeholder: string) => {
      setBodyMarkdown(prev => {
        const start = Math.min(selection.start, prev.length)
        const end = Math.min(Math.max(start, selection.end), prev.length)
        const selected = prev.slice(start, end)
        const inner = selected || placeholder
        return prev.slice(0, start) + prefix + inner + suffix + prev.slice(end)
      })
      bodyInputRef.current?.focus()
    },
    [selection],
  )

  const applyLinePrefix = useCallback(
    (prefix: string, placeholder: string) => {
      setBodyMarkdown(prev => {
        const start = Math.min(selection.start, prev.length)
        const end = Math.min(Math.max(start, selection.end), prev.length)
        const selected = prev.slice(start, end)
        if (selected) {
          const prefixed = selected
            .split('\n')
            .map(line => (line.startsWith(prefix) ? line : `${prefix}${line}`))
            .join('\n')
          return prev.slice(0, start) + prefixed + prev.slice(end)
        }
        const lineStart = prev.lastIndexOf('\n', Math.max(0, start - 1)) + 1
        const before = prev.slice(0, lineStart)
        const after = prev.slice(lineStart)
        if (after.length === 0 || after.startsWith('\n')) {
          return before + prefix + placeholder + after
        }
        return before + prefix + after
      })
      bodyInputRef.current?.focus()
    },
    [selection],
  )

  const applyCodeFormat = useCallback(() => {
    setBodyMarkdown(prev => {
      const start = Math.min(selection.start, prev.length)
      const end = Math.min(Math.max(start, selection.end), prev.length)
      const selected = prev.slice(start, end)
      if (selected && !selected.includes('\n')) {
        return `${prev.slice(0, start)}\`${selected}\`${prev.slice(end)}`
      }
      const inner = selected || 'code'
      const needsLeadingNl = start > 0 && prev[start - 1] !== '\n'
      const needsTrailingNl = end < prev.length && prev[end] !== '\n'
      return (
        prev.slice(0, start) +
        (needsLeadingNl ? '\n' : '') +
        `\`\`\`\n${inner}\n\`\`\`` +
        (needsTrailingNl ? '\n' : '') +
        prev.slice(end)
      )
    })
    bodyInputRef.current?.focus()
  }, [selection])

  const applyLinkFormat = useCallback(() => {
    setBodyMarkdown(prev => {
      const start = Math.min(selection.start, prev.length)
      const end = Math.min(Math.max(start, selection.end), prev.length)
      const selected = prev.slice(start, end) || 'label'
      return `${prev.slice(0, start)}[${selected}](https://)${prev.slice(end)}`
    })
    bodyInputRef.current?.focus()
  }, [selection])

  const handleInsertInlineImage = useCallback(async () => {
    if (!currentAccount?.did) return
    const picked = await pickFile()
    if (!picked) return
    setUploadingInlineImage(true)
    try {
      const bytes = await readFileBytes(picked.uri)
      const blob = await uploadArticleImageBlob(
        pdsClient,
        bytes,
        picked.mimeType || 'image/jpeg',
      )
      const cid = extractBlobCid(blob)
      if (!cid) {
        throw new Error('Missing CID for uploaded image.')
      }
      const pds = await resolvePdsEndpoint(currentAccount.did)
      const url = pdsBlobUrl(pds, currentAccount.did, cid)
      inlineBlobsRef.current[url] = blob
      const alt = (picked.name || 'image').replace(/\.[^.]+$/, '')
      const markdown = `\n![${alt}](${url})\n`
      setBodyMarkdown(prev => {
        const start = Math.min(selection.start, prev.length)
        const end = Math.min(Math.max(start, selection.end), prev.length)
        return prev.slice(0, start) + markdown + prev.slice(end)
      })
      Toast.show(l`Image inserted.`)
    } catch {
      Toast.show(l`Could not upload image.`, {type: 'error'})
    } finally {
      setUploadingInlineImage(false)
    }
  }, [currentAccount?.did, pdsClient, selection, l])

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

  const handleDiscardDraft = useCallback(() => {
    clearArticleDraft()
    setTitle('')
    setDescription('')
    setBodyMarkdown('')
    setTagsText('')
    setCoverBlob(undefined)
    setCoverName(undefined)
    setFormatOverride('auto')
    setCrossPostToBsky(false)
    inlineBlobsRef.current = {}
    Toast.show(l`Draft discarded.`)
  }, [l])

  const handlePublish = useCallback(async () => {
    if (!title.trim() || !bodyMarkdown.trim()) {
      Toast.show(l`Title and body are required.`, {type: 'error'})
      return
    }
    const site =
      selectedPub?.uri ??
      (currentAccount?.handle
        ? `https://${currentAccount.handle}`
        : 'https://standard.site')

    try {
      const res = await publishMutation.mutateAsync({
        editRkey,
        title,
        description,
        bodyMarkdown,
        tags: parsedTags,
        site,
        publication: selectedPub,
        targetFormat: effectiveFormat,
        coverBlob,
        inlineBlobs: inlineBlobsRef.current,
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
    parsedTags,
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
    !uploadingCover &&
    !uploadingInlineImage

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
            {
              paddingBottom: 96,
              maxWidth: 660,
              width: '100%',
              alignSelf: 'center',
            },
          ]}>
          {/* Compact metadata & mode bar */}
          <View style={[a.gap_sm]}>
            <View
              style={[
                a.flex_row,
                a.align_center,
                a.justify_between,
                a.gap_sm,
                a.flex_wrap,
              ]}>
              <View style={[a.flex_row, a.align_center, a.gap_xs, a.flex_shrink]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={l`Change publication`}
                  onPress={() => setShowOptions(prev => !prev)}
                  style={[
                    a.px_sm,
                    a.py_2xs,
                    a.rounded_full,
                    t.atoms.bg_contrast_50,
                    a.flex_shrink,
                    sharp,
                  ]}>
                  <Text
                    numberOfLines={1}
                    style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_high]}>
                    {selectedPub?.name ?? l`Standalone`}
                    {formatOverride !== 'auto'
                      ? ` · ${formatDisplayName(effectiveFormat)}`
                      : ''}
                  </Text>
                </Pressable>
                <Button
                  label={l`Article options`}
                  size="tiny"
                  color={showOptions || optionsSetCount > 0 ? 'primary_subtle' : 'secondary'}
                  onPress={() => setShowOptions(prev => !prev)}>
                  <ButtonIcon icon={OptionsIcon} />
                  <ButtonText>
                    {optionsSetCount > 0
                      ? l`Options (${optionsSetCount})`
                      : l`Options`}
                  </ButtonText>
                </Button>
              </View>
              <Text
                style={[
                  a.text_xs,
                  t.atoms.text_contrast_medium,
                  {fontVariant: ['tabular-nums']},
                ]}>
                {wordCount === 1
                  ? l`1 word`
                  : l`${wordCount} words`}{' '}
                · {l`${readMinutes} min`}
              </Text>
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
          </View>

          {/* Collapsible options panel */}
          {showOptions ? (
            <View
              style={[
                a.p_md,
                a.rounded_md,
                a.border,
                t.atoms.border_contrast_low,
                t.atoms.bg_contrast_25,
                a.gap_md,
                sharp,
              ]}>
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
                    onPress={() => {
                      autoSelectedPubRef.current = true
                      setPublicationUri(undefined)
                    }}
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
                        !publicationUri
                          ? {color: primaryFg}
                          : t.atoms.text_contrast_high,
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
                        onPress={() => {
                          autoSelectedPubRef.current = true
                          setPublicationUri(pub.uri)
                        }}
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
                            active
                              ? {color: primaryFg}
                              : t.atoms.text_contrast_high,
                          ]}>
                          {pub.name}
                        </Text>
                      </Pressable>
                    )
                  })}
                </ScrollView>
              </View>

              <View style={[a.flex_row, a.align_center, a.gap_sm]}>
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
                {coverBlob ? (
                  <Button
                    label={l`Remove cover image`}
                    size="tiny"
                    color="secondary"
                    onPress={() => {
                      setCoverBlob(undefined)
                      setCoverName(undefined)
                    }}>
                    <ButtonText>
                      <Trans>Remove</Trans>
                    </ButtonText>
                  </Button>
                ) : null}
              </View>

              <TextField.Root>
                <TextField.Input
                  label={l`Tags`}
                  placeholder={l`Tags (comma-separated)`}
                  value={tagsText}
                  onChangeText={setTagsText}
                  autoCapitalize="none"
                />
              </TextField.Root>

              {!editRkey ? (
                <Toggle.Item
                  name="article_cross_post"
                  label={l`Cross-post to Bluesky`}
                  value={crossPostToBsky}
                  onChange={setCrossPostToBsky}>
                  <View
                    style={[
                      a.flex_row,
                      a.align_center,
                      a.justify_between,
                      a.w_full,
                    ]}>
                    <Toggle.LabelText style={[a.flex_1]}>
                      <Trans>Cross-post to Bluesky</Trans>
                    </Toggle.LabelText>
                    <Toggle.Platform />
                  </View>
                </Toggle.Item>
              ) : null}

              <View style={[a.gap_xs]}>
                <Text style={[a.text_xs, a.font_bold, t.atoms.text_contrast_medium]}>
                  {l`Format (${formatDisplayName(effectiveFormat)})`}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={[a.flex_row, a.gap_xs]}>
                  {FORMAT_CHOICES.map(choice => {
                    const active = formatOverride === choice
                    const label =
                      choice === 'auto' ? l`Auto` : formatDisplayName(choice)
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
                            ? {backgroundColor: t.palette.primary_500}
                            : t.atoms.bg_contrast_50,
                          sharp,
                        ]}>
                        <Text
                          style={[
                            a.text_xs,
                            a.font_semi_bold,
                            active
                              ? {color: primaryFg}
                              : t.atoms.text_contrast_high,
                          ]}>
                          {label}
                        </Text>
                      </Pressable>
                    )
                  })}
                </ScrollView>
              </View>

              {!editRkey && hasDraftContent ? (
                <View style={[a.flex_row, a.justify_end]}>
                  <Button
                    label={l`Discard draft`}
                    size="tiny"
                    color="secondary"
                    onPress={handleDiscardDraft}>
                    <ButtonText>
                      <Trans>Discard draft</Trans>
                    </ButtonText>
                  </Button>
                </View>
              ) : null}
            </View>
          ) : null}

          {conversionPreview.issues.length > 0 ? (
            <Admonition type="warning">
              {l`${conversionPreview.issues.length} note(s) for ${formatDisplayName(effectiveFormat)}: ${conversionPreview.issues[0].message}`}
            </Admonition>
          ) : null}

          {mode === 'write' ? (
            <View style={[a.gap_sm]}>
              <TextField.Root>
                <TextField.Input
                  label={l`Article title`}
                  placeholder={l`Title`}
                  value={title}
                  onChangeText={setTitle}
                  style={{fontSize: 22, fontWeight: '700'}}
                />
              </TextField.Root>

              <TextField.Root>
                <TextField.Input
                  label={l`Subtitle or summary`}
                  placeholder={l`Subtitle (optional)`}
                  value={description}
                  onChangeText={setDescription}
                  style={{fontSize: 15}}
                />
              </TextField.Root>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[a.flex_row, a.gap_xs]}>
                <Button
                  label={l`Heading`}
                  size="tiny"
                  color="secondary"
                  onPress={() => applyLinePrefix('## ', 'Heading')}>
                  <ButtonText>H2</ButtonText>
                </Button>
                <Button
                  label={l`Bold`}
                  size="tiny"
                  color="secondary"
                  onPress={() => applyWrap('**', '**', 'bold text')}>
                  <ButtonText>B</ButtonText>
                </Button>
                <Button
                  label={l`Italic`}
                  size="tiny"
                  color="secondary"
                  onPress={() => applyWrap('*', '*', 'italic text')}>
                  <ButtonText>I</ButtonText>
                </Button>
                <Button
                  label={l`Quote`}
                  size="tiny"
                  color="secondary"
                  onPress={() => applyLinePrefix('> ', 'quote')}>
                  <ButtonText>Quote</ButtonText>
                </Button>
                <Button
                  label={l`List`}
                  size="tiny"
                  color="secondary"
                  onPress={() => applyLinePrefix('- ', 'item')}>
                  <ButtonText>List</ButtonText>
                </Button>
                <Button
                  label={l`Code`}
                  size="tiny"
                  color="secondary"
                  onPress={applyCodeFormat}>
                  <ButtonText>Code</ButtonText>
                </Button>
                <Button
                  label={l`Link`}
                  size="tiny"
                  color="secondary"
                  onPress={applyLinkFormat}>
                  <ButtonText>Link</ButtonText>
                </Button>
                <Button
                  label={l`Insert image`}
                  size="tiny"
                  color="secondary"
                  disabled={uploadingInlineImage}
                  onPress={() => void handleInsertInlineImage()}>
                  <ButtonIcon icon={ImageIcon} />
                  <ButtonText>
                    {uploadingInlineImage ? l`Uploading…` : l`Image`}
                  </ButtonText>
                </Button>
              </ScrollView>

              <TextField.Root>
                <TextField.Input
                  inputRef={bodyInputRef}
                  label={l`Article body in Markdown`}
                  placeholder={l`Start writing in Markdown…`}
                  value={bodyMarkdown}
                  onChangeText={setBodyMarkdown}
                  onSelectionChange={e => setSelection(e.nativeEvent.selection)}
                  multiline
                  textAlignVertical="top"
                  style={[{minHeight: 300, fontSize: 16, lineHeight: 24}]}
                />
              </TextField.Root>
            </View>
          ) : (
            <View
              style={[
                a.p_lg,
                a.rounded_md,
                a.border,
                t.atoms.border_contrast_low,
                t.atoms.bg,
                a.gap_md,
                {minHeight: 240},
                sharp,
              ]}>
              {title.trim() || description.trim() || coverName || parsedTags.length > 0 ? (
                <View style={[a.gap_xs, a.pb_sm, a.border_b, t.atoms.border_contrast_low]}>
                  {coverName ? (
                    <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
                      {l`Cover: ${coverName}`}
                    </Text>
                  ) : null}
                  {title.trim() ? (
                    <Text style={[a.text_2xl, a.font_bold, a.leading_tight]}>
                      {title.trim()}
                    </Text>
                  ) : null}
                  {description.trim() ? (
                    <Text style={[a.text_md, a.leading_normal, t.atoms.text_contrast_medium]}>
                      {description.trim()}
                    </Text>
                  ) : null}
                  {parsedTags.length > 0 ? (
                    <View style={[a.flex_row, a.flex_wrap, a.gap_xs, a.pt_2xs]}>
                      {parsedTags.map(tag => (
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
              ) : null}
              {previewBlocks.length > 0 ? (
                <ArticleBlockRenderer blocks={previewBlocks} />
              ) : (
                <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                  <Trans>Nothing to preview yet.</Trans>
                </Text>
              )}
            </View>
          )}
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
