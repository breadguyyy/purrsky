import {memo, useState} from 'react'
import {
  Linking,
  type PointerEvent,
  Pressable as RNPressable,
  View,
} from 'react-native'
import {Image} from 'expo-image'
import {
  type MessageView,
  parseInvite,
  type ReactionEmojiRef,
  type ReactionView,
} from '@colibri-social/sdk'
import {type OutboxEntry} from '@colibri-social/sdk/outbox'
import {Trans, useLingui} from '@lingui/react/macro'
import {StackActions, useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {parseSearchLink} from '#/lib/routes/searchLink'
import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useTheme, web} from '#/alf'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {useRightClickMenu} from '#/components/Menu/useRightClickMenu'
import {Text} from '#/components/Typography'
import {IS_NATIVE, IS_WEB_TOUCH_DEVICE} from '#/env'
import {DecoratedName} from '#/features/avatarDecorations'
import {
  accentForeground,
  contrastForeground,
} from '#/features/themes/accentForeground'
import {RichTextView} from '../richtext/RichText'
import {useColibriRuntime} from '../runtime/provider'
import {emojiNameKey} from '../state/emojiLookup'
import {embedForGifLink} from '../state/gifFavorites'
import {asColibriSpaceRef} from '../state/ids'
import {confirmColibri} from './confirm'
import {ForwardForm} from './ForwardForm'
import {HoverPressable as Pressable} from './HoverPressable'
import {MessageActions} from './MessageActions'
import {isPictureEmbed, MessageAttachments, MessageEmbed} from './MessageMedia'
import {type MessageSurface} from './messageSurface'
import {profileAnchorFromEvent} from './profileAnchor'
import {ReactionButton} from './ReactionButton'

const SHORTCODE = /^:[^:\s]+:$/
const AVATAR_SIZE = 36
/** Touch screens can't hover, so there a tap brings up the buttons. */
const TAP_FOR_ACTIONS = IS_NATIVE || IS_WEB_TOUCH_DEVICE

export type MessageItemProps = {
  message: MessageView
  /** Shared by every message of a list, and only replaced when it changes. */
  surface: MessageSurface
  /** Carries on from the message above, so the author isn't repeated. */
  grouped?: boolean
  blocked?: boolean
  selected?: boolean
  selectionMode?: boolean
  highlight?: boolean
  /** Whether this is the message that was tapped, on touch screens. */
  tapped?: boolean
  onTap?: (rkey: string) => void
  /** Set while the message isn't on the server yet. */
  pending?: OutboxEntry
}

export const MessageItem = memo(function MessageItem(props: MessageItemProps) {
  const t = useTheme()
  const [revealed, setRevealed] = useState(false)
  if (!props.blocked || revealed) return <VisibleMessage {...props} />
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => setRevealed(true)}
      style={[a.px_md, a.py_xs]}>
      <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
        <Trans>Message from a blocked account. Tap to show.</Trans>
      </Text>
    </Pressable>
  )
})

