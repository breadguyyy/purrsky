import {type ComponentType, useEffect, useState} from 'react'
import {
  Pressable as RNPressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import {Image} from 'expo-image'
import {spaceSkey} from '@colibri-social/lib'
import {type ProfileView} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useBreakpoints, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {
  Headphones_Stroke2_Corner2_Rounded as HeadphonesIcon,
  HeadphonesOff_Stroke2_Corner2_Rounded as HeadphonesOffIcon,
} from '#/components/icons/Headphones'
import {
  Microphone_Stroke2_Corner2_Rounded as MicrophoneIcon,
  MicrophoneOff_Stroke2_Corner2_Rounded as MicrophoneOffIcon,
} from '#/components/icons/Microphone'
import {HangUp_Stroke2_Corner2_Rounded as HangUpIcon} from '#/components/icons/PhoneOff'
import {SettingsGear2_Stroke2_Corner0_Rounded as SettingsIcon} from '#/components/icons/SettingsGear2'
import {Portal} from '#/components/Portal'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {DecoratedName} from '#/features/avatarDecorations'
import {
  deviceSettingsStore,
  useColibriDeviceSettings,
} from '../state/deviceSettings'
import {
  useColibriSpaceLayoutQuery,
  useColibriViewerQuery,
} from '../state/queries'
import {useColibriVoice} from '../state/voice'
import {useDeviceProblemText} from '../voice/deviceProblem'
import {HoverPressable} from './HoverPressable'
import {type ProfileAnchor, profileAnchorFromEvent} from './profileAnchor'
import {ProfileCard} from './ProfileCard'
import {RoundImage} from './SettingsKit'
import {StatusForm, useOwnPresence, useStatusEmoji} from './StatusForm'

const POPOVER_WIDTH = 360
const MARGIN = 8

/**
 * The signed-in account with its voice switches and settings. On desktop the
 * profile opens in a popover; elsewhere it opens the settings page.
 */
export function UserPanel() {
  const {t: l} = useLingui()
  const t = useTheme()
  const {gtMobile} = useBreakpoints()
  const navigation = useNavigation<NavigationProp>()
  const profile = useColibriViewerQuery().data
  const presence = useOwnPresence(profile)
  const status = profile?.presence?.status
  const statusImage = useStatusEmoji(status?.customEmoji?.uri).image
  const [anchor, setAnchor] = useState<ProfileAnchor | undefined>()

  if (!profile) return null
  const name = profile.displayName || profile.handle
  const statusText = [statusImage ? '' : status?.emoji, status?.text]
    .filter(Boolean)
    .join(' ')
  const secondLine =
    statusText || (statusImage ? '' : (presence?.label ?? `@${profile.handle}`))

  return (
    <View
      style={[
        a.rounded_md,
        t.atoms.bg_contrast_25,
        web({boxShadow: '0 2px 10px rgba(0,0,0,0.2)'}),
      ]}>
      <CurrentCall />
      <View style={[a.flex_row, a.align_center, a.gap_2xs, a.p_xs]}>
        <HoverPressable
          accessibilityRole="button"
          accessibilityLabel={l`Your profile and status`}
          accessibilityHint=""
          aria-expanded={!!anchor}
          onPress={event => {
            if (IS_WEB && gtMobile) setAnchor(profileAnchorFromEvent(event))
            else navigation.navigate('ColibriSettings', {page: 'profile'})
          }}
          style={({hovered, pressed}) => [
            a.flex_1,
            a.flex_row,
            a.align_center,
            a.gap_sm,
            a.p_xs,
            a.rounded_sm,
            a.transition_color,
            (hovered || pressed || !!anchor) && t.atoms.bg_contrast_50,
          ]}>
          <View>
            <RoundImage uri={profile.avatar} name={name} size={32} />
            {presence ? (
              <View
                style={[
                  a.absolute,
                  a.rounded_full,
                  {
                    right: -3,
                    bottom: -3,
                    width: 13,
                    height: 13,
                    borderWidth: 2,
                    borderColor: t.atoms.bg_contrast_25.backgroundColor,
                    backgroundColor: presence.color,
                  },
                ]}
              />
            ) : null}
          </View>
          <View style={[a.flex_1]}>
            <DecoratedName
              did={profile.did}
              numberOfLines={1}
              title={name}
              style={[a.text_sm, a.font_semi_bold, a.leading_tight]}>
              {name}
            </DecoratedName>
            <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
              {statusImage ? (
                <Image
                  source={{uri: statusImage}}
                  style={{width: 14, height: 14}}
                  contentFit="contain"
                  accessibilityIgnoresInvertColors
                />
              ) : null}
              <Text
                numberOfLines={1}
                title={secondLine}
                style={[
                  a.flex_1,
                  a.text_xs,
                  a.leading_tight,
                  t.atoms.text_contrast_medium,
                ]}>
                {secondLine}
              </Text>
            </View>
          </View>
        </HoverPressable>
        <VoiceSwitches />
        <PanelButton
          label={l`Colibri settings`}
          icon={SettingsIcon}
          onPress={() =>
            navigation.navigate('ColibriSettings', {page: 'profile'})
          }
        />
      </View>
      {anchor ? (
        <ProfilePopover
          profile={profile}
          anchor={anchor}
          onClose={() => setAnchor(undefined)}
        />
      ) : null}
    </View>
  )
}

/** Where the current call is and a way out of it. Pressing it goes there. */
function CurrentCall() {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const voice = useColibriVoice()
  const {status, community, channel} = voice.state
  const inCall = status === 'joined' || status === 'connecting'
  const layout = useColibriSpaceLayoutQuery(inCall ? community : undefined).data
  if (!inCall || !community || !channel) return null

  const connected = status === 'joined'
  const key = spaceSkey(channel)
  const name = layout?.channels.find(entry => entry.space === channel)?.name
  const place = [name, layout?.community.name].filter(Boolean).join(' / ')

  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.gap_2xs,
        a.p_xs,
        a.border_b,
        t.atoms.border_contrast_low,
      ]}>
      <HoverPressable
        accessibilityRole="button"
        accessibilityLabel={l`Go to the voice channel`}
        accessibilityHint=""
        onPress={() => {
          if (key) {
            navigation.navigate('ColibriChannel', {
              space: community,
              channel: key,
            })
          }
        }}
        style={({hovered, pressed}) => [
          a.flex_1,
          a.px_xs,
          a.py_2xs,
          a.rounded_sm,
          a.transition_color,
          (hovered || pressed) && t.atoms.bg_contrast_50,
        ]}>
        <Text
          numberOfLines={1}
          style={[
            a.text_sm,
            a.font_semi_bold,
            a.leading_tight,
            {color: connected ? t.palette.positive_500 : t.palette.yellow},
          ]}>
          {connected ? l`Voice connected` : l`Connecting…`}
        </Text>
        <Text
          numberOfLines={1}
          title={place}
          style={[a.text_xs, a.leading_tight, t.atoms.text_contrast_medium]}>
          {place}
        </Text>
      </HoverPressable>
      <PanelButton
        label={l`Leave call`}
        icon={HangUpIcon}
        active
        onPress={() => void voice.leave()}
      />
    </View>
  )
}

