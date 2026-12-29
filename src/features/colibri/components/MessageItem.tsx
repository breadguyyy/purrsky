import {useEffect, useRef, useState} from 'react'
import {Linking, TextInput, View} from 'react-native'
import {useAudioPlayer, useAudioPlayerStatus} from 'expo-audio'
import * as Clipboard from 'expo-clipboard'
import {Image} from 'expo-image'
import {useVideoPlayer, VideoView} from 'expo-video'
import {nextTid} from '@colibri-social/lib'
import {
  type AttachmentView,
  type LinkEmbed,
  type MessageView,
  parseInvite,
  type ReactionEmojiRef,
} from '@colibri-social/sdk'
import {type EmojiView} from '@colibri-social/sdk/emoji'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useTheme} from '#/alf'
import {Button} from '#/components/Button'
import * as EmojiPicker from '#/components/EmojiPicker'
import {ArrowShareRight_Stroke2_Corner2_Rounded as ForwardIcon} from '#/components/icons/ArrowShareRight'
import {ChainLink_Stroke2_Corner0_Rounded as LinkIcon} from '#/components/icons/ChainLink'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {Clipboard_Stroke2_Corner2_Rounded as CopyIcon} from '#/components/icons/Clipboard'
import {Threads as ThreadIcon} from '#/components/icons/community/Threads'
import {DotGrid3x1_Stroke2_Corner0_Rounded as EllipsisIcon} from '#/components/icons/DotGrid'
import {EditBig_Stroke2_Corner0_Rounded as EditIcon} from '#/components/icons/EditBig'
import {EmojiArc_Stroke2_Corner0_Rounded as EmojiIcon} from '#/components/icons/Emoji'
import {Eye_Stroke2_Corner0_Rounded as EyeIcon} from '#/components/icons/Eye'
import {EyeSlash_Stroke2_Corner0_Rounded as EyeSlashIcon} from '#/components/icons/EyeSlash'
import {Reply_Stroke2_Corner0_Rounded as ReplyIcon} from '#/components/icons/Reply'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import * as InlineMenu from '#/components/InlineMenu'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {DecoratedName} from '#/features/avatarDecorations'
import {RichTextView} from '../richtext/RichText'
import {useColibriRuntime} from '../runtime/provider'
import {type ColibriChannelFeed} from '../state/channelFeed'
import {asColibriSpaceRef} from '../state/ids'
import {
  useColibriEmojiCatalogQuery,
  useColibriEmojiLibraryQuery,
} from '../state/queries'
import {type ColibriSpaceLayout} from '../state/queries'
import {confirmColibri} from './confirm'
import {EmojiPickerPanel} from './EmojiPickerPanel'
import {HoverPressable as Pressable} from './HoverPressable'
import {type ProfileAnchor,profileAnchorFromEvent} from './profileAnchor'
import {
  type ReactionAnchor,
  ReactionPickerPopover,
} from './ReactionPickerPopover'

const BLUEMOJI_ITEM_URI = /^at:\/\/did:[^/]+\/blue\.moji\.collection\.item\//
const SHORTCODE = /^:[^:\s]+:$/

/**
 * Colibri only accepts lowercase emoji names while Discord keeps the case, so
 * the same emoji is `HibikiThumbsUp` there and `hibikithumbsup` here.
 */
function emojiNameKey(name: string) {
  return name.replace(/^:+|:+$/g, '').toLowerCase()
}

/**
 * Custom emoji named by message text facets that are not Bluemoji records.
 * Bluemoji resolve directly from the owning PDS so animated renditions work.
 */
function inlineCustomEmojiUris(message: MessageView) {
  const uris = new Set<string>()
  for (const facet of [
    ...(message.facets ?? []),
    ...(message.forward?.facets ?? []),
  ]) {
    for (const feature of facet.features) {
      if (
        feature.$type === 'social.colibri.beta.richtext.facet#customEmoji' &&
        'uri' in feature &&
        typeof feature.uri === 'string' &&
        !BLUEMOJI_ITEM_URI.test(feature.uri)
      ) {
        uris.add(feature.uri)
      }
    }
  }
  return [...uris]
}