function VisibleMessage({
  message,
  surface,
  grouped = false,
  selected = false,
  selectionMode = false,
  highlight = false,
  tapped = false,
  onTap,
  pending,
}: MessageItemProps) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const [hovered, setHovered] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [forwarding, setForwarding] = useState(false)
  const [busy, setBusy] = useState(false)
  const {feed, community, channel, emojis} = surface
  const {author, parent} = message
  const authorName = author.displayName || author.handle
  const own = surface.viewerDid === author.did
  const replyToViewer =
    parent && 'author' in parent && parent.author.did === surface.viewerDid
  const roleColor = surface.roleColors.get(author.did)
  const previewsHidden =
    message.labels.some(label => label.val === 'embeds-suppressed') ||
    (message.suppressedEmbeds?.length ?? 0) > 0
  const canAct = !pending && !selectionMode
  const rightClick = useRightClickMenu(canAct)
  const showActions =
    canAct && (hovered || menuOpen || tapped || !!rightClick.anchor)
  const replyBackground = replyToViewer
    ? selected || highlight
      ? t.palette.primary_200
      : showActions || hovered
        ? t.palette.primary_100
        : t.palette.primary_50
    : undefined
  const embeds = previewsHidden
    ? []
    : message.embeds?.length
      ? message.embeds
      : embedForGifLink(message.text)
  // The link to a picture says nothing that the picture below it doesn't.
  const onlyPicture =
    embeds.length === 1 &&
    isPictureEmbed(embeds[0]) &&
    message.text.trim() === embeds[0].uri

  const handleLink = (uri: string) => {
    const invite = colibriInviteOf(uri)
    if (invite) {
      navigation.navigate('ColibriInvite', invite)
      return
    }
    const link = parseSearchLink(uri)
    if (link) {
      navigation.dispatch(StackActions.push(link.screen, link.params))
      return
    }
    // Browsers can't open records this app has no screen for.
    void Linking.openURL(
      uri.startsWith('at://') ? `https://pds.ls/${uri}` : uri,
    )
  }

  const react = (emoji: string, customEmoji?: ReactionEmojiRef) => {
    feed.react(message, emoji, customEmoji)
  }

  const remove = async () => {
    const confirmed = await confirmColibri(
      l`Delete message`,
      l`This message will be deleted for everyone.`,
      l`Delete`,
    )
    if (confirmed) feed.delete(message.rkey)
  }

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await action()
      await feed.reload()
    } catch (error) {
      // Keep the message as-is; the next refresh shows the server state.
      console.warn(error)
    } finally {
      setBusy(false)
    }
  }

  const toggleHidden = () =>
    run(async () => {
      await runtime?.client.messages.setHidden({
        channel: asColibriSpaceRef(channel),
        rkey: message.rkey,
        hidden: !message.labels.some(label => label.val === 'hidden'),
      })
      await queryClient.invalidateQueries({
        queryKey: ['colibriSpaceLayout', {space: community}],
      })
    })

  const togglePreviews = () =>
    run(async () => {
      const input = {
        channel: asColibriSpaceRef(channel),
        rkey: message.rkey,
        uris: previewsHidden
          ? []
          : (message.embeds ?? []).map(embed => embed.uri),
      }
      if (own) await runtime?.client.messages.setSuppressedEmbeds(input)
      else await runtime?.client.messages.setModeratedEmbeds(input)
    })

  const onPointerOver = (event: PointerEvent) => {
    if (event.nativeEvent.pointerType !== 'mouse') return
    // Menus are drawn elsewhere on the page, but their events arrive here too.
    const row = event.currentTarget as unknown as Node
    if (row.contains(event.target as unknown as Node)) setHovered(true)
  }

  // A menu that closes under the pointer takes the "leave" event with it.
  const onMenuOpenChange = useNonReactiveCallback((open: boolean) => {
    setMenuOpen(open)
    if (!open) setHovered(false)
  })

  const onPress = selectionMode
    ? () => surface.onToggleSelect?.(message.rkey)
    : TAP_FOR_ACTIONS && onTap
      ? () => onTap(message.rkey)
      : undefined

  return (
    <RNPressable
      accessible={false}
      aria-busy={!!pending && !pending.failed}
      {...rightClick.props}
      onPress={onPress}
      onPointerEnter={onPointerOver}
      onPointerMove={onPointerOver}
      onPointerLeave={() => setHovered(false)}
      style={[
        a.relative,
        a.px_md,
        a.pb_2xs,
        grouped ? a.pt_2xs : a.pt_sm,
        a.flex_row,
        a.gap_md,
        web({cursor: selectionMode ? 'pointer' : 'auto'}),
        replyBackground
          ? {backgroundColor: replyBackground}
          : selected || highlight
            ? t.atoms.bg_contrast_50
            : showActions || hovered
              ? t.atoms.bg_contrast_25
              : null,
        // The buttons hang over the message above, which is drawn later.
        showActions && {zIndex: 1},
      ]}>
      <View style={[{width: AVATAR_SIZE}, pending && a.pointer_events_none]}>
        {grouped ? (
          hovered || tapped ? (
            <MessageTime createdAt={message.createdAt} short />
          ) : null
        ) : (
          <Pressable
            onPress={event =>
              surface.onOpenProfile(author.did, profileAnchorFromEvent(event))
            }
            accessibilityRole="button"
            accessibilityLabel={authorName}
            accessibilityHint=""
            style={[
              a.rounded_full,
              a.overflow_hidden,
              a.align_center,
              a.justify_center,
              {width: AVATAR_SIZE, height: AVATAR_SIZE},
              t.atoms.bg_contrast_25,
            ]}>
            {author.avatar ? (
              <Image
                source={{uri: author.avatar}}
                style={{width: AVATAR_SIZE, height: AVATAR_SIZE}}
                contentFit="cover"
                accessibilityIgnoresInvertColors
              />
            ) : (
              <Text style={[a.font_bold]}>
                {authorName.slice(0, 1).toUpperCase()}
              </Text>
            )}
          </Pressable>
        )}
      </View>
      <View style={[a.flex_1, a.gap_2xs]}>
        <View
          style={[
            a.gap_2xs,
            pending && [a.pointer_events_none, {opacity: 0.5}],
          ]}>
          {parent ? (
            <ParentPreview
              parent={parent}
              background={replyBackground}
              onJump={surface.onJump}
            />
          ) : null}
          {grouped ? null : (
            <View style={[a.flex_row, a.align_center, a.gap_xs, a.flex_wrap]}>
              <DecoratedName
                did={author.did}
                style={[
                  a.font_semi_bold,
                  roleColor ? {color: roleColor} : null,
                ]}
                onPress={event =>
                  surface.onOpenProfile(
                    author.did,
                    profileAnchorFromEvent(event),
                  )
                }>
                {authorName}
              </DecoratedName>
              {author.isBot ? <AuthorTag label={l`BOT`} /> : null}
              {author.bridge ? <AuthorTag label={l`BRIDGED`} /> : null}
              <MessageTime createdAt={message.createdAt} />
            </View>
          )}
          {message.forward ? (
            <View
              style={[
                a.pl_sm,
                a.gap_2xs,
                {borderLeftWidth: 2},
                t.atoms.border_contrast_medium,
              ]}>
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                {message.forward.sourceName ? (
                  <Trans>Forwarded from {message.forward.sourceName}</Trans>
                ) : (
                  <Trans>Forwarded from another channel</Trans>
                )}
              </Text>
              <RichTextView
                text={message.forward.text}
                facets={message.forward.facets}
                customEmojis={emojis.byUri}
                onMention={surface.onOpenProfile}
                onChannel={surface.onOpenChannel}
                onLink={handleLink}
              />
            </View>
          ) : null}
          {message.text && !onlyPicture ? (
            <RichTextView
              text={message.text}
              facets={message.facets}
              customEmojis={emojis.byUri}
              onMention={surface.onOpenProfile}
              onChannel={surface.onOpenChannel}
              onLink={handleLink}
            />
          ) : null}
          {message.updatedAt ? (
            <Text style={[a.text_2xs, t.atoms.text_contrast_low]}>
              <Trans comment="Marks a message that was changed after sending">
                (edited)
              </Trans>
            </Text>
          ) : null}
          {message.attachments?.length ? (
            <MessageAttachments
              attachments={message.attachments}
              onRefresh={() => {
                if (!pending) void feed.loadAround(message.rkey)
              }}
            />
          ) : null}
        </View>
        {embeds.length ? (
          <View style={[a.gap_sm, a.mt_xs]}>
            {embeds.map(embed => (
              <MessageEmbed key={embed.uri} embed={embed} onLink={handleLink} />
            ))}
          </View>
        ) : null}
        {previewsHidden && (own || surface.canModerate) ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void togglePreviews()}
            style={[a.self_start]}>
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              <Trans>Link previews hidden · Restore</Trans>
            </Text>
          </Pressable>
        ) : null}
        {message.reactions.length ? (
          <View
            style={[
              a.flex_row,
              a.flex_wrap,
              a.align_center,
              a.gap_xs,
              a.py_2xs,
            ]}>
            {message.reactions.map(reaction => (
              <ReactionPill
                key={`${reaction.emoji}:${reaction.customEmoji?.uri ?? ''}`}
                reaction={reaction}
                surface={surface}
                onPress={() => react(reaction.emoji, reaction.customEmoji)}
              />
            ))}
            <ReactionButton
              community={community}
              onReact={react}
              style={t.atoms.bg_contrast_25}
            />
          </View>
        ) : null}
        {forwarding ? (
          <ForwardForm
            message={message}
            surface={surface}
            onClose={() => setForwarding(false)}
          />
        ) : null}
        {pending?.failed ? (
          <SendFailure
            reason={pending.failure}
            onRetry={() => feed.retry(pending.seq)}
            onDiscard={() => feed.discard(pending.seq)}
          />
        ) : null}
      </View>
      {selectionMode ? <SelectionMark selected={selected} /> : null}
      {showActions ? (
        <MessageActions
          message={message}
          anchor={rightClick.anchor}
          surface={surface}
          own={own}
          previewsHidden={previewsHidden}
          onReact={react}
          onForward={() => setForwarding(true)}
          onToggleHidden={() => void toggleHidden()}
          onTogglePreviews={() => void togglePreviews()}
          onDelete={() => void remove()}
          onOpenChange={onMenuOpenChange}
        />
      ) : null}
    </RNPressable>
  )
}