/**
 * Controls the current call. Without one, they set how the next call starts,
 * which is the same choice as in the voice settings.
 */
function VoiceSwitches() {
  const {t: l} = useLingui()
  const voice = useColibriVoice()
  const settings = useColibriDeviceSettings()
  const deviceProblemText = useDeviceProblemText()
  const inCall =
    voice.state.status === 'joined' || voice.state.status === 'connecting'
  const muted = inCall ? voice.state.muted : settings.muteOnJoin
  const deafened = inCall ? voice.state.deafened : settings.deafenOnJoin

  const toggleMute = async () => {
    if (!inCall) {
      deviceSettingsStore.update({muteOnJoin: !muted})
      return
    }
    const problem = await voice.toggleMute()
    if (problem) Toast.show(deviceProblemText(problem), {type: 'error'})
  }

  return (
    <>
      <PanelButton
        label={muted ? l`Unmute` : l`Mute`}
        icon={muted ? MicrophoneOffIcon : MicrophoneIcon}
        active={muted}
        onPress={() => void toggleMute()}
      />
      <PanelButton
        label={deafened ? l`Undeafen` : l`Deafen`}
        icon={deafened ? HeadphonesOffIcon : HeadphonesIcon}
        active={deafened}
        onPress={() => {
          if (inCall) void voice.toggleDeafen()
          else deviceSettingsStore.update({deafenOnJoin: !deafened})
        }}
      />
    </>
  )
}

function PanelButton({
  label,
  icon: Icon,
  active,
  onPress,
}: {
  label: string
  icon: ComponentType<SVGIconProps>
  /** Whether a switch is on. Also draws the hang up button in red. */
  active?: boolean
  onPress: () => void
}) {
  const t = useTheme()
  return (
    <HoverPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint=""
      onPress={onPress}
      style={({hovered, pressed}) => [
        a.align_center,
        a.justify_center,
        a.rounded_sm,
        a.transition_color,
        {width: 30, height: 32},
        (hovered || pressed) && t.atoms.bg_contrast_50,
      ]}>
      <Icon
        width={18}
        style={
          active
            ? {color: t.palette.negative_500}
            : t.atoms.text_contrast_medium
        }
      />
    </HoverPressable>
  )
}

function ProfilePopover({
  profile,
  anchor,
  onClose,
}: {
  profile: ProfileView
  anchor: ProfileAnchor
  onClose: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const {width, height} = useWindowDimensions()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // An open emoji picker handles its own Escape.
      if (event.key === 'Escape' && !event.defaultPrevented) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <Portal>
      <RNPressable
        accessible={false}
        onPress={onClose}
        style={[StyleSheet.absoluteFill, web(a.fixed), {zIndex: 40}]}
      />
      <View
        role="dialog"
        accessibilityLabel={l`Your profile and status`}
        accessibilityHint=""
        style={[
          a.rounded_lg,
          a.overflow_hidden,
          a.zoom_fade_in,
          web(a.fixed),
          {
            left: Math.min(anchor.x, width - POPOVER_WIDTH - MARGIN),
            bottom: height - anchor.y + MARGIN,
            width: POPOVER_WIDTH,
            maxHeight: anchor.y - MARGIN * 2,
            zIndex: 41,
            borderWidth: 1,
          },
          t.atoms.bg,
          t.atoms.border_contrast_low,
          web({boxShadow: '0 12px 36px rgba(0,0,0,0.35)'}),
        ]}>
        <ScrollView contentContainerStyle={[a.p_md, a.gap_lg]}>
          <ProfileCard
            did={profile.did}
            handle={profile.handle}
            displayName={profile.displayName}
            description={profile.description}
            pronouns={profile.pronouns}
            avatar={profile.avatar}
            banner={profile.banner}
            theme={profile.theme}>
            <Button
              label={l`Edit profile`}
              size="small"
              color="secondary"
              onPress={() => {
                onClose()
                navigation.navigate('ColibriSettings', {page: 'editProfile'})
              }}>
              <ButtonText>
                <Trans>Edit profile</Trans>
              </ButtonText>
            </Button>
          </ProfileCard>
          <StatusForm profile={profile} />
        </ScrollView>
      </View>
    </Portal>
  )
}