export type MessageItemProps = {
  message: MessageView
  feed: ColibriChannelFeed
  community: string
  channel: string
  layout: ColibriSpaceLayout | undefined
  blocked?: boolean
  selected?: boolean
  selectionMode?: boolean
  canSelect?: boolean
  onStartSelection?: () => void
  onToggleSelect?: () => void
  onReply: (message: MessageView) => void
  onEdit: (message: MessageView) => void
  onJump: (rkey: string) => void
  onCreateThread?: (message: MessageView) => void
  onOpenProfile: (did: string, anchor?: ProfileAnchor) => void
  onOpenChannel: (channel: string) => void
  highlight?: boolean
  /** Not on the server yet, so there is nothing to act on. */
  pending?: boolean
}

export function MessageItem({
  message,
  feed,
  community,
  channel,
  layout,
  blocked = false,
  selected = false,
  selectionMode = false,
  canSelect = false,
  onStartSelection,
  onToggleSelect,
  onReply,
  onEdit,
  onJump,
  onCreateThread,
  onOpenProfile,
  onOpenChannel,
  highlight = false,
  pending = false,
}: MessageItemProps) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const [revealedBlock, setRevealedBlock] = useState(false)
  const [reactionAnchor, setReactionAnchor] = useState<
    ReactionAnchor | undefined
  >()
  const reactionButtonRef = useRef<React.ComponentRef<typeof Pressable>>(null)
  const [resolvedEmojis, setResolvedEmojis] = useState(
    () => new Map<string, EmojiView>(),
  )
  const [showForward, setShowForward] = useState(false)
  const [forwardTarget, setForwardTarget] = useState('')
  const [forwardText, setForwardText] = useState('')
  const [busy, setBusy] = useState(false)
  const emojiLibrary = useColibriEmojiLibraryQuery()
  const spaceEmoji = useColibriEmojiCatalogQuery(community)
  const libraryEmojis = [
    ...(emojiLibrary.data?.own.emojis ?? []),
    ...(emojiLibrary.data?.follows.flatMap(follow => follow.emojis) ?? []),
    ...(spaceEmoji.data?.emojis ?? []),
  ]
  const customEmojis = Array.from(
    new Map(
      [...libraryEmojis, ...resolvedEmojis.values()].map(emoji => [
        emoji.id,
        emoji,
      ]),
    ).values(),
  )
  const emojiByUri = new Map<string, EmojiView>()
  for (const emoji of customEmojis) {
    emojiByUri.set(emoji.id, emoji)
    if (emoji.ref?.uri) emojiByUri.set(emoji.ref.uri, emoji)
  }
  const emojiByName = new Map(
    customEmojis.map(emoji => [emojiNameKey(emoji.name), emoji]),
  )
  const missingEmojiUris = Array.from(
    new Set([
      ...message.reactions.flatMap(reaction =>
        reaction.customEmoji?.uri && !emojiByUri.has(reaction.customEmoji.uri)
          ? [reaction.customEmoji.uri]
          : [],
      ),
      ...inlineCustomEmojiUris(message).filter(uri => !emojiByUri.has(uri)),
    ]),
  )

  useEffect(() => {
    if (!runtime || !missingEmojiUris.length) return
    let active = true
    const chunks: string[][] = []
    for (let index = 0; index < missingEmojiUris.length; index += 50) {
      chunks.push(missingEmojiUris.slice(index, index + 50))
    }
    void (async () => {
      const settled = await Promise.allSettled(
        chunks.map(chunk => runtime.client.emoji.get(chunk)),
      )
      const emojis: EmojiView[] = []
      const failedUris: string[] = []
      for (let index = 0; index < chunks.length; index++) {
        const result = settled[index]
        if (result.status === 'fulfilled') {
          emojis.push(...result.value.emojis)
        } else {
          failedUris.push(...chunks[index])
        }
      }
      if (failedUris.length) {
        const retries = await Promise.allSettled(
          failedUris.map(uri => runtime.client.emoji.get([uri])),
        )
        for (const retry of retries) {
          if (retry.status === 'fulfilled') {
            emojis.push(...retry.value.emojis)
          }
        }
      }
      if (!active || !emojis.length) return
      setResolvedEmojis(current => {
        const next = new Map(current)
        for (const emoji of emojis) {
          next.set(emoji.id, emoji)
          if (emoji.ref?.uri) next.set(emoji.ref.uri, emoji)
        }
        return next
      })
    })()
    return () => {
      active = false
    }
  }, [runtime, missingEmojiUris.join('|')])

  const own = runtime?.did === message.author.did
  const member = layout?.members.find(
    entry => entry.actor.did === message.author.did,
  )
  const roleColor = member?.roles
    .map(role => layout?.roles.find(entry => entry.rkey === role)?.color)
    .find(Boolean)
  const canModerate =
    layout?.community.viewer.isOwner ||
    (layout?.community.viewer.permissions ?? []).includes('label.apply')
  const suppressed =
    message.labels.some(label => label.val === 'embeds-suppressed') ||
    (message.suppressedEmbeds?.length ?? 0) > 0

  if (blocked && !revealedBlock) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setRevealedBlock(true)}
        style={[a.px_md, a.py_xs, a.rounded_md, t.atoms.bg_contrast_25]}>
        <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
          <Trans>Message from a blocked account. Tap to show.</Trans>
        </Text>
      </Pressable>
    )
  }

  const handleLink = (uri: string) => {
    try {
      const url = new URL(uri)
      const host = url.hostname.replace(/^www\./, '')
      if (host === 'colibri.social' || url.protocol === 'colibri:') {
        try {
          const invite = parseInvite(uri)
          navigation.navigate('ColibriInvite', {
            ...(invite.community ? {did: invite.community} : {}),
            code: invite.code,
          })
          return
        } catch {
          // Not an invite link; check the other in-app Colibri routes.
        }
        const parts = url.pathname.split('/').filter(Boolean)
        if (
          (parts[0] === 'pack' || parts[0] === 'emoji-pack') &&
          parts[1] &&
          parts[2]
        ) {
          navigation.navigate('ColibriPack', {
            did: parts[1],
            rkey: parts[2],
          })
          return
        }
      }
    } catch {
      // Relative in-app invite links are handled below.
      if (uri.includes('/invite/')) {
        try {
          const invite = parseInvite(uri)
          navigation.navigate('ColibriInvite', {
            ...(invite.community ? {did: invite.community} : {}),
            code: invite.code,
          })
          return
        } catch {
          // Fall through to the browser.
        }
      }
    }
    void Linking.openURL(uri)
  }

  const react = (emoji: string, customEmoji?: ReactionEmojiRef) => {
    setReactionAnchor(undefined)
    feed.react(message, emoji, customEmoji)
  }

  const toggleReactionPicker = () => {
    if (reactionAnchor) {
      setReactionAnchor(undefined)
      return
    }
    const node = reactionButtonRef.current
    if (!node) return
    node.measureInWindow((x, y, width, height) => {
      setReactionAnchor({x, y, width, height})
    })
  }

  const copyLink = async () => {
    await Clipboard.setStringAsync(
      `https://colibri.social/chat/${community}/${channel}?message=${message.rkey}`,
    )
  }

  const remove = async () => {
    const confirmed = await confirmColibri(
      l`Delete message`,
      l`This message will be deleted for everyone.`,
      l`Delete`,
    )
    if (confirmed) feed.delete(message.rkey)
  }

  const toggleHidden = async () => {
    if (!runtime) return
    setBusy(true)
    try {
      const hidden = message.labels.some(label => label.val === 'hidden')
      await runtime.client.messages.setHidden({
        channel: asColibriSpaceRef(channel),
        rkey: message.rkey,
        hidden: !hidden,
      })
      await feed.reload()
      await queryClient.invalidateQueries({
        queryKey: ['colibriSpaceLayout', {space: community}],
      })
    } catch (error) {
      // Keep the message as-is; the next refresh shows the server state.
      console.warn(error)
    } finally {
      setBusy(false)
    }
  }

  const toggleEmbeds = async () => {
    if (!runtime) return
    setBusy(true)
    try {
      const uris = (message.embeds ?? []).map(embed => embed.uri)
      if (own) {
        await runtime.client.messages.setSuppressedEmbeds({
          channel: asColibriSpaceRef(channel),
          rkey: message.rkey,
          uris: suppressed ? [] : uris,
        })
      } else if (canModerate) {
        await runtime.client.messages.setModeratedEmbeds({
          channel: asColibriSpaceRef(channel),
          rkey: message.rkey,
          uris: suppressed ? [] : uris,
        })
      }
      await feed.reload()
    } catch (error) {
      console.warn(error)
    } finally {
      setBusy(false)
    }
  }

  const forward = () => {
    if (!runtime || !forwardTarget.trim()) return
    const target = asColibriSpaceRef(forwardTarget.trim())
    runtime.outbox.enqueue({
      t: 'forward',
      from: asColibriSpaceRef(channel),
      rkey: message.rkey,
      to: target,
      text: forwardText.trim() || undefined,
      forwardRkey: nextTid(),
      message,
    })
    setShowForward(false)
    setForwardTarget('')
    setForwardText('')
  }

  const parent = message.parent
  const parentText = parent && 'text' in parent ? parent.text : undefined

  return (
    <Pressable
      accessible={false}
      onPress={selectionMode ? onToggleSelect : undefined}
      style={({hovered}) => [
        a.px_md,
        a.py_sm,
        a.flex_row,
        a.gap_sm,
        a.transition_color,
        selected && t.atoms.bg_contrast_50,
        highlight && t.atoms.bg_contrast_50,
        !selected && !highlight && hovered && t.atoms.bg_contrast_25,
        selectionMode && {
          borderLeftWidth: 3,
          borderLeftColor: selected ? t.palette.primary_500 : 'transparent',
        },
      ]}>
      <Pressable
        onPress={event =>
          onOpenProfile(message.author.did, profileAnchorFromEvent(event))
        }
        accessibilityRole="button"
        accessibilityLabel={message.author.displayName || message.author.handle}
        accessibilityHint="">
        <View
          style={[
            a.rounded_full,
            a.align_center,
            a.justify_center,
            {width: 36, height: 36, overflow: 'hidden'},
            t.atoms.bg_contrast_25,
          ]}>
          {message.author.avatar ? (
            <Image
              source={{uri: message.author.avatar}}
              style={{width: 36, height: 36}}
              contentFit="cover"
            />
          ) : (
            <Text style={[a.font_bold]}>
              {(message.author.displayName || message.author.handle)
                .slice(0, 1)
                .toUpperCase()}
            </Text>
          )}
        </View>
      </Pressable>
      <View style={[a.flex_1, a.gap_xs]}>
        {parent ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => 'rkey' in parent && onJump(parent.rkey)}
            style={[
              a.pl_sm,
              {borderLeftWidth: 2, borderLeftColor: t.palette.primary_500},
            ]}>
            <View style={[a.flex_row, a.align_center, a.gap_xs]}>
              <Text
                numberOfLines={1}
                style={[a.text_xs, t.atoms.text_contrast_medium]}>
                <Trans>Replying to</Trans>
              </Text>
              {'author' in parent ? (
                <DecoratedName
                  did={parent.author.did}
                  numberOfLines={1}
                  title={
                    parent.author.displayName || parent.author.handle
                  }
                  style={[a.text_xs, t.atoms.text_contrast_medium, a.flex_1]}>
                  {parent.author.displayName || parent.author.handle}
                </DecoratedName>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              title={parentText ?? l`Deleted message`}
              style={[a.text_xs]}>
              {parentText ?? l`Deleted message`}
            </Text>
          </Pressable>
        ) : null}
        <View style={[a.flex_row, a.align_center, a.gap_xs, a.flex_wrap]}>
          <DecoratedName
            did={message.author.did}
            style={[a.font_semi_bold, roleColor ? {color: roleColor} : null]}
            onPress={event =>
              onOpenProfile(message.author.did, profileAnchorFromEvent(event))
            }>
            {message.author.displayName || message.author.handle}
          </DecoratedName>
          {message.author.isBot ? (
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              <Trans>BOT</Trans>
            </Text>
          ) : null}
          {message.author.bridge ? (
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              <Trans>BRIDGED</Trans>
            </Text>
          ) : null}
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            {new Date(message.createdAt).toLocaleString()}
          </Text>
          {message.updatedAt ? (
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              <Trans>edited</Trans>
            </Text>
          ) : null}
        </View>
        {message.forward ? (
          <View
            style={[a.p_sm, a.rounded_sm, t.atoms.bg_contrast_25, a.gap_xs]}>
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              <Trans>Forwarded from</Trans>{' '}
              {message.forward.sourceName || l`another channel`}
            </Text>
            <RichTextView
              text={message.forward.text}
              facets={message.forward.facets}
              customEmojis={emojiByUri}
              onMention={onOpenProfile}
              onChannel={onOpenChannel}
              onLink={handleLink}
            />
          </View>
        ) : null}
        {message.text ? (
          <RichTextView
            text={message.text}
            facets={message.facets}
            customEmojis={emojiByUri}
            onMention={onOpenProfile}
            onChannel={onOpenChannel}
            onLink={handleLink}
          />
        ) : null}
        {message.attachments?.length ? (
          <View style={[a.gap_sm, a.mt_xs]}>
            {message.attachments.map((attachment, index) => (
              <Attachment
                key={`${attachment.url}:${index}`}
                attachment={attachment}
                onRefresh={() => {
                  if (!pending) void feed.loadAround(message.rkey)
                }}
              />
            ))}
          </View>
        ) : null}
        {!suppressed && message.embeds?.length ? (
          <View style={[a.gap_sm, a.mt_xs]}>
            {message.embeds.map(embed => (
              <Embed key={embed.uri} embed={embed} onLink={handleLink} />
            ))}
          </View>
        ) : null}
        {suppressed && (own || canModerate) ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void toggleEmbeds()}
            style={[a.align_start]}>
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              <Trans>Link previews hidden · Restore</Trans>
            </Text>
          </Pressable>
        ) : null}
        {message.reactions.length ? (
          <View style={[a.flex_row, a.flex_wrap, a.gap_xs, a.mt_xs]}>
            {message.reactions.map(reaction => {
              /*
               * Bridges can only write a `:name:` shortcode with no emoji
               * record, so those reactions are matched by name alone.
               */
              const custom =
                (reaction.customEmoji
                  ? emojiByUri.get(reaction.customEmoji.uri)
                  : undefined) ??
                (reaction.customEmoji || SHORTCODE.test(reaction.emoji)
                  ? emojiByName.get(emojiNameKey(reaction.emoji))
                  : undefined)
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    custom?.alt || custom?.name || reaction.emoji
                  }
                  accessibilityHint=""
                  key={`${reaction.emoji}:${reaction.customEmoji?.uri ?? ''}`}
                  onPress={() =>
                    feed.react(message, reaction.emoji, reaction.customEmoji)
                  }
                  style={({hovered, pressed}) => [
                    a.flex_row,
                    a.align_center,
                    a.gap_xs,
                    a.px_sm,
                    a.py_xs,
                    a.rounded_full,
                    a.transition_all,
                    reaction.viewerReacted
                      ? {backgroundColor: t.palette.primary_500}
                      : hovered || pressed
                        ? t.atoms.bg_contrast_50
                        : t.atoms.bg_contrast_25,
                    {transform: [{scale: pressed ? 0.96 : hovered ? 1.04 : 1}]},
                  ]}>
                  {custom?.image ? (
                    <Image
                      source={{uri: custom.image}}
                      style={{width: 18, height: 18}}
                      contentFit="contain"
                      accessibilityIgnoresInvertColors
                    />
                  ) : (
                    <Text>
                      {custom?.fallback ||
                        (reaction.customEmoji
                          ? reaction.emoji.startsWith(':')
                            ? reaction.emoji
                            : `:${reaction.emoji}:`
                          : reaction.emoji)}
                    </Text>
                  )}
                  <Text style={[a.text_xs]}>{reaction.count}</Text>
                </Pressable>
              )
            })}
          </View>
        ) : null}
        {showForward ? (
          <View
            style={[a.gap_xs, a.p_sm, a.rounded_md, t.atoms.bg_contrast_25]}>
            <Text style={[a.text_sm, a.font_semi_bold]}>
              <Trans>Forward to a channel</Trans>
            </Text>
            <TextInput
              accessibilityLabel="Text input field"
              accessibilityHint=""
              value={forwardTarget}
              onChangeText={setForwardTarget}
              placeholder={l`Channel space reference`}
              placeholderTextColor={t.atoms.text_contrast_medium.color}
              style={[
                a.p_sm,
                a.rounded_sm,
                t.atoms.bg_contrast_50,
                t.atoms.text,
              ]}
            />
            <TextInput
              accessibilityLabel="Text input field"
              accessibilityHint=""
              value={forwardText}
              onChangeText={setForwardText}
              placeholder={l`Add a comment (optional)`}
              placeholderTextColor={t.atoms.text_contrast_medium.color}
              style={[
                a.p_sm,
                a.rounded_sm,
                t.atoms.bg_contrast_50,
                t.atoms.text,
              ]}
            />
            <View style={[a.flex_row, a.gap_sm]}>
              <Button
                label={l`Forward`}
                size="small"
                color="primary"
                onPress={forward}>
                <Text style={[a.font_semi_bold, {color: t.palette.white}]}>
                  <Trans>Forward</Trans>
                </Text>
              </Button>
              <Button
                label={l`Cancel`}
                size="small"
                color="secondary"
                onPress={() => setShowForward(false)}>
                <Text>
                  <Trans>Cancel</Trans>
                </Text>
              </Button>
            </View>
          </View>
        ) : null}
      </View>
      {selectionMode ? (
        <View style={[a.align_center, a.justify_center, {width: 28}]}>
          <View
            style={[
              a.align_center,
              a.justify_center,
              a.rounded_full,
              {
                width: 22,
                height: 22,
                borderWidth: 2,
                borderColor: selected
                  ? t.palette.primary_500
                  : t.atoms.border_contrast_low.borderColor,
                backgroundColor: selected
                  ? t.palette.primary_500
                  : 'transparent',
              },
            ]}>
            {selected ? (
              <CheckIcon width={14} style={{color: t.palette.white}} />
            ) : null}
          </View>
        </View>
      ) : pending ? (
        // As wide as the two buttons below, so sending doesn't rewrap text.
        <View style={{width: 56}} />
      ) : (
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          {IS_WEB ? (
            <EmojiPicker.Root
              preloadOnMount={false}
              onEmojiSelect={emoji => react(emoji.native)}>
              <EmojiPicker.Trigger label={l`Add reaction`}>
                {({props, state, control}) => (
                  <Pressable
                    {...props}
                    accessibilityRole="button"
                    accessibilityLabel={l`React`}
                    accessibilityHint=""
                    style={({hovered, pressed}) => [
                      a.p_xs,
                      a.rounded_full,
                      a.transition_all,
                      (hovered ||
                        pressed ||
                        state.hovered ||
                        state.focused ||
                        control.isOpen) &&
                        t.atoms.bg_contrast_25,
                      {
                        transform: [
                          {
                            scale: pressed
                              ? 0.9
                              : hovered || state.hovered
                                ? 1.08
                                : 1,
                          },
                        ],
                      },
                    ]}>
                    <EmojiIcon width={18} style={t.atoms.text_contrast_medium} />
                  </Pressable>
                )}
              </EmojiPicker.Trigger>
              <EmojiPicker.Picker
                keepOpenWhenShiftHeld={false}
                customTab={{
                  label: l`Custom emoji`,
                  renderPanel: close => (
                    <EmojiPickerPanel
                      showQuick={false}
                      customEmojis={customEmojis}
                      onSelectUnicode={emoji => {
                        react(emoji)
                        close()
                      }}
                      onSelectCustom={emoji => {
                        react(emoji.name, {
                          uri: emoji.id as ReactionEmojiRef['uri'],
                        })
                        close()
                      }}
                    />
                  ),
                }}
              />
            </EmojiPicker.Root>
          ) : (
            <Pressable
              ref={reactionButtonRef}
              accessibilityRole="button"
              accessibilityLabel={l`React`}
              accessibilityHint=""
              onPress={toggleReactionPicker}
              style={({hovered, pressed}) => [
                a.p_xs,
                a.rounded_full,
                a.transition_all,
                (hovered || pressed) && t.atoms.bg_contrast_25,
                {transform: [{scale: pressed ? 0.9 : hovered ? 1.08 : 1}]},
              ]}>
              <EmojiIcon width={18} style={t.atoms.text_contrast_medium} />
            </Pressable>
          )}
          <InlineMenu.Root>
            <InlineMenu.Trigger label={l`Message actions`}>
              {({props}) => (
                <Pressable
                  {...props}
                  accessibilityHint=""
                  style={({hovered, pressed}) => [
                    a.p_xs,
                    a.rounded_full,
                    a.transition_all,
                    (hovered || pressed) && t.atoms.bg_contrast_25,
                    {transform: [{scale: pressed ? 0.9 : hovered ? 1.08 : 1}]},
                  ]}>
                  <EllipsisIcon
                    width={18}
                    style={t.atoms.text_contrast_medium}
                  />
                </Pressable>
              )}
            </InlineMenu.Trigger>
            <InlineMenu.Outer>
              <InlineMenu.Item
                label={l`Reply`}
                onPress={() => onReply(message)}>
                <InlineMenu.ItemIcon icon={ReplyIcon} />
                <InlineMenu.ItemText>{l`Reply`}</InlineMenu.ItemText>
              </InlineMenu.Item>
              {own ? (
                <InlineMenu.Item
                  label={l`Edit`}
                  onPress={() => onEdit(message)}>
                  <InlineMenu.ItemIcon icon={EditIcon} />
                  <InlineMenu.ItemText>{l`Edit`}</InlineMenu.ItemText>
                </InlineMenu.Item>
              ) : null}
              <InlineMenu.Item
                label={l`Copy text`}
                onPress={() => void Clipboard.setStringAsync(message.text)}>
                <InlineMenu.ItemIcon icon={CopyIcon} />
                <InlineMenu.ItemText>{l`Copy text`}</InlineMenu.ItemText>
              </InlineMenu.Item>
              <InlineMenu.Item
                label={l`Copy link`}
                onPress={() => void copyLink()}>
                <InlineMenu.ItemIcon icon={LinkIcon} />
                <InlineMenu.ItemText>{l`Copy link`}</InlineMenu.ItemText>
              </InlineMenu.Item>
              <InlineMenu.Item
                label={l`Forward`}
                onPress={() => setShowForward(true)}>
                <InlineMenu.ItemIcon icon={ForwardIcon} />
                <InlineMenu.ItemText>{l`Forward`}</InlineMenu.ItemText>
              </InlineMenu.Item>
              {onCreateThread ? (
                <InlineMenu.Item
                  label={l`Open thread`}
                  onPress={() => onCreateThread(message)}>
                  <InlineMenu.ItemIcon icon={ThreadIcon} />
                  <InlineMenu.ItemText>{l`Open thread`}</InlineMenu.ItemText>
                </InlineMenu.Item>
              ) : null}
              {canModerate && !own ? (
                <InlineMenu.Item
                  label={
                    message.labels.some(label => label.val === 'hidden')
                      ? l`Unhide message`
                      : l`Hide message`
                  }
                  onPress={() => void toggleHidden()}>
                  <InlineMenu.ItemIcon
                    icon={
                      message.labels.some(label => label.val === 'hidden')
                        ? EyeIcon
                        : EyeSlashIcon
                    }
                  />
                  <InlineMenu.ItemText>
                    {message.labels.some(label => label.val === 'hidden')
                      ? l`Unhide message`
                      : l`Hide message`}
                  </InlineMenu.ItemText>
                </InlineMenu.Item>
              ) : null}
              {own && message.embeds?.length ? (
                <InlineMenu.Item
                  label={suppressed ? l`Restore previews` : l`Hide previews`}
                  onPress={() => void toggleEmbeds()}>
                  <InlineMenu.ItemIcon icon={LinkIcon} />
                  <InlineMenu.ItemText>
                    {suppressed ? l`Restore previews` : l`Hide previews`}
                  </InlineMenu.ItemText>
                </InlineMenu.Item>
              ) : null}
              {canSelect && onStartSelection ? (
                <InlineMenu.Item
                  label={l`Select messages`}
                  onPress={onStartSelection}>
                  <InlineMenu.ItemText>
                    {l`Select messages`}
                  </InlineMenu.ItemText>
                </InlineMenu.Item>
              ) : null}
              {own ? (
                <InlineMenu.Item
                  label={l`Delete`}
                  destructive
                  onPress={() => void remove()}>
                  <InlineMenu.ItemIcon icon={TrashIcon} />
                  <InlineMenu.ItemText>{l`Delete`}</InlineMenu.ItemText>
                </InlineMenu.Item>
              ) : null}
            </InlineMenu.Outer>
          </InlineMenu.Root>
        </View>
      )}
      {!IS_WEB && reactionAnchor ? (
        <ReactionPickerPopover
          anchor={reactionAnchor}
          onClose={() => setReactionAnchor(undefined)}>
          <EmojiPickerPanel
            customEmojis={customEmojis}
            onSelectUnicode={emoji => react(emoji)}
            onSelectCustom={emoji =>
              react(emoji.name, {
                uri: emoji.id as ReactionEmojiRef['uri'],
              })
            }
          />
        </ReactionPickerPopover>
      ) : null}
    </Pressable>
  )
}

