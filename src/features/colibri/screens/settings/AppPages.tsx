import {useEffect, useState} from 'react'
import {Linking, View} from 'react-native'
import {
  type NotificationLevel,
  type SettingsChange,
} from '@colibri-social/sdk/preferences'
import {Trans, useLingui} from '@lingui/react/macro'

import {
  useSetShowColibriUnreadDot,
  useShowColibriUnreadDot,
} from '#/state/preferences/show-colibri-unread-dot'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ExternalIcon} from '#/components/icons/SquareArrowTopRight'
import {Loader} from '#/components/Loader'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {APP_NAME, APP_VERSION, IS_WEB} from '#/env'
import {
  ChoiceRow,
  InfoRow,
  PageHeader,
  RoundImage,
  Section,
  SettingsRow,
  ToggleRow,
} from '../../components/SettingsKit'
import {
  requestDesktopPermission,
  showDesktopNotification,
  useDesktopPermission,
} from '../../notifications/desktop'
import {useColibriPushStatus} from '../../notifications/pushStatus'
import {useColibriLiveStatus, useColibriRuntime} from '../../runtime/provider'
import {
  deviceSettingsStore,
  useColibriDeviceSettings,
} from '../../state/deviceSettings'
import {useColibriPreferencesActions} from '../../state/preferences'
import {
  useColibriCommunitiesQuery,
  useColibriPreferencesQuery,
} from '../../state/queries'
import {deviceProblemOf, useDeviceProblemText} from '../../voice/deviceProblem'
import {voiceMediaSupport} from '../../voice/media'

const setDevice = deviceSettingsStore.update.bind(deviceSettingsStore)

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export function VoiceVideoPage() {
  const {t: l} = useLingui()
  const settings = useColibriDeviceSettings()
  return (
    <>
      <PageHeader
        title={l`Voice & video`}
        description={l`These settings only apply to this device.`}
      />
      {IS_WEB ? <DevicesSection /> : null}
      <Section title={l`When I join a call`}>
        <ToggleRow
          label={l`Mute my microphone`}
          value={settings.muteOnJoin}
          onValueChange={muteOnJoin => setDevice({muteOnJoin})}
        />
        <ToggleRow
          label={l`Deafen me`}
          description={l`You won’t hear anyone until you undeafen.`}
          value={settings.deafenOnJoin}
          onValueChange={deafenOnJoin => setDevice({deafenOnJoin})}
        />
        <ToggleRow
          label={l`Turn on my camera`}
          value={!settings.cameraOff}
          onValueChange={cameraOn => setDevice({cameraOff: !cameraOn})}
        />
        <ToggleRow
          label={l`Ask before joining`}
          value={settings.confirmVoiceJoin}
          onValueChange={confirmVoiceJoin => setDevice({confirmVoiceJoin})}
        />
      </Section>
      {voiceMediaSupport.screenShare && IS_WEB ? (
        <Section title={l`Screen sharing`}>
          <ChoiceRow
            label={l`Quality`}
            value={settings.screenQuality}
            options={[
              {value: 'low', label: l`720p`},
              {value: 'medium', label: l`1080p`},
              {value: 'high', label: l`Best`},
            ]}
            onChange={screenQuality => setDevice({screenQuality})}
          />
        </Section>
      ) : null}
    </>
  )
}

function DevicesSection() {
  const {t: l} = useLingui()
  const t = useTheme()
  const settings = useColibriDeviceSettings()
  const deviceProblemText = useDeviceProblemText()
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    // Missing on pages that aren't served securely.
    const media = navigator.mediaDevices as MediaDevices | undefined
    if (!media) return
    const refresh = () => void media.enumerateDevices().then(setDevices)
    refresh()
    media.addEventListener('devicechange', refresh)
    return () => media.removeEventListener('devicechange', refresh)
  }, [])

  // Browsers hide names and ids until the page has used a device.
  const named = devices.filter(device => device.deviceId && device.label)

  const allow = async () => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true})
      for (const track of stream.getTracks()) track.stop()
      setDevices(await navigator.mediaDevices.enumerateDevices())
    } catch (err) {
      const problem = deviceProblemOf(err, 'microphone')
      setError(problem ? deviceProblemText(problem) : messageOf(err))
    }
  }

  const picker = (
    kind: MediaDeviceKind,
    label: string,
    key: 'inputDeviceId' | 'outputDeviceId' | 'cameraDeviceId',
  ) => {
    const list = named.filter(
      device => device.kind === kind && device.deviceId !== 'default',
    )
    if (!list.length) return null
    const saved = settings[key]
    return (
      <ChoiceRow
        label={label}
        value={list.some(device => device.deviceId === saved) ? saved! : ''}
        options={[
          {value: '', label: l`System default`},
          ...list.map(device => ({
            value: device.deviceId,
            label: device.label,
          })),
        ]}
        onChange={id => setDevice({[key]: id || undefined})}
      />
    )
  }

  return (
    <Section title={l`Devices`}>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {named.length ? (
        <>
          {picker('audioinput', l`Microphone`, 'inputDeviceId')}
          {'setSinkId' in HTMLMediaElement.prototype
            ? picker('audiooutput', l`Speaker`, 'outputDeviceId')
            : null}
          {picker('videoinput', l`Camera`, 'cameraDeviceId')}
        </>
      ) : (
        <View style={[a.flex_row, a.align_center, a.gap_md]}>
          <Text
            style={[
              a.flex_1,
              a.text_sm,
              a.leading_snug,
              t.atoms.text_contrast_medium,
            ]}>
            <Trans>
              Allow microphone access to choose which devices to use.
            </Trans>
          </Text>
          <Button
            label={l`Allow access`}
            size="small"
            color="secondary"
            onPress={() => void allow()}>
            <ButtonText>
              <Trans>Allow access</Trans>
            </ButtonText>
          </Button>
        </View>
      )}
    </Section>
  )
}

