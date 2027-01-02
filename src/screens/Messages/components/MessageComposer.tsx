import {useEffect, useEffectEvent, useRef, useState} from 'react'
import {Pressable, TextInput, View} from 'react-native'
import {
  useKeyboardHandler,
  useReanimatedKeyboardAnimation,
} from 'react-native-keyboard-controller'
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
} from 'react-native-reanimated'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {scheduleOnRN} from 'react-native-worklets'
import {LinearGradient} from 'expo-linear-gradient'
import {type $Typed} from '@atproto/lex'
import {ScrollEdgeEffect} from '@bsky.app/expo-scroll-edge-effect'
import {RichText} from '@bsky/sdk/richtext'
import {Trans, useLingui} from '@lingui/react/macro'
import {type RouteProp, useNavigation, useRoute} from '@react-navigation/native'
import {countGraphemes} from 'unicode-segmenter/grapheme'

import {MAX_DM_GRAPHEME_LENGTH} from '#/lib/constants'
import {useHaptics} from '#/lib/haptics'
import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {
  type CommonNavigatorParams,
  type NavigationProp,
} from '#/lib/routes/types'
import {
  applyFacetSyntax,
  parseMarkdownLinks,
} from '#/lib/strings/rich-text-manip'
import {isBskyChatInviteUrl, isBskyPostUrl} from '#/lib/strings/url-helpers'
import {useEmail} from '#/state/email-verification'
import {
  useMessageDraft,
  useSaveMessageDraft,
} from '#/state/messages/message-drafts'
import {atoms as a, native, platform, tokens, useTheme, utils} from '#/alf'
import {Composer, useComposerInternalApiRef} from '#/components/Composer'
import * as Dialog from '#/components/Dialog'
import {useMessageReplies} from '#/components/dms/MessageReplies'
import * as EmojiPicker from '#/components/EmojiPicker'
import {EmojiArc_Stroke2_Corner0_Rounded as EmojiSmileIcon} from '#/components/icons/Emoji'
import {Gif_Stroke2_Corner0_Rounded as GifIcon} from '#/components/icons/Gif'
import {
  PaperPlane_Stroke2_Corner0_Rounded as SendIcon,
  PaperPlaneVertical_Filled_Stroke2_Corner1_Rounded as PaperPlaneIcon,
} from '#/components/icons/PaperPlane'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {IS_ANDROID, IS_IOS, IS_LIQUID_GLASS, IS_NATIVE, IS_WEB} from '#/env'
import {
  ChatComposerBox,
  ChatComposerIconButton,
} from '#/features/colibri/components/ChatComposerBox'
import {GifPickerDialog} from '#/features/gifPicker/GifPickerDialog'
import {accentForeground} from '#/features/themes/accentForeground'
import {type chat} from '#/lexicons'
import {getMessageComposerHorizontalPadding} from './messageComposerLayout'
import {type MessageEmbedState} from './MessageInputEmbed'

