import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {Bell_Stroke2_Corner0_Rounded as BellIcon} from '#/components/icons/Bell'
import {TimesLarge_Stroke2_Corner0_Rounded as CloseIcon} from '#/components/icons/Times'
import {Text} from '#/components/Typography'
import {APP_NAME} from '#/env'
import {
  requestDesktopPermission,
  useDesktopPermission,
} from '../notifications/desktop'
import {isPushAvailable} from '../notifications/push'
import {
  deviceSettingsStore,
  useColibriDeviceSettings,
} from '../state/deviceSettings'

/**
 * Offers notifications until the user answers, both for open tabs and for when
 * there are none. Browsers only ask for permission after a click, so nothing
 * would ever be shown without this.
 */
export function NotificationPrompt() {
  const {t: l} = useLingui()
  const t = useTheme()
  const permission = useDesktopPermission()
  const settings = useColibriDeviceSettings()

  const canTurnOn =
    permission === 'default' ||
    (permission === 'granted' && !settings.pushEnabled && isPushAvailable())
  if (
    !canTurnOn ||
    !settings.desktopNotifications ||
    settings.notificationPromptDismissed
  ) {
    return null
  }

  const turnOn = async () => {
    if ((await requestDesktopPermission()) === 'granted') {
      deviceSettingsStore.update({pushEnabled: true})
    }
  }

  return (
    <View style={[a.gap_sm, a.p_sm, a.rounded_md, t.atoms.bg_contrast_25]}>
      <View style={[a.flex_row, a.align_center, a.gap_sm]}>
        <BellIcon width={18} style={t.atoms.text_contrast_medium} />
        <Text style={[a.flex_1, a.text_sm, a.leading_snug]}>
          <Trans>Get notified even when {APP_NAME} is closed</Trans>
        </Text>
        <Button
          label={l`Not now`}
          size="tiny"
          shape="round"
          variant="ghost"
          color="secondary"
          onPress={() =>
            deviceSettingsStore.update({notificationPromptDismissed: true})
          }>
          <ButtonIcon icon={CloseIcon} />
        </Button>
      </View>
      <Button
        label={l`Turn on notifications`}
        size="small"
        color="primary"
        onPress={() => void turnOn()}>
        <ButtonText>
          <Trans>Turn on notifications</Trans>
        </ButtonText>
      </Button>
    </View>
  )
}
