import {useEffect, useRef, useState} from 'react'
import {ScrollView, TextInput, type TextInputProps, View} from 'react-native'
import {Image} from 'expo-image'
import {
  facetsToSource,
  parseMarkdown,
  type SourceFacet,
  spaceSkey,
  typingFrame,
} from '@colibri-social/lib'
import {
  type AttachmentView,
  type MessageView,
} from '@colibri-social/sdk'
import {type EmojiView} from '@colibri-social/sdk/emoji'
import {MAX_ATTACHMENTS} from '@colibri-social/sdk/uploads'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import * as EmojiPicker from '#/components/EmojiPicker'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {EmojiSmile_Stroke2_Corner0_Rounded as EmojiIcon} from '#/components/icons/Emoji'
import {Gif_Stroke2_Corner0_Rounded as GifIcon} from '#/components/icons/Gif'
import {PaperPlane_Stroke2_Corner0_Rounded as SendIcon} from '#/components/icons/PaperPlane'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {Text} from '#/components/Typography'
import {IS_WEB, IS_WEB_TOUCH_DEVICE} from '#/env'
import {DecoratedName} from '#/features/avatarDecorations'
import {useColibriRuntime} from '../runtime/provider'
import {uploadColibriAttachment} from '../runtime/uploads'
import {type ColibriChannelFeed} from '../state/channelFeed'
import {asColibriSpaceRef} from '../state/ids'
import {colibriLocalStore} from '../state/localStore'
import {
  type ColibriSpaceLayout,
  useColibriEmojiLibraryQuery,
  useColibriGifCategoriesQuery,
  useColibriGifSearchQuery,
  useColibriTrendingGifsQuery,
} from '../state/queries'
import {ChatComposerBox, ChatComposerIconButton} from './ChatComposerBox'
import {confirmColibri} from './confirm'
import {EmojiPickerPanel} from './EmojiPickerPanel'
import {pickColibriFile} from './filePicker'
import {HoverPressable as Pressable} from './HoverPressable'

type DraftAttachment = {
  id: string
  uri: string
  name: string
  mimeType: string
  size: number
  width?: number
  height?: number
  alt: string
  spoiler: boolean
  view?: AttachmentView
  status: 'pending' | 'uploading' | 'ready' | 'failed'
  error?: string
}

type Suggestion = {
  kind: '@' | '#' | ':'
  query: string
  start: number
  end: number
}

const MARKDOWN_FEATURES: Record<string, true> = {
  mention: true,
  bridgedMention: true,
  role: true,
  channel: true,
  customEmoji: true,
  time: true,
}

function featureKind(feature: { $type?: string }) {
  return feature.$type?.split('#')[1] ?? ''
}

function adjustExtras(
  extras: SourceFacet[],
  oldText: string,
  newText: string,
): SourceFacet[] {
  let prefix = 0
  while (
    prefix < oldText.length &&
    prefix < newText.length &&
    oldText[prefix] === newText[prefix]
  ) {
    prefix++
  }
  let suffix = 0
  while (
    suffix < oldText.length - prefix &&
    suffix < newText.length - prefix &&
    oldText[oldText.length - 1 - suffix] ===
      newText[newText.length - 1 - suffix]
  ) {
    suffix++
  }
  const delta = newText.length - oldText.length
  const result: SourceFacet[] = []
  for (const extra of extras) {
    if (extra.end <= prefix) {
      result.push(extra)
    } else if (extra.start >= oldText.length - suffix) {
      result.push({
        ...extra,
        start: extra.start + delta,
        end: extra.end + delta,
      })
    } else if (extra.start >= prefix && extra.end <= oldText.length - suffix) {
      // The replaced region invalidated this annotation.
    }
  }
  return result
}