function Attachment({
  attachment,
  onRefresh,
}: {
  attachment: AttachmentView
  onRefresh: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const [revealed, setRevealed] = useState(!attachment.spoiler)
  const [failed, setFailed] = useState(false)
  const uri = attachment.previewUrl || attachment.url
  const mime = attachment.mimeType

  if (!revealed) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setRevealed(true)}
        style={[a.p_md, a.rounded_md, t.atoms.bg_contrast_25]}>
        <Text style={[a.text_sm]}>
          <Trans>Spoiler attachment · Tap to reveal</Trans>
        </Text>
      </Pressable>
    )
  }

  if (mime.startsWith('image/')) {
    return (
      <View>
        <Image
          source={{uri}}
          style={[
            a.rounded_md,
            {
              width: '100%',
              maxWidth: 420,
              height:
                attachment.width && attachment.height
                  ? Math.min(420, (attachment.width / attachment.height) * 280)
                  : 200,
            },
          ]}
          contentFit="contain"
          accessibilityLabel={attachment.alt || attachment.name}
          accessibilityHint=""
          onError={() => {
            if (!failed) {
              setFailed(true)
              onRefresh()
            }
          }}
        />
        {failed ? (
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            <Trans>Image expired; refreshed from the server.</Trans>
          </Text>
        ) : null}
        {attachment.alt ? (
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            {attachment.alt}
          </Text>
        ) : null}
      </View>
    )
  }

  if (mime.startsWith('video/')) {
    return (
      <VideoAttachment
        uri={attachment.url}
        label={attachment.name || l`Video`}
      />
    )
  }

  if (mime.startsWith('audio/')) {
    return (
      <AudioAttachment
        uri={attachment.url}
        label={attachment.name || l`Audio`}
      />
    )
  }

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => void Linking.openURL(attachment.url)}
      style={[
        a.flex_row,
        a.align_center,
        a.gap_sm,
        a.p_md,
        a.rounded_md,
        t.atoms.bg_contrast_25,
      ]}>
      <Text
        style={[a.font_semi_bold]}
        numberOfLines={1}
        title={attachment.name || l`File`}>
        {attachment.name || l`File`}
      </Text>
      <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
        {attachment.size ? `${Math.round(attachment.size / 1024)} KB` : ''}
      </Text>
    </Pressable>
  )
}