/** The invite a link leads to, if it is one. */
function colibriInviteOf(uri: string) {
  try {
    const url = new URL(uri)
    const isColibri =
      url.hostname.replace(/^www\./, '') === 'colibri.social' ||
      url.protocol === 'colibri:'
    if (!isColibri) return undefined
  } catch {
    // Links inside the app have no host.
    if (!uri.includes('/invite/')) return undefined
  }
  try {
    const invite = parseInvite(uri)
    return {
      ...(invite.community ? {did: invite.community} : {}),
      code: invite.code,
    }
  } catch {
    return undefined
  }
}

/** The time alone for today, with the date for anything older. */
function MessageTime({
  createdAt,
  short = false,
}: {
  createdAt: string
  /** Fits the space where the avatar would be. */
  short?: boolean
}) {
  const {i18n} = useLingui()
  const t = useTheme()
  const date = new Date(createdAt)
  const today = date.toDateString() === new Date().toDateString()
  return (
    <Text
      numberOfLines={1}
      title={i18n.date(date, {dateStyle: 'full', timeStyle: 'short'})}
      style={[
        t.atoms.text_contrast_medium,
        short
          ? [
              a.text_center,
              a.absolute,
              /*
               * Wider than the avatar, for times like "12:45 PM", and out of
               * the layout, so that pointing at a message never resizes it.
               */
              {
                top: 0,
                left: -10,
                width: 56,
                maxWidth: 56,
                fontSize: 10,
                lineHeight: 18,
              },
            ]
          : a.text_xs,
      ]}>
      {i18n.date(
        date,
        short || today
          ? {timeStyle: 'short'}
          : {dateStyle: 'medium', timeStyle: 'short'},
      )}
    </Text>
  )
}