export function ChatPage() {
  const {t: l} = useLingui()
  const preferences = useColibriPreferencesQuery()
  const actions = useColibriPreferencesActions()
  const [error, setError] = useState('')
  const prefs = preferences.data

  const update = (change: SettingsChange) => {
    if (!prefs) return
    setError('')
    void actions
      .updateSettings(prefs, change)
      .catch(err => setError(messageOf(err)))
  }

  return (
    <>
      <PageHeader title={l`Chat`} />
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {prefs ? (
        <Section title={l`Privacy`}>
          <ToggleRow
            label={l`Share my activity`}
            description={l`Lets other people see what you’re listening to.`}
            value={prefs.shareActivity}
            onValueChange={shareActivity => update({shareActivity})}
          />
        </Section>
      ) : preferences.isError ? (
        <Admonition type="error">{l`Could not load preferences.`}</Admonition>
      ) : (
        <Loader size="lg" />
      )}
    </>
  )
}

export function NotificationsPage() {
  const {t: l} = useLingui()
  const t = useTheme()
  const preferences = useColibriPreferencesQuery()
  const communities = useColibriCommunitiesQuery()
  const actions = useColibriPreferencesActions()
  const settings = useColibriDeviceSettings()
  const push = useColibriPushStatus()
  const permission = useDesktopPermission()
  const showColibriUnreadDot = useShowColibriUnreadDot()
  const setShowColibriUnreadDot = useSetShowColibriUnreadDot()
  const desktopOn = settings.desktopNotifications && permission === 'granted'
  const [error, setError] = useState('')
  const prefs = preferences.data

  const run = (action: Promise<unknown>) => {
    setError('')
    void action.catch(err => setError(messageOf(err)))
  }

  const whileClosed = IS_WEB
    ? l`Works as long as your browser is running.`
    : l`Get notified when the app is closed.`
  const pushDescription =
    push.status === 'registered'
      ? IS_WEB
        ? whileClosed
        : l`Push notifications are on.`
      : push.status === 'registering'
        ? l`Turning on push notifications…`
        : push.status === 'denied'
          ? l`Notifications are blocked in your system settings.`
          : push.status === 'unsupported'
            ? l`This device or server doesn’t support Colibri push.`
            : push.status === 'error'
              ? push.error || l`Could not turn on push notifications.`
              : whileClosed

  // Whoever has been here doesn't need to be offered notifications anymore.
  const setDesktop = async (desktopNotifications: boolean) => {
    setDevice({desktopNotifications, notificationPromptDismissed: true})
    if (desktopNotifications) await requestDesktopPermission()
  }

  const setPush = async (pushEnabled: boolean) => {
    if (pushEnabled) await requestDesktopPermission()
    setDevice({pushEnabled, notificationPromptDismissed: true})
  }

  const sendTest = () => {
    const shown = showDesktopNotification({
      title: APP_NAME,
      body: l`Notifications are working.`,
      tag: 'colibri-test',
    })
    if (!shown) setError(l`Your browser did not show the notification.`)
  }

  return (
    <>
      <PageHeader title={l`Notifications`} />
      {error ? <Admonition type="error">{error}</Admonition> : null}
      <Section title={l`On this device`}>
        {permission === 'unsupported' ? null : (
          <>
            <ToggleRow
              label={l`Desktop notifications`}
              description={
                permission === 'denied'
                  ? l`Notifications are blocked. Allow them for this site in your browser settings.`
                  : l`Get notified while this is open in a tab.`
              }
              value={desktopOn}
              onValueChange={value => void setDesktop(value)}
            />
            {desktopOn ? (
              <Button
                label={l`Send a test notification`}
                size="small"
                color="secondary"
                onPress={sendTest}
                style={[a.self_start]}>
                <ButtonText>
                  <Trans>Send a test notification</Trans>
                </ButtonText>
              </Button>
            ) : null}
          </>
        )}
        <ToggleRow
          label={IS_WEB ? l`When ${APP_NAME} is closed` : l`Push notifications`}
          description={pushDescription}
          value={settings.pushEnabled && push.status !== 'denied'}
          onValueChange={value => void setPush(value)}
        />
        <ToggleRow
          label={l`Show message previews`}
          description={l`Includes the message text in the notification.`}
          value={settings.showMessagePreviews}
          onValueChange={showMessagePreviews =>
            setDevice({showMessagePreviews})
          }
        />
      </Section>
      <Section title={l`Chat tab`}>
        <ToggleRow
          label={l`Show unread dot for Spaces`}
          description={l`Shows a dot on the Chat tab when an unmuted Space has unread messages. Mentions and DMs still show in the counter.`}
          value={showColibriUnreadDot}
          onValueChange={setShowColibriUnreadDot}
        />
      </Section>
      {prefs ? (
        <>
          <Section title={l`Notify me about`}>
            <ChoiceRow<NotificationLevel>
              label={l`In every Space`}
              value={prefs.notificationLevel}
              options={[
                {value: 'all', label: l`All messages`},
                {value: 'mentionsAndReplies', label: l`Mentions & replies`},
                {value: 'nothing', label: l`Nothing`},
              ]}
              onChange={notificationLevel =>
                run(actions.updateSettings(prefs, {notificationLevel}))
              }
            />
          </Section>
          {communities.data?.map(community => (
            <Section key={community.did}>
              <View style={[a.flex_row, a.align_center, a.gap_md]}>
                <RoundImage
                  uri={community.picture}
                  name={community.name}
                  size={32}
                />
                <Text
                  numberOfLines={1}
                  title={community.name}
                  style={[a.flex_1, a.text_md, a.font_semi_bold, t.atoms.text]}>
                  {community.name}
                </Text>
              </View>
              <ChoiceRow<NotificationLevel | 'inherit'>
                label={l`Notifications`}
                value={prefs.spaceLevels[community.did] ?? 'inherit'}
                options={[
                  {value: 'inherit', label: l`Default`},
                  {value: 'all', label: l`All`},
                  {value: 'mentionsAndReplies', label: l`Mentions`},
                  {value: 'nothing', label: l`None`},
                ]}
                onChange={value =>
                  run(
                    actions.updateSpaceLevel(
                      community.did,
                      value === 'inherit' ? undefined : value,
                    ),
                  )
                }
              />
              <ToggleRow
                label={l`Hide moderated messages`}
                value={prefs.spaceModeration[community.did] ?? false}
                onValueChange={value =>
                  run(
                    actions.updateSpaceModeration(
                      community.did,
                      value || undefined,
                    ),
                  )
                }
              />
            </Section>
          ))}
        </>
      ) : preferences.isError ? (
        <Admonition type="error">{l`Could not load preferences.`}</Admonition>
      ) : (
        <Loader size="lg" />
      )}
    </>
  )
}