export function MessageComposer({
  textInputId,
  onSendMessage,
  messageEmbed,
  setEmbed,
  children,
  loading = false,
  colibri = false,
}: {
  textInputId?: string
  onSendMessage: (
    message: string,
    embed?: MessageEmbedState,
    replyTo?: $Typed<chat.bsky.convo.defs.MessageView>,
  ) => void
  messageEmbed: MessageEmbedState | undefined
  setEmbed: (embedUrl: string | undefined) => void
  children?: React.ReactNode
  loading?: boolean
  colibri?: boolean
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const haptics = useHaptics()
  const {needsEmailVerification} = useEmail()
  const editable = !needsEmailVerification && !loading
  const {getDraft, clearDraft} = useMessageDraft()
  const composerInternalApiRef = useComposerInternalApiRef()
  const {replyTo, clearReply} = useMessageReplies()
  const gifControl = Dialog.useDialogControl()
  const attachControl = Dialog.useDialogControl()
  const [attachUrl, setAttachUrl] = useState('')
  const [focused, setFocused] = useState(false)

  const [text, setText] = useState(getDraft)
  useSaveMessageDraft(text)

  const route =
    useRoute<RouteProp<CommonNavigatorParams, 'MessagesConversation'>>()
  const navigation =
    useNavigation<
      NavigationProp<CommonNavigatorParams, 'MessagesConversation'>
    >()
  const pendingText = route.params.text

  /*
   * Stages navigation-provided text (e.g. a shared URL) in the input once,
   * appended to any existing draft. The input is uncontrolled, so it's
   * replaced through the imperative API rather than by changing `text`.
   * Reads the latest draft through an effect event so typing doesn't re-run
   * the effect below.
   */
  const stagePendingText = useEffectEvent((pending: string) => {
    const composerApi = composerInternalApiRef.current
    if (!composerApi) return
    const nextText = text ? `${text}\n${pending}` : pending
    composerApi.clear()
    composerApi.insert(nextText)
    setText(nextText)
    navigation.setParams({text: undefined})
  })

  /*
   * Waits for `editable` so the text isn't consumed while the chat is still
   * loading or email verification blocks input.
   */
  useEffect(() => {
    if (pendingText && editable) {
      stagePendingText(pendingText)
    }
  }, [pendingText, editable])

  useEffect(() => {
    if (!replyTo) return
    composerInternalApiRef.current?.input?.focus()
  }, [replyTo, composerInternalApiRef])

  // On web, focus the input once the conversation is ready. The composer also
  // mounts during the loading state (when it isn't editable), so a mount-time
  // autoFocus would fire too early to land focus.
  useEffect(() => {
    if (IS_WEB && editable) {
      composerInternalApiRef.current?.input?.focus()
    }
  }, [editable, composerInternalApiRef])

  // Android interactive dismiss sometimes doesn't blur the input
  const blur = useNonReactiveCallback(() => {
    composerInternalApiRef.current?.input?.blur()
  })

  useKeyboardHandler({
    onEnd: evt => {
      'worklet'
      if (IS_ANDROID && evt.progress === 0) {
        scheduleOnRN(blur)
      }
    },
  })

  const submitDisabled =
    !editable || (!messageEmbed && text.trim().length === 0)

  /*
   * Guards against a second `onSubmit` firing (a fast double-tap, or a
   * native double-dispatch of onPress) before React has re-rendered with
   * the cleared input. `submitDisabled`/`text` are state, so they lag a
   * frame behind the synchronous `.clear()` call below - a ref is needed
   * to block re-entry within that window.
   */
  const isSubmittingRef = useRef(false)

  const onSubmit = (
    message: string,
    embed: MessageEmbedState | undefined,
    replyTo: chat.bsky.convo.defs.MessageView | null,
  ) => {
    if (!editable) return
    if (!embed && message.trim() === '') return
    if (isSubmittingRef.current) return
    const parsed = parseMarkdownLinks(message)
    const measured = new RichText({text: parsed.text})
    measured.facets = parsed.facets as unknown as typeof measured.facets
    const graphemeCount = countGraphemes(
      applyFacetSyntax(measured, {removeSyntax: true}).text,
    )
    if (graphemeCount > MAX_DM_GRAPHEME_LENGTH) {
      Toast.show(
        l`Message is too long (${graphemeCount}/${MAX_DM_GRAPHEME_LENGTH})`,
        {type: 'error'},
      )
      return
    }

    isSubmittingRef.current = true
    clearDraft()
    haptics.confirm()
    setEmbed(undefined)
    clearReply()
    composerInternalApiRef.current?.clear()

    if (IS_WEB) {
      composerInternalApiRef.current?.input?.focus()
    }

    // defer send by a frame so that the textinput resizes before we send the message
    requestAnimationFrame(() => {
      isSubmittingRef.current = false
      onSendMessage(
        message,
        embed,
        replyTo
          ? {
              ...replyTo,
              $type: 'chat.bsky.convo.defs#messageView',
            }
          : undefined,
      )
    })
  }

  const isFlushingAutocorrectSuggestion = useRef(false)
  const handleSubmit = () => {
    if (IS_IOS) {
      // HACKFIX: If there's a pending autocomplete suggestion, iOS will prioritize
      // accepting the suggestion over any imperative `.clear()` action on the textinput.
      // This means we'll send the message with the typo while the corrected text remains
      // in the composer's textinput.
      //
      // In MessageInput, the previous iteration, we simply sent it, and if another text change
      // event came in, we'd clear it again. However, it's nicer UX to actually accept the suggestion.
      //
      // Thus the solution:
      // 1. Set a ref indicating we're flushing the autocorrect suggestion
      // 2. Watch for incoming onChange events. If something comes in, it's almost certainly the corrected text,
      // so send that
      // 3. Meanwhile, race that against a simple timeout. If the timeout fires first, send the original text.
      //
      // Hopefully, it's delaying the send by no more than a couple frames -sfn
      isFlushingAutocorrectSuggestion.current = true
      setTimeout(() => {
        if (isFlushingAutocorrectSuggestion.current) {
          isFlushingAutocorrectSuggestion.current = false
          onSubmit(text, messageEmbed, replyTo)
        }
      }, 20)
    } else {
      onSubmit(text, messageEmbed, replyTo)
    }
  }

  const handleChange = (nextText: string) => {
    if (IS_IOS && isFlushingAutocorrectSuggestion.current) {
      isFlushingAutocorrectSuggestion.current = false
      onSubmit(nextText, messageEmbed, replyTo)
    } else {
      setText(nextText)
    }
  }

  return (
    <ComposerContainer colibri={colibri}>
      <View
        collapsable={false}
        ref={native(
          (node: React.ComponentRef<typeof View>) =>
            void composerInternalApiRef.current?.setAutocompleteAnchor(node),
        )}>
        <View style={[a.w_full, a.gap_xs]}>
          {children}
          <ChatComposerBox
            focused={focused}
            onSend={handleSubmit}
            sendLabel={l`Send message`}
            sendDisabled={submitDisabled}
            pending={loading}
            sendIcon={
              colibri ? (
                <SendIcon
                  width={17}
                  style={{
                    color: accentForeground(t, t.palette.primary_500),
                  }}
                />
              ) : (
                <PaperPlaneIcon
                  size="md"
                  fill={t.palette.white}
                  style={[a.relative, a.z_10]}
                />
              )
            }
            leading={
              <>
                <ChatComposerIconButton
                  label={l`Attach post or invite`}
                  onPress={() => attachControl.open()}>
                  <PlusIcon width={18} style={t.atoms.text_contrast_medium} />
                </ChatComposerIconButton>
                <ChatComposerIconButton
                  label={l`GIF`}
                  onPress={() => gifControl.open()}>
                  <GifIcon width={18} style={t.atoms.text_contrast_medium} />
                </ChatComposerIconButton>
                {IS_WEB && !loading ? (
                  <EmojiPicker.Root
                    onEmojiSelect={emoji =>
                      composerInternalApiRef.current?.insert(emoji.native)
                    }
                    nextFocusRef={() =>
                      composerInternalApiRef.current?.input?.element
                    }>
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
                          <EmojiSmileIcon
                            size="md"
                            style={
                              state.hovered ||
                              state.focused ||
                              state.pressed ||
                              control.isOpen
                                ? {color: t.palette.primary_500}
                                : t.atoms.text_contrast_high
                            }
                          />
                        </ChatComposerIconButton>
                      )}
                    </EmojiPicker.Trigger>
                    <EmojiPicker.Picker />
                  </EmojiPicker.Root>
                ) : null}
              </>
            }>
            <Composer
              enableMaskedLinks
              nativeID={textInputId}
              label={l`Message input field`}
              placeholder={
                loading
                  ? l({message: 'Loading chat…', context: 'placeholder'})
                  : l({message: 'Message', context: 'description'})
              }
              autocompletePlacement="top-start"
              internalApiRef={composerInternalApiRef}
              defaultValue={text}
              editable={editable}
              maxRows={12}
              outerStyle={[a.flex_1]}
              contentTextStyle={
                colibri ? [a.leading_snug] : [a.text_md, a.leading_snug]
              }
              contentPaddingStyle={
                colibri
                  ? {
                      paddingLeft: 12,
                      paddingTop: 12,
                      paddingBottom: 4,
                      paddingRight: 12,
                    }
                  : {
                      paddingLeft: 16,
                      paddingTop: 10,
                      paddingBottom: 8,
                      paddingRight: 16,
                    }
              }
              onChange={handleChange}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onFacetCommitted={facet => {
                if (
                  facet.type === 'url' &&
                  (isBskyPostUrl(facet.value) ||
                    isBskyChatInviteUrl(facet.value))
                ) {
                  setEmbed(facet.value)
                }
              }}
              onRequestSubmit={req => {
                if (req.platform === 'web' && req.shiftKey) return
                req.nativeEvent.preventDefault()
                handleSubmit()
              }}
            />
          </ChatComposerBox>
        </View>
      </View>
      <GifPickerDialog
        control={gifControl}
        onSelectGif={gif => onSubmit(gif.url, undefined, replyTo)}
      />
      <Dialog.Outer control={attachControl}>
        <Dialog.ScrollableInner label={l`Attach post or invite`}>
          <View style={[a.gap_md]}>
            <Text style={[a.text_lg, a.font_bold]}>
              <Trans>Attach post or invite</Trans>
            </Text>
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              <Trans>Paste a Bluesky post or chat invite link.</Trans>
            </Text>
            <TextInput
              accessibilityLabel={l`Link`}
              accessibilityHint=""
              value={attachUrl}
              onChangeText={setAttachUrl}
              placeholder={l`Bluesky post or chat invite link`}
              placeholderTextColor={t.atoms.text_contrast_medium.color}
              style={[
                a.p_sm,
                a.rounded_md,
                t.atoms.bg_contrast_25,
                t.atoms.text,
              ]}
            />
            <View style={[a.flex_row, a.justify_end, a.gap_sm]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setEmbed(attachUrl.trim() || undefined)
                  attachControl.close(() => setAttachUrl(''))
                }}
                style={[
                  a.px_md,
                  a.py_sm,
                  a.rounded_md,
                  {backgroundColor: t.palette.primary_500},
                ]}>
                <Text style={[a.font_semi_bold, {color: t.palette.white}]}>
                  <Trans>Attach</Trans>
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => attachControl.close(() => setAttachUrl(''))}
                style={[a.px_md, a.py_sm, a.rounded_md, t.atoms.bg_contrast_25]}>
                <Text>
                  <Trans>Cancel</Trans>
                </Text>
              </Pressable>
            </View>
          </View>
        </Dialog.ScrollableInner>
      </Dialog.Outer>
    </ComposerContainer>
  )
}