function VideoAttachment({uri, label}: {uri: string; label: string}) {
  const player = useVideoPlayer(uri, p => {
    p.loop = true
    p.muted = true
  })
  // expo-video types VideoView's web player as the web implementation while
  // useVideoPlayer exposes the shared player type.
  const viewPlayer = player as never
  return (
    <VideoView
      player={viewPlayer}
      style={[a.rounded_md, {width: 420, maxWidth: '100%', height: 240}]}
      contentFit="contain"
      nativeControls
      accessibilityLabel={label}
      accessibilityHint=""
    />
  )
}

function AudioAttachment({uri, label}: {uri: string; label: string}) {
  const t = useTheme()
  const player = useAudioPlayer(uri)
  const status = useAudioPlayerStatus(player)
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        if (status.playing) player.pause()
        else player.play()
      }}
      style={[
        a.flex_row,
        a.align_center,
        a.gap_sm,
        a.p_md,
        a.rounded_md,
        t.atoms.bg_contrast_25,
      ]}>
      <Text style={[a.font_semi_bold]}>{status.playing ? '❚❚' : '▶'}</Text>
      <Text numberOfLines={1} title={label}>
        {label}
      </Text>
    </Pressable>
  )
}

function Embed({
  embed,
  onLink,
}: {
  embed: LinkEmbed
  onLink: (uri: string) => void
}) {
  const t = useTheme()
  const image =
    embed.image?.url || embed.media?.[0]?.previewUrl || embed.media?.[0]?.url
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onLink(embed.uri)}
      style={[
        a.rounded_md,
        a.p_md,
        a.gap_xs,
        {maxWidth: 420},
        t.atoms.bg_contrast_25,
        {borderLeftWidth: 3, borderLeftColor: t.palette.primary_500},
      ]}>
      {embed.provider?.name || embed.siteName ? (
        <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
          {embed.provider?.name || embed.siteName}
        </Text>
      ) : null}
      {embed.title ? (
        <Text style={[a.font_semi_bold]}>{embed.title}</Text>
      ) : null}
      {embed.description ? (
        <Text numberOfLines={3} style={[a.text_sm]}>
          {embed.description}
        </Text>
      ) : null}
      {image ? (
        <Image
          source={{uri: image}}
          style={[a.rounded_sm, {width: '100%', height: 160}]}
          contentFit="cover"
        />
      ) : null}
    </Pressable>
  )
}