function AuthorTag({label}: {label: string}) {
  const t = useTheme()
  return (
    <View style={[a.px_xs, a.rounded_xs, t.atoms.bg_contrast_50]}>
      <Text
        style={[a.text_2xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
        {label}
      </Text>
    </View>
  )
}

function ParentPreview({
  parent,
  background,
  onJump,
}: {
  parent: NonNullable<MessageView['parent']>
  background?: string
  onJump: (rkey: string) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const text =
    'text' in parent ? parent.text || l`Attachment` : l`Deleted message`
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={l`Go to the message this replies to`}
      accessibilityHint=""
      onPress={() => 'rkey' in parent && onJump(parent.rkey)}
      style={[
        a.flex_row,
        a.align_center,
        a.gap_xs,
        a.pl_sm,
        {borderLeftWidth: 2},
        background
          ? {
              borderLeftColor: contrastForeground(
                background,
                t.palette.primary_800,
                3,
              ),
            }
          : t.atoms.border_contrast_medium,
      ]}>
      {'author' in parent ? (
        <DecoratedName
          did={parent.author.did}
          numberOfLines={1}
          title={parent.author.displayName || parent.author.handle}
          style={[
            a.text_xs,
            a.font_semi_bold,
            a.flex_shrink_0,
            {maxWidth: '40%'},
          ]}>
          {parent.author.displayName || parent.author.handle}
        </DecoratedName>
      ) : null}
      <Text
        numberOfLines={1}
        style={[a.flex_1, a.text_xs, t.atoms.text_contrast_medium]}>
        {text}
      </Text>
    </Pressable>
  )
}

function ReactionPill({
  reaction,
  surface,
  onPress,
}: {
  reaction: ReactionView
  surface: MessageSurface
  onPress: () => void
}) {
  const t = useTheme()
  const {emojis} = surface
  /*
   * Bridges can only write a `:name:` shortcode with no emoji record, so those
   * reactions are matched by name alone.
   */
  const custom =
    (reaction.customEmoji
      ? emojis.byUri.get(reaction.customEmoji.uri)
      : undefined) ??
    (reaction.customEmoji || SHORTCODE.test(reaction.emoji)
      ? emojis.byName.get(emojiNameKey(reaction.emoji))
      : undefined)
  const accent = t.palette.primary_500
  const color = reaction.viewerReacted
    ? accentForeground(t, accent)
    : t.atoms.text.color
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={custom?.alt || custom?.name || reaction.emoji}
      accessibilityHint=""
      accessibilityState={{selected: reaction.viewerReacted}}
      onPress={onPress}
      style={({hovered, pressed}) => [
        a.flex_row,
        a.align_center,
        a.gap_xs,
        a.px_sm,
        a.rounded_full,
        a.transition_all,
        {height: 28},
        reaction.viewerReacted
          ? {backgroundColor: accent}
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
        <Text style={{color}}>
          {custom?.fallback ||
            (reaction.customEmoji
              ? `:${emojiNameKey(reaction.emoji)}:`
              : reaction.emoji)}
        </Text>
      )}
      <Text style={[a.text_xs, a.font_semi_bold, {color}]}>
        {reaction.count}
      </Text>
    </Pressable>
  )
}

function SelectionMark({selected}: {selected: boolean}) {
  const t = useTheme()
  const accent = t.palette.primary_500
  return (
    <View style={[a.justify_center]}>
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
              ? accent
              : t.atoms.border_contrast_high.borderColor,
            backgroundColor: selected ? accent : 'transparent',
          },
        ]}>
        {selected ? (
          <CheckIcon width={14} style={{color: accentForeground(t, accent)}} />
        ) : null}
      </View>
    </View>
  )
}

function SendFailure({
  reason,
  onRetry,
  onDiscard,
}: {
  reason: string | undefined
  onRetry: () => void
  onDiscard: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  return (
    <View style={[a.flex_row, a.flex_wrap, a.align_center, a.gap_sm]}>
      <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
        {reason || l`Could not send`}
      </Text>
      <Pressable accessibilityRole="button" onPress={onRetry}>
        <Text
          style={[a.text_xs, a.font_semi_bold, {color: t.palette.primary_500}]}>
          <Trans>Retry</Trans>
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onDiscard}>
        <Text style={[a.text_xs, a.font_semi_bold]}>
          <Trans>Discard</Trans>
        </Text>
      </Pressable>
    </View>
  )
}