function suggestionAt(text: string, caret: number): Suggestion | undefined {
  const before = text.slice(0, caret)
  const match = /(?:^|\s)([@#:])([^\s@#:]*)$/.exec(before)
  if (!match) return undefined
  return {
    kind: match[1] as Suggestion['kind'],
    query: match[2],
    start: caret - match[2].length - 1,
    end: caret,
  }
}

export function MessageComposer({
  feed,
  channel,
  community: _community,
  layout,
  replyTo,
  editing,
  onCancelReply,
  onCancelEdit,
  onSent,
}: {
  feed: ColibriChannelFeed
  channel: string
  community: string
  layout: ColibriSpaceLayout | undefined
  replyTo?: MessageView
  editing?: MessageView
  onCancelReply?: () => void
  onCancelEdit?: () => void
  onSent?: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)
  const [selection, setSelection] = useState({start: 0, end: 0})
  const [extraFacets, setExtraFacets] = useState<SourceFacet[]>([])
  const [attachments, setAttachments] = useState<DraftAttachment[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [showGifs, setShowGifs] = useState(false)
  const [showEmoji, setShowEmoji] = useState(false)
  const [gifQuery, setGifQuery] = useState('')
  const [suggestion, setSuggestion] = useState<Suggestion | undefined>()
  const lastTyping = useRef(0)
  const nextAttachmentId = useRef(0)

  const emojiLibrary = useColibriEmojiLibraryQuery()
  const gifCategories = useColibriGifCategoriesQuery()
  const trending = useColibriTrendingGifsQuery()
  const search = useColibriGifSearchQuery(gifQuery)

  useEffect(() => {
    if (editing) {
      const source = facetsToSource(
        editing.text,
        editing.facets ?? [],
        editing.suppressedEmbeds,
      )
      setText(source.source)
      setExtraFacets(
        source.atoms
          .filter(atom => MARKDOWN_FEATURES[featureKind(atom.feature)])
          .map(atom => ({
            start: atom.start,
            end: atom.end,
            features: [atom.feature],
          })),
      )
      setAttachments([])
      setError('')
    }
  }, [editing])

  useEffect(() => {
    if (editing || !runtime) return
    setText(colibriLocalStore.getDraft(runtime.did, channel))
    setExtraFacets([])
    setAttachments([])
    setError('')
  }, [channel, editing, runtime])

  const onChangeText = (value: string) => {
    const old = text
    setText(value)
    if (editing) {
      setExtraFacets(current => adjustExtras(current, old, value))
    } else if (runtime) {
      colibriLocalStore.setDraft(runtime.did, channel, value)
    }
    if (!editing && runtime && value.trim()) {
      const now = Date.now()
      if (now - lastTyping.current > 5_000) {
        lastTyping.current = now
        runtime.client.live.send(typingFrame(asColibriSpaceRef(channel)))
      }
    }
    setSuggestion(suggestionAt(value, selection.start))
  }

  const insertSuggestion = (
    kind: '@' | '#' | ':',
    label: string,
    feature: SourceFacet['features'][number],
  ) => {
    if (!suggestion) return
    const insert = `${kind}${label} `
    const next =
      text.slice(0, suggestion.start) +
      insert +
      text.slice(suggestion.end)
    const featureEnd = suggestion.start + insert.trimEnd().length
    setText(next)
    setExtraFacets(current => [
      ...current,
      {
        start: suggestion.start,
        end: featureEnd,
        features: [feature],
      },
    ])
    setSelection({
      start: suggestion.start + insert.length,
      end: suggestion.start + insert.length,
    })
    setSuggestion(undefined)
  }

  const addAttachment = async () => {
    if (!runtime || pending) return
    if (attachments.length >= MAX_ATTACHMENTS) {
      setError(l`You can attach at most ${MAX_ATTACHMENTS} files.`)
      return
    }
    const picked = await pickColibriFile()
    if (!picked) return
    if (picked.size > runtime.client.uploads.limit()) {
      setError(l`That file is larger than the upload limit.`)
      return
    }
    const id = String(++nextAttachmentId.current)
    const draft: DraftAttachment = {
      id,
      uri: picked.uri,
      name: picked.name,
      mimeType: picked.mimeType,
      size: picked.size,
      alt: '',
      spoiler: false,
      status: 'pending',
    }
    setAttachments(current => [...current, draft])
    setError('')
    if (!IS_WEB) {
      await uploadDraft(draft)
    }
  }

  const uploadDraft = async (
    draft: DraftAttachment,
  ): Promise<AttachmentView | undefined> => {
    if (!runtime) return undefined
    updateDraft(draft.id, {status: 'uploading', error: undefined})
    try {
      const view = await uploadColibriAttachment(
        runtime.client,
        {
          uri: draft.uri,
          name: draft.name,
          mimeType: draft.mimeType,
          size: draft.size,
          width: draft.width,
          height: draft.height,
          alt: draft.alt || undefined,
          spoiler: draft.spoiler,
        },
        {space: asColibriSpaceRef(channel)},
      )
      updateDraft(draft.id, {status: 'ready', view})
      return view
    } catch (uploadError) {
      const message =
        uploadError instanceof Error
          ? uploadError.message
          : String(uploadError)
      updateDraft(draft.id, {status: 'failed', error: message})
      return undefined
    }
  }

  const updateDraft = (id: string, patch: Partial<DraftAttachment>) => {
    setAttachments(current =>
      current.map(entry => (entry.id === id ? {...entry, ...patch} : entry)),
    )
  }

  const removeAttachment = (id: string) => {
    setAttachments(current => current.filter(entry => entry.id !== id))
  }

  const send = async () => {
    if (!runtime || pending) return
    setPending(true)
    setError('')
    try {
      const parsed = parseMarkdown(
        text,
        extraFacets.filter(extra =>
          extra.features.every(feature => MARKDOWN_FEATURES[featureKind(feature)]),
        ),
      )
      if (editing) {
        if (!parsed.text.trim()) {
          const confirmed = await confirmColibri(
            l`Delete message`,
            l`An empty edit deletes the message for everyone.`,
            l`Delete`,
          )
          if (!confirmed) return
          feed.delete(editing.rkey)
        } else {
          feed.edit(
            editing.rkey,
            parsed.text,
            parsed.facets,
            parsed.suppressedEmbeds,
          )
        }
        onCancelEdit?.()
        setText('')
        setExtraFacets([])
        return
      }

      const views: AttachmentView[] = []
      for (const draft of attachments) {
        let view = draft.view
        if (!view || draft.status !== 'ready') {
          view = await uploadDraft(draft)
        }
        if (!view) {
          setError(l`Some attachments could not be uploaded.`)
          return
        }
        views.push({
          ...view,
          alt: draft.alt || view.alt,
          spoiler: draft.spoiler || view.spoiler,
        })
      }
      if (!parsed.text.trim() && views.length === 0) return
      feed.send({
        text: parsed.text,
        facets: parsed.facets,
        parent: replyTo?.rkey,
        parentAuthor: replyTo?.author.did,
        attachments: views,
        suppressedEmbeds: parsed.suppressedEmbeds,
        files: [],
      })
      colibriLocalStore.setDraft(runtime.did, channel, '')
      setText('')
      setExtraFacets([])
      setAttachments([])
      setShowGifs(false)
      setShowEmoji(false)
      onSent?.()
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : String(sendError))
    } finally {
      setPending(false)
    }
  }

  const sendGif = (url: string) => {
    feed.send({text: url, files: []})
    setShowGifs(false)
  }

  const insertEmoji = (emoji: EmojiView) => {
    const start = selection.start
    const shortcode = `:${emoji.name}:`
    const next = text.slice(0, start) + shortcode + text.slice(selection.end)
    setText(next)
    setExtraFacets(current => [
      ...current,
      {
        start,
        end: start + shortcode.length,
        features: [
          {
            $type: 'social.colibri.beta.richtext.facet#customEmoji',
            uri: emoji.id,
          } as SourceFacet['features'][number],
        ],
      },
    ])
    setSelection({start: start + shortcode.length, end: start + shortcode.length})
  }

  const insertUnicode = (emoji: string) => {
    const start = selection.start
    const next = text.slice(0, start) + emoji + text.slice(selection.end)
    setText(next)
    setSelection({start: start + emoji.length, end: start + emoji.length})
  }

  const members = layout?.members ?? []
  const roles = layout?.roles ?? []
  const channels = layout?.channels ?? []
  const libraryEmojis = [
    ...(emojiLibrary.data?.own.emojis ?? []),
    ...(emojiLibrary.data?.follows.flatMap(follow => follow.emojis) ?? []),
  ]
  const suggestions =
    suggestion?.kind === '@'
      ? [
          ...members
            .filter(member => {
              const query = suggestion.query.toLowerCase()
              return (
                (member.actor.displayName ?? '').toLowerCase().includes(query) ||
                member.actor.handle.toLowerCase().includes(query)
              )
            })
            .slice(0, 8)
            .map(member => ({
              key: `m:${member.actor.did}`,
              label: member.actor.displayName || member.actor.handle,
              onPress: () =>
                insertSuggestion('@', member.actor.displayName || member.actor.handle, {
                  $type: 'social.colibri.beta.richtext.facet#mention',
                  did: member.actor.did,
                }),
            })),
          ...roles
            .filter(role => role.mentionable && role.name.toLowerCase().includes(suggestion.query.toLowerCase()))
            .slice(0, 5)
            .map(role => ({
              key: `r:${role.rkey}`,
              label: role.name,
              onPress: () =>
                insertSuggestion('@', role.name, {
                  $type: 'social.colibri.beta.richtext.facet#role',
                  role: role.rkey,
                }),
            })),
        ]
      : suggestion?.kind === '#'
        ? channels
            .filter(channelView =>
              channelView.name.toLowerCase().includes(suggestion.query.toLowerCase()),
            )
            .slice(0, 8)
            .flatMap(channelView => {
              const skey = spaceSkey(channelView.space)
              if (!skey) return []
              return [
                {
                  key: `c:${channelView.space}`,
                  label: channelView.name,
                  onPress: () =>
                    insertSuggestion('#', channelView.name, {
                      $type: 'social.colibri.beta.richtext.facet#channel',
                      channel: skey,
                    }),
                },
              ]
            })
        : suggestion?.kind === ':'
          ? libraryEmojis
              .filter(emoji =>
                emoji.name.toLowerCase().includes(suggestion.query.toLowerCase()),
              )
              .slice(0, 8)
              .map(emoji => ({
                key: `e:${emoji.id}`,
                label: `:${emoji.name}:`,
                onPress: () =>
                  insertSuggestion(':', emoji.name, {
                    $type: 'social.colibri.beta.richtext.facet#customEmoji',
                    uri: emoji.id,
                  } as SourceFacet['features'][number]),
              }))
          : []

  /**
   * Enter sends and Shift+Enter adds a line. Touch keyboards have no practical
   * Shift+Enter, so there Enter keeps adding lines.
   */
  const onKeyPressWeb = (event: React.KeyboardEvent) => {
    // keyCode 229 is Safari's Enter keydown that only dismisses an IME.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape' && suggestion) {
      setSuggestion(undefined)
      return
    }
    if (event.key !== 'Enter' || event.shiftKey) return
    event.preventDefault()
    // Two characters for emoji, so that sending ":D" doesn't pick one.
    const minQuery = suggestion?.kind === ':' ? 2 : 1
    if (suggestion && suggestions[0] && suggestion.query.length >= minQuery) {
      suggestions[0].onPress()
      return
    }
    void send()
  }

  return (
    <View
      style={[
        a.gap_sm,
        a.p_md,
        {borderTopWidth: 1},
        t.atoms.border_contrast_low,
        t.atoms.bg,
      ]}>
      {editing ? (
        <View style={[a.flex_row, a.align_center, a.justify_between]}>
          <Text style={[a.text_xs, a.font_semi_bold]}>
            <Trans>Editing message</Trans>
          </Text>
          <Pressable accessibilityRole="button" onPress={onCancelEdit}>
            <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
              <Trans>Cancel</Trans>
            </Text>
          </Pressable>
        </View>
      ) : replyTo ? (
        <View style={[a.flex_row, a.align_center, a.justify_between]}>
          <View style={[a.flex_row, a.align_center, a.gap_xs, a.flex_1]}>
            <Text
              numberOfLines={1}
              title={`Replying to ${replyTo.author.displayName || replyTo.author.handle}`}
              style={[a.text_xs]}>
              <Trans>Replying to</Trans>
            </Text>
            <DecoratedName
              did={replyTo.author.did}
              numberOfLines={1}
              title={replyTo.author.displayName || replyTo.author.handle}
              style={[a.text_xs, a.flex_1]}>
              {replyTo.author.displayName || replyTo.author.handle}
            </DecoratedName>
          </View>
          <Pressable accessibilityRole="button" onPress={onCancelReply}>
            <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
              <Trans>Cancel</Trans>
            </Text>
          </Pressable>
        </View>
      ) : null}

      {error ? <Admonition type="error">{error}</Admonition> : null}

      {suggestion && suggestions.length ? (
        <View style={[a.rounded_md, a.p_xs, t.atoms.bg_contrast_25]}>
          {suggestions.map(item => (
            <Pressable accessibilityRole="button"
              key={item.key}
              onPress={item.onPress}
              style={[a.p_sm, a.rounded_sm]}>
              <Text>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {attachments.length ? (
        <View style={[a.gap_xs]}>
          {attachments.map(draft => (
            <View
              key={draft.id}
              style={[a.p_sm, a.rounded_md, a.gap_xs, t.atoms.bg_contrast_25]}>
              <View style={[a.flex_row, a.align_center, a.gap_sm]}>
                {draft.mimeType.startsWith('image/') ? (
                  <Image
                    source={{uri: draft.uri}}
                    style={{width: 44, height: 44, borderRadius: 6}}
                    contentFit="cover"
                    accessibilityIgnoresInvertColors
                  />
                ) : null}
                <View style={[a.flex_1]}>
                  <Text
                    numberOfLines={1}
                    title={draft.name}
                    style={[a.text_sm, a.font_semi_bold]}>
                    {draft.name}
                  </Text>
                  <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                    {draft.status === 'uploading'
                      ? l`Uploading…`
                      : draft.status === 'failed'
                        ? draft.error || l`Upload failed`
                        : draft.status === 'ready'
                          ? l`Ready`
                          : l`Pending upload`}
                  </Text>
                </View>
                {draft.status === 'failed' ? (
                  <Pressable accessibilityRole="button" onPress={() => void uploadDraft(draft)}>
                    <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                      <Trans>Retry</Trans>
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable accessibilityRole="button" onPress={() => removeAttachment(draft.id)}>
                  <Text style={[a.text_xs]}>
                    <Trans>Remove</Trans>
                  </Text>
                </Pressable>
              </View>
              <View style={[a.flex_row, a.align_center, a.gap_sm]}>
                <TextInput accessibilityLabel="Text input field" accessibilityHint=""
                  value={draft.alt}
                  onChangeText={value => updateDraft(draft.id, {alt: value})}
                  placeholder={l`Alt text`}
                  placeholderTextColor={t.atoms.text_contrast_medium.color}
                  style={[a.flex_1, a.p_xs, a.rounded_sm, t.atoms.bg_contrast_50, t.atoms.text]}
                />
                <Pressable accessibilityRole="button"
                  onPress={() =>
                    updateDraft(draft.id, {spoiler: !draft.spoiler})
                  }
                  style={[a.px_sm, a.py_xs, a.rounded_sm, t.atoms.bg_contrast_50]}>
                  <Text style={[a.text_xs]}>
                    {draft.spoiler ? l`Spoiler on` : l`Spoiler off`}
                  </Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {showGifs ? (
        <View style={[a.gap_sm, a.p_sm, a.rounded_md, t.atoms.bg_contrast_25]}>
          <TextInput accessibilityLabel="Text input field" accessibilityHint=""
            value={gifQuery}
            onChangeText={setGifQuery}
            placeholder={l`Search GIFs`}
            placeholderTextColor={t.atoms.text_contrast_medium.color}
            style={[a.p_sm, a.rounded_sm, t.atoms.bg_contrast_50, t.atoms.text]}
          />
          <ScrollView horizontal contentContainerStyle={[a.gap_sm]}>
            {(gifQuery ? search.data?.gifs : trending.data?.gifs)?.map(gif => (
              <Pressable accessibilityRole="button" key={gif.url} onPress={() => sendGif(gif.url)}>
                <Image
                  source={{uri: gif.previewUrl || gif.url}}
                  style={{width: 120, height: 90, borderRadius: 6}}
                  contentFit="cover"
                  accessibilityIgnoresInvertColors
                />
              </Pressable>
            ))}
          </ScrollView>
          {gifCategories.data?.length ? (
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              {gifCategories.data.map(category => category.name).join(' · ')}
            </Text>
          ) : null}
        </View>
      ) : null}

      {!IS_WEB && showEmoji ? (
        <View style={[a.rounded_md, t.atoms.bg_contrast_25]}>
          <EmojiPickerPanel
            customEmojis={libraryEmojis}
            onSelectUnicode={insertUnicode}
            onSelectCustom={insertEmoji}
          />
        </View>
      ) : null}

      <ChatComposerBox
        focused={focused}
        onSend={() => void send()}
        sendLabel={editing ? l`Save` : l`Send`}
        sendDisabled={pending}
        pending={pending}
        sendIcon={
          editing ? (
            <CheckIcon width={17} style={{color: t.palette.white}} />
          ) : (
            <SendIcon width={17} style={{color: t.palette.white}} />
          )
        }
        leading={
          <>
            <ChatComposerIconButton
              label={l`Attach`}
              onPress={() => void addAttachment()}>
              <PlusIcon width={18} style={t.atoms.text_contrast_medium} />
            </ChatComposerIconButton>
            <ChatComposerIconButton
              label={l`GIF`}
              active={showGifs}
              onPress={() => {
                setShowGifs(value => !value)
                setShowEmoji(false)
              }}>
              <GifIcon width={18} style={t.atoms.text_contrast_medium} />
            </ChatComposerIconButton>
            {IS_WEB ? (
              <EmojiPicker.Root
                preloadOnMount={false}
                onEmojiSelect={emoji => insertUnicode(emoji.native)}>
                <EmojiPicker.Trigger label={l`Open emoji picker`}>
                  {({props, state, control}) => (
                    <ChatComposerIconButton
                      {...props}
                      label={l`Open emoji picker`}
                      active={
                        state.hovered ||
                        state.focused ||
                        state.pressed ||
                        control.isOpen
                      }
                      style={({hovered, pressed}) => ({
                        backgroundColor:
                          state.hovered ||
                          state.focused ||
                          state.pressed ||
                          control.isOpen ||
                          hovered ||
                          pressed
                            ? t.palette.primary_100
                            : t.palette.primary_25,
                      })}>
                      <EmojiIcon
                        width={19}
                        style={{
                          color:
                            state.hovered ||
                            state.focused ||
                            state.pressed ||
                            control.isOpen
                              ? t.palette.primary_500
                              : t.atoms.text.color,
                        }}
                      />
                    </ChatComposerIconButton>
                  )}
                </EmojiPicker.Trigger>
                <EmojiPicker.Picker
                  customTab={{
                    label: l`Custom emoji`,
                    renderPanel: close => (
                      <EmojiPickerPanel
                        showQuick={false}
                        customEmojis={libraryEmojis}
                        onSelectUnicode={emoji => {
                          insertUnicode(emoji)
                          close()
                        }}
                        onSelectCustom={emoji => {
                          insertEmoji(emoji)
                          close()
                        }}
                      />
                    ),
                  }}
                />
              </EmojiPicker.Root>
            ) : (
              <ChatComposerIconButton
                label={l`Emoji`}
                active={showEmoji}
                onPress={() => {
                  setShowEmoji(value => !value)
                  setShowGifs(false)
                }}
                style={({hovered, pressed}) => ({
                  backgroundColor:
                    showEmoji || hovered || pressed
                      ? t.palette.primary_100
                      : t.palette.primary_25,
                })}>
                <EmojiIcon
                  width={19}
                  style={{
                    color: showEmoji
                      ? t.palette.primary_500
                      : t.atoms.text.color,
                  }}
                />
              </ChatComposerIconButton>
            )}
          </>
        }>
        <TextInput accessibilityLabel="Text input field" accessibilityHint=""
          value={text}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyPress={
            IS_WEB && !IS_WEB_TOUCH_DEVICE
              ? (onKeyPressWeb as unknown as TextInputProps['onKeyPress'])
              : undefined
          }
          onSelectionChange={event => {
            const next = event.nativeEvent.selection
            setSelection(next)
            setSuggestion(suggestionAt(text, next.start))
          }}
          multiline
          placeholder={editing ? l`Edit message` : l`Message #channel`}
          placeholderTextColor={t.atoms.text_contrast_medium.color}
          style={[
            a.w_full,
            a.px_md,
            a.pt_md,
            a.pb_xs,
            t.atoms.text,
            {maxHeight: 160},
          ]}
        />
      </ChatComposerBox>
    </View>
  )
}
