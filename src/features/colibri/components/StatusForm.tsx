import {useState} from 'react'
import {View} from 'react-native'
import {Image} from 'expo-image'
import {type ProfileView} from '@colibri-social/sdk'
import {type EmojiView} from '@colibri-social/sdk/emoji'
import {Trans, useLingui} from '@lingui/react/macro'
import {useQuery, useQueryClient} from '@tanstack/react-query'

import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon} from '#/components/Button'
import * as EmojiPicker from '#/components/EmojiPicker'
import {DateTimeField, utils as dt} from '#/components/forms/DateTimeField'
import * as TextField from '#/components/forms/TextField'
import {EmojiSmile_Stroke2_Corner0_Rounded as EmojiIcon} from '#/components/icons/Emoji'
import {TimesLarge_Stroke2_Corner0_Rounded as ClearIcon} from '#/components/icons/Times'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {useColibriLiveStatus, useColibriRuntime} from '../runtime/provider'
import {colibriKeys} from '../state/keys'
import {useColibriEmojiLibraryQuery} from '../state/queries'
import {EmojiPickerPanel} from './EmojiPickerPanel'
import {HoverPressable} from './HoverPressable'
import {ChoiceRow, SaveButton, ToggleRow} from './SettingsKit'

/** The AppView rejects a longer status, counted in UTF-8 bytes. */
const MAX_STATUS_BYTES = 64

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

type Expiry = 'never' | 'hour' | 'today' | 'custom'

/**
 * Starts from the saved status and then keeps its own state, so a background
 * refresh of the profile can't wipe out what is being typed.
 */