export function AdvancedPage() {
  const {t: l} = useLingui()
  const {runtime} = useColibriRuntime()
  const live = useColibriLiveStatus()

  if (!runtime) return <Loader size="lg" />

  const liveLabel =
    live === 'open'
      ? l`Connected`
      : live === 'unreachable'
        ? l`Can’t connect`
        : l`Connecting…`

  const syncReadState = async () => {
    try {
      await runtime.readCursors.flush()
      Toast.show(l`Read state synced`)
    } catch (err) {
      Toast.show(messageOf(err), {type: 'error'})
    }
  }

  return (
    <>
      <PageHeader
        title={l`Advanced`}
        description={l`Details about your connection to Colibri, for troubleshooting.`}
      />
      <Section title={l`Connection`} rows>
        <InfoRow label={l`Live updates`} value={liveLabel} />
        <InfoRow label={l`Server`} value={runtime.client.transport.appView} />
        <InfoRow
          label={l`Server DID`}
          value={runtime.client.transport.appViewDid}
        />
        <InfoRow
          label={l`Hosting`}
          value={runtime.client.records.host?.status()?.mode ?? l`Unknown`}
        />
      </Section>
      <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
        <Button
          label={l`Reconnect`}
          size="small"
          color="secondary"
          onPress={() => runtime.client.live.retry()}>
          <ButtonText>
            <Trans>Reconnect</Trans>
          </ButtonText>
        </Button>
        <Button
          label={l`Sync read state`}
          size="small"
          color="secondary"
          onPress={() => void syncReadState()}>
          <ButtonText>
            <Trans>Sync read state</Trans>
          </ButtonText>
        </Button>
      </View>
    </>
  )
}

export function SupportPage() {
  const {t: l} = useLingui()
  const t = useTheme()
  const links = [
    {label: l`Colibri documentation`, url: 'https://colibri.social/docs/'},
    {label: l`Privacy policy`, url: 'https://colibri.social/privacy'},
    {label: l`Terms of service`, url: 'https://colibri.social/terms'},
    {label: l`Colibri on GitHub`, url: 'https://github.com/colibri-social'},
  ]
  return (
    <>
      <PageHeader title={l`Support & about`} />
      <Section rows>
        {links.map(link => (
          <SettingsRow
            key={link.url}
            title={link.label}
            subtitle={link.url.replace('https://', '')}
            onPress={() => void Linking.openURL(link.url)}>
            <ExternalIcon width={18} style={t.atoms.text_contrast_medium} />
          </SettingsRow>
        ))}
      </Section>
      <Text style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
        {l`${APP_NAME} ${APP_VERSION}. Built on the MIT-licensed Colibri SDK.`}
      </Text>
    </>
  )
}
