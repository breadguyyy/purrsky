import {ScrollView, View} from 'react-native'
import {Image} from 'expo-image'
import {type ChannelView} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {SpeakerVolumeFull_Stroke2_Corner0_Rounded as VoiceIcon} from '#/components/icons/Speaker'
import {Text} from '#/components/Typography'
import {DecoratedName} from '#/features/avatarDecorations'
import {accentForeground} from '#/features/themes/accentForeground'
import {useColibriDeviceSettings} from '../state/deviceSettings'
import {useColibriLocal} from '../state/localStore'
import {type ColibriSpaceLayout} from '../state/queries'
import {useColibriVoice} from '../state/voice'
import {useDeviceProblemText} from '../voice/deviceProblem'
import {MediaView} from '../voice/MediaView'
import {ChannelBackButton} from './ChannelBackButton'
import {confirmColibri} from './confirm'
import {HoverPressable as Pressable} from './HoverPressable'

export function VoiceChannelView({
  space,
  channelView,
  layout,
}: {
  space: string
  channelView: ChannelView
  layout: ColibriSpaceLayout
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const voice = useColibriVoice()
  const deviceProblemText = useDeviceProblemText()
  const settings = useColibriDeviceSettings()
  const localVoiceStates = useColibriLocal(state => state.voiceStates)
  const voiceActivity = useColibriLocal(state => state.voiceActivity)
  const channelRef = channelView.space
  const joined =
    voice.state.status === 'joined' && voice.state.channel === channelRef
  const connecting =
    voice.state.status === 'connecting' && voice.state.channel === channelRef
  const permissions = channelView.viewer.permissions ?? []
  const canModerate =
    layout.community.viewer.isOwner ||
    permissions.includes('voice.moderate') ||
    layout.community.viewer.permissions?.includes('voice.moderate')

  const memberNames = new Map<string, string>(
    layout.members.map(member => [
      member.actor.did,
      member.nickname || member.actor.displayName || member.actor.handle,
    ]),
  )
  const memberAvatars = new Map<string, string | undefined>(
    layout.members.map(member => [member.actor.did, member.actor.avatar]),
  )

  const participantDids = new Set<string>()
  if (joined) participantDids.add(voice.did ?? '')
  for (const did of Object.keys(voice.state.participants)) {
    participantDids.add(did)
  }
  for (const [did, state] of Object.entries(localVoiceStates)) {
    if (state?.channel === channelRef) participantDids.add(did)
  }
  participantDids.delete('')

  const join = async () => {
    if (settings.confirmVoiceJoin) {
      const confirmed = await confirmColibri(
        l`Join voice`,
        l`Join ${channelView.name}?`,
        l`Join`,
      )
      if (!confirmed) return
    }
    await voice.join(space, channelRef)
  }

  return (
    <ScrollView
      style={[a.flex_1, t.atoms.bg]}
      contentContainerStyle={[a.p_lg, a.gap_md]}>
      <View style={[a.gap_xs]}>
        <View style={[a.flex_row, a.align_center, a.gap_sm]}>
          <ChannelBackButton space={space} />
          <VoiceIcon width={22} style={t.atoms.text_contrast_medium} />
          <Text style={[a.flex_1, a.text_2xl, a.font_bold]}>
            {channelView.name}
          </Text>
        </View>
        {channelView.description ? (
          <Text style={[t.atoms.text_contrast_medium]}>
            {channelView.description}
          </Text>
        ) : null}
      </View>
      {voice.state.error ? (
        <Admonition type="error">{voice.state.error}</Admonition>
      ) : null}
      {joined && voice.state.deviceProblem ? (
        <Admonition type="warning">
          {voice.state.deviceProblem.device === 'microphone'
            ? l`${deviceProblemText(voice.state.deviceProblem)} You can still listen. Unmute to try again.`
            : deviceProblemText(voice.state.deviceProblem)}
        </Admonition>
      ) : null}
      {!joined ? (
        <View style={[a.p_lg, a.rounded_md, a.gap_md, t.atoms.bg_contrast_25]}>
          <Text style={[a.font_semi_bold]}>
            {connecting ? (
              <Trans>Connecting…</Trans>
            ) : participantDids.size > 0 ? (
              <Trans>
                {participantDids.size} people are in this voice channel.
              </Trans>
            ) : (
              <Trans>No one is in this voice channel yet.</Trans>
            )}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={connecting || !permissions.includes('voice.connect')}
            onPress={() => void join()}
            style={[
              a.p_md,
              a.rounded_md,
              a.align_center,
              {
                backgroundColor: t.palette.primary_500,
                opacity:
                  connecting || !permissions.includes('voice.connect')
                    ? 0.5
                    : 1,
              },
            ]}>
            <Text
              style={[
                a.font_semi_bold,
                {color: accentForeground(t, t.palette.primary_500)},
              ]}>
              <Trans>Join voice</Trans>
            </Text>
          </Pressable>
          {!permissions.includes('voice.connect') ? (
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              <Trans>You do not have permission to join this channel.</Trans>
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => void voice.toggleMute()}
            style={[
              a.px_md,
              a.py_sm,
              a.rounded_md,
              voice.state.muted
                ? {backgroundColor: t.palette.negative_500}
                : t.atoms.bg_contrast_25,
            ]}>
            <Text style={[a.font_semi_bold]}>
              {voice.state.muted ? l`Unmute` : l`Mute`}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => void voice.toggleDeafen()}
            style={[
              a.px_md,
              a.py_sm,
              a.rounded_md,
              voice.state.deafened
                ? {backgroundColor: t.palette.negative_500}
                : t.atoms.bg_contrast_25,
            ]}>
            <Text style={[a.font_semi_bold]}>
              {voice.state.deafened ? l`Undeafen` : l`Deafen`}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={!permissions.includes('voice.camera')}
            onPress={() => void voice.toggleCamera()}
            style={[
              a.px_md,
              a.py_sm,
              a.rounded_md,
              voice.state.camera
                ? {backgroundColor: t.palette.primary_500}
                : t.atoms.bg_contrast_25,
            ]}>
            <Text style={[a.font_semi_bold]}>
              {voice.state.camera ? l`Camera on` : l`Camera off`}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={
              !permissions.includes('voice.screenshare') ||
              !voice.state.screenShareAvailable
            }
            onPress={() =>
              voice.state.screen
                ? void voice.stopScreenShare()
                : void voice.shareScreen()
            }
            style={[
              a.px_md,
              a.py_sm,
              a.rounded_md,
              voice.state.screen
                ? {backgroundColor: t.palette.primary_500}
                : t.atoms.bg_contrast_25,
            ]}>
            <Text style={[a.font_semi_bold]}>
              {voice.state.screen ? l`Stop screen share` : l`Share screen`}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => void voice.leave()}
            style={[
              a.px_md,
              a.py_sm,
              a.rounded_md,
              {backgroundColor: t.palette.negative_500},
            ]}>
            <Text style={[a.font_semi_bold, {color: t.palette.white}]}>
              <Trans>Leave</Trans>
            </Text>
          </Pressable>
        </View>
      )}
      {joined && !voice.state.screenShareAvailable ? (
        <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
          {voice.state.screenShareReason}
        </Text>
      ) : null}
      <View style={[a.flex_row, a.flex_wrap, a.gap_md]}>
        {[...participantDids].map(did => {
          const participant = voice.state.participants[did]
          const localState = localVoiceStates[did]
          const isSelf = did === voice.did
          const stream = isSelf ? voice.state.localStream : participant?.camera
          const screen = participant?.screen
          const speaking = voiceActivity[did] || participant?.speaking || false
          const name = isSelf ? l`You` : memberNames.get(did) || did
          const hasVideo = !!stream && stream.getVideoTracks().length > 0
          return (
            <View key={did} style={[a.gap_xs]}>
              <View
                style={[
                  a.rounded_md,
                  a.overflow_hidden,
                  a.align_center,
                  a.justify_center,
                  {
                    width: 220,
                    height: 150,
                    borderWidth: speaking ? 2 : 1,
                    borderColor: speaking
                      ? t.palette.primary_500
                      : t.atoms.border_contrast_low.borderColor,
                  },
                  t.atoms.bg_contrast_25,
                ]}>
                {hasVideo ? (
                  <MediaView
                    stream={stream}
                    muted
                    style={{width: 220, height: 150}}
                  />
                ) : memberAvatars.get(did) ? (
                  <Image
                    source={{uri: memberAvatars.get(did)}}
                    style={{width: 64, height: 64, borderRadius: 32}}
                  />
                ) : (
                  <Text style={[a.text_2xl, a.font_bold]}>
                    {name.slice(0, 1).toUpperCase()}
                  </Text>
                )}
              </View>
              <View style={[a.flex_row, a.align_center, a.gap_xs]}>
                {isSelf ? (
                  <Text
                    style={[a.text_sm, a.font_semi_bold, a.flex_1]}
                    numberOfLines={1}
                    title={name}>
                    {name}
                  </Text>
                ) : (
                  <DecoratedName
                    did={did}
                    style={[a.text_sm, a.font_semi_bold, a.flex_1]}
                    numberOfLines={1}
                    title={name}>
                    {name}
                  </DecoratedName>
                )}
                {localState?.muted || (isSelf && voice.state.muted) ? (
                  <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                    muted
                  </Text>
                ) : null}
                {localState?.deafened || (isSelf && voice.state.deafened) ? (
                  <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                    deafened
                  </Text>
                ) : null}
                {canModerate && !isSelf ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void voice.moderate(did, {
                          muted: !(localState?.muted ?? false),
                        })
                      }
                      style={[
                        a.px_xs,
                        a.py_xs,
                        a.rounded_sm,
                        t.atoms.bg_contrast_25,
                      ]}>
                      <Text style={[a.text_xs]}>mute</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void voice.moderate(did, {disconnect: true})
                      }
                      style={[
                        a.px_xs,
                        a.py_xs,
                        a.rounded_sm,
                        t.atoms.bg_contrast_25,
                      ]}>
                      <Text style={[a.text_xs]}>kick</Text>
                    </Pressable>
                  </>
                ) : null}
              </View>
              {screen ? (
                <View
                  style={[
                    a.rounded_md,
                    a.overflow_hidden,
                    {width: 452, height: 240},
                    t.atoms.bg_contrast_25,
                  ]}>
                  <MediaView
                    stream={screen}
                    muted
                    style={{width: 452, height: 240}}
                  />
                </View>
              ) : null}
            </View>
          )
        })}
      </View>
    </ScrollView>
  )
}