export function StatusForm({profile}: {profile: ProfileView}) {
  const {t: l} = useLingui()
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  const status = profile.presence?.status
  const [text, setText] = useState(status?.text ?? '')
  const [emoji, setEmoji] = useState(status?.emoji ?? '')
  const [customEmoji, setCustomEmoji] = useState<string | undefined>(
    status?.customEmoji?.uri,
  )
  const [expiry, setExpiry] = useState<Expiry>(
    status?.expiresAt ? 'custom' : 'never',
  )
  const [customExpiry, setCustomExpiry] = useState(
    status?.expiresAt ? dt.toDateTimeLocal(new Date(status.expiresAt)) : '',
  )
  const [showWhileOffline, setShowWhileOffline] = useState(
    Boolean(status?.showWhileOffline),
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const expiresAt = () => {
    const date = new Date()
    if (expiry === 'hour') {
      date.setHours(date.getHours() + 1)
      return date
    }
    if (expiry === 'today') {
      date.setHours(23, 59, 59, 0)
      return date
    }
    return expiry === 'custom' ? dt.fromDateTimeLocal(customExpiry) : undefined
  }

  const save = async () => {
    if (!runtime || pending) return
    setError('')
    if (new TextEncoder().encode(text).length > MAX_STATUS_BYTES) {
      setError(l`That status is too long.`)
      return
    }
    const expires = expiresAt()
    if (expiry === 'custom' && !expires) {
      setError(l`Choose when your status should clear.`)
      return
    }
    setPending(true)
    try {
      await runtime.profile.setStatus({
        text,
        emoji,
        showWhileOffline,
        ...(customEmoji
          ? {customEmoji: {uri: customEmoji}}
          : {removeCustomEmoji: true}),
        ...(expires
          ? {expiresAt: expires.toISOString()}
          : {removeExpiresAt: true}),
      })
      await Promise.all([
        queryClient.invalidateQueries({queryKey: colibriKeys.viewer()}),
        queryClient.invalidateQueries({
          queryKey: colibriKeys.profile(runtime.did),
        }),
      ])
      Toast.show(l`Status updated`)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <PresencePicker profile={profile} onError={setError} />
      {error ? <Admonition type="error">{error}</Admonition> : null}
      <View>
        <TextField.LabelText>
          <Trans>Status message</Trans>
        </TextField.LabelText>
        <StatusInput
          text={text}
          onChangeText={setText}
          emoji={emoji}
          customEmoji={customEmoji}
          onChangeEmoji={(unicode, custom) => {
            setEmoji(unicode)
            setCustomEmoji(custom)
          }}
        />
      </View>
      <ChoiceRow
        label={l`Clear status`}
        value={expiry}
        options={[
          {value: 'never', label: l`Never`},
          {value: 'hour', label: l`1 hour`},
          {value: 'today', label: l`Today`},
          {value: 'custom', label: l`Custom`},
        ]}
        onChange={setExpiry}
      />
      {expiry === 'custom' ? (
        <DateTimeField
          label={l`Clear status at`}
          value={customExpiry}
          onChangeDateTime={setCustomExpiry}
        />
      ) : null}
      <ToggleRow
        label={l`Show my status while I’m offline`}
        value={showWhileOffline}
        onValueChange={setShowWhileOffline}
      />
      <SaveButton
        label={l`Save status`}
        pending={pending}
        onPress={() => void save()}
      />
    </>
  )
}

/** The emoji a status can use, and the picture of the one it does use. */
export function useStatusEmoji(customEmoji: string | undefined) {
  const {runtime} = useColibriRuntime()
  const library = useColibriEmojiLibraryQuery()
  const emojis = [
    ...(library.data?.own.emojis ?? []),
    ...(library.data?.follows.flatMap(follow => follow.emojis) ?? []),
  ]
  const known = emojis.find(entry => entry.id === customEmoji)
  // A status can use an emoji that has since left the library.
  const fetched = useQuery({
    queryKey: ['colibriStatusEmoji', customEmoji],
    queryFn: async () => {
      if (!runtime || !customEmoji) return null
      const result = await runtime.client.emoji.get([customEmoji])
      return result.emojis[0] ?? null
    },
    enabled: !!runtime && !!customEmoji && !!library.data && !known,
  })
  return {emojis, image: (known ?? fetched.data)?.image}
}

/** What each presence is called and the color of its dot. */
export function usePresences() {
  const {t: l} = useLingui()
  const t = useTheme()
  return [
    {value: 'online', label: l`Online`, color: t.palette.positive_500},
    {value: 'away', label: l`Away`, color: t.palette.yellow},
    {value: 'dnd', label: l`Do not disturb`, color: t.palette.negative_500},
    {value: 'offline', label: l`Invisible`, color: t.palette.contrast_400},
  ]
}

/**
 * The account's own presence. The server says "offline" while the live
 * connection is still opening, which isn't the same as choosing Invisible.
 */
export function useOwnPresence(profile: ProfileView | undefined) {
  const live = useColibriLiveStatus()
  const presences = usePresences()
  const state = profile?.presence?.onlineState
  if (state === 'offline' && live !== 'open') return undefined
  return presences.find(presence => presence.value === state)
}

/** Applies as soon as an option is pressed. */
function PresencePicker({
  profile,
  onError,
}: {
  profile: ProfileView
  onError: (error: string) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  const presences = usePresences()
  const current = useOwnPresence(profile)

  const pick = async (onlineState: string) => {
    if (!runtime) return
    onError('')
    const key = colibriKeys.viewer()
    const previous = queryClient.getQueryData<ProfileView>(key)
    queryClient.setQueryData<ProfileView>(
      key,
      previous && {
        ...previous,
        presence: {activities: [], ...previous.presence, onlineState},
      },
    )
    try {
      await runtime.profile.setStatus({onlineState})
    } catch (err) {
      queryClient.setQueryData(key, previous)
      onError(messageOf(err))
    }
  }

  return (
    <View
      role="radiogroup"
      accessibilityLabel={l`Presence`}
      accessibilityHint=""
      style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
      {presences.map(option => {
        const active = option.value === current?.value
        return (
          <HoverPressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityHint=""
            aria-checked={active}
            onPress={() => void pick(option.value)}
            style={({hovered, pressed}) => [
              a.flex_row,
              a.align_center,
              a.gap_sm,
              a.px_md,
              a.py_sm,
              a.rounded_full,
              a.transition_color,
              {
                borderWidth: 1,
                borderColor: active
                  ? t.palette.primary_500
                  : t.atoms.border_contrast_low.borderColor,
              },
              active
                ? {backgroundColor: t.palette.primary_50}
                : (hovered || pressed) && t.atoms.bg_contrast_50,
            ]}>
            <PresenceDot color={option.color} />
            <Text style={[a.text_sm, active && a.font_semi_bold]}>
              {option.label}
            </Text>
          </HoverPressable>
        )
      })}
    </View>
  )
}

export function PresenceDot({color}: {color: string}) {
  return (
    <View
      style={[a.rounded_full, {width: 10, height: 10, backgroundColor: color}]}
    />
  )
}

/** The status text with its emoji, which is either Unicode or a record URI. */
function StatusInput({
  text,
  onChangeText,
  emoji,
  customEmoji,
  onChangeEmoji,
}: {
  text: string
  onChangeText: (text: string) => void
  emoji: string
  customEmoji: string | undefined
  onChangeEmoji: (emoji: string, customEmoji: string | undefined) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const [showPanel, setShowPanel] = useState(false)
  const {emojis, image} = useStatusEmoji(customEmoji)

  const face = image ? (
    <Image
      source={{uri: image}}
      style={{width: 24, height: 24}}
      contentFit="contain"
      accessibilityIgnoresInvertColors
    />
  ) : emoji ? (
    <Text style={[a.text_xl]}>{emoji}</Text>
  ) : (
    <EmojiIcon width={22} style={t.atoms.text_contrast_medium} />
  )
  const faceStyle = [
    a.align_center,
    a.justify_center,
    t.atoms.bg_contrast_50,
    {width: 46, height: 46, borderRadius: 10},
  ]
  const pickCustom = (picked: EmojiView) => onChangeEmoji('', picked.id)

  return (
    <View style={[a.gap_sm]}>
      <View style={[a.flex_row, a.align_center, a.gap_sm]}>
        {IS_WEB ? (
          <EmojiPicker.Root
            preloadOnMount={false}
            onEmojiSelect={picked => onChangeEmoji(picked.native, undefined)}>
            <EmojiPicker.Trigger label={l`Choose a status emoji`}>
              {({props}) => (
                <HoverPressable {...props} style={faceStyle}>
                  {face}
                </HoverPressable>
              )}
            </EmojiPicker.Trigger>
            <EmojiPicker.Picker
              keepOpenWhenShiftHeld={false}
              customTab={{
                label: l`Custom emoji`,
                renderPanel: close => (
                  <EmojiPickerPanel
                    showQuick={false}
                    customEmojis={emojis}
                    onSelectUnicode={picked => {
                      onChangeEmoji(picked, undefined)
                      close()
                    }}
                    onSelectCustom={picked => {
                      pickCustom(picked)
                      close()
                    }}
                  />
                ),
              }}
            />
          </EmojiPicker.Root>
        ) : (
          <HoverPressable
            accessibilityRole="button"
            accessibilityLabel={l`Choose a status emoji`}
            accessibilityHint=""
            onPress={() => setShowPanel(value => !value)}
            style={faceStyle}>
            {face}
          </HoverPressable>
        )}
        <View style={[a.flex_1]}>
          <TextField.Root>
            <TextField.Input
              label={l`Status message`}
              placeholder={l`What’s going on?`}
              value={text}
              onChangeText={onChangeText}
              maxLength={MAX_STATUS_BYTES}
            />
          </TextField.Root>
        </View>
        {text || emoji || customEmoji ? (
          <Button
            label={l`Clear status message`}
            size="small"
            color="secondary"
            shape="round"
            onPress={() => {
              onChangeText('')
              onChangeEmoji('', undefined)
            }}>
            <ButtonIcon icon={ClearIcon} />
          </Button>
        ) : null}
      </View>
      {showPanel ? (
        <EmojiPickerPanel
          customEmojis={emojis}
          onSelectUnicode={picked => {
            onChangeEmoji(picked, undefined)
            setShowPanel(false)
          }}
          onSelectCustom={picked => {
            pickCustom(picked)
            setShowPanel(false)
          }}
        />
      ) : null}
    </View>
  )
}