function ComposerContainer({
  children,
  colibri = false,
}: {
  children: React.ReactNode
  colibri?: boolean
}) {
  const {bottom: bottomInset} = useSafeAreaInsets()
  const {progress} = useReanimatedKeyboardAnimation()
  const t = useTheme()
  const horizontalPadding = getMessageComposerHorizontalPadding(bottomInset)

  const animatedContainerStyle = useAnimatedStyle(() => ({
    paddingHorizontal: interpolate(progress.get(), [0, 1], horizontalPadding, {
      extrapolateRight: Extrapolation.CLAMP,
      extrapolateLeft: Extrapolation.CLAMP,
    }),
  }))

  if (colibri) {
    return (
      <View
        style={[
          a.w_full,
          a.gap_sm,
          a.p_md,
          {borderTopWidth: 1, paddingBottom: tokens.space.md + bottomInset},
          t.atoms.border_contrast_low,
          t.atoms.bg,
        ]}>
        {children}
      </View>
    )
  }

  if (IS_LIQUID_GLASS) {
    return (
      <ScrollEdgeEffect edge="bottom" effect="soft">
        <Animated.View style={[a.w_full, animatedContainerStyle, a.pb_lg]}>
          {children}
        </Animated.View>
      </ScrollEdgeEffect>
    )
  } else {
    return (
      <>
        <LinearGradient
          style={platform({
            native: [a.pt_sm, a.px_lg, , a.pb_lg, a.w_full],
            web: [
              a.pt_xs,
              a.pl_lg,
              {paddingBottom: tokens.space.lg + bottomInset},
              // prevent overlap with the scrollbar, which looks ugly
              a.pr_sm, // sm + sm = lg
              {width: `calc(100% - ${tokens.space.sm}px)` as '100%'},
            ],
          })}
          key={t.name} // android does not update when you change the colors. sigh.
          start={[0.5, 0]}
          end={[0.5, 1]}
          colors={[
            utils.alpha(t.atoms.bg.backgroundColor, 0),
            utils.alpha(t.atoms.bg.backgroundColor, 0.8),
            t.atoms.bg.backgroundColor,
          ]}>
          {children}
        </LinearGradient>
        {/* covers the gap between the keyboard and the input during keyboard animation */}
        {IS_NATIVE && (
          <View
            style={[
              t.atoms.bg,
              a.absolute,
              a.left_0,
              a.right_0,
              {top: '100%', height: bottomInset + 1, marginTop: -1},
            ]}
          />
        )}
      </>
    )
  }
}
