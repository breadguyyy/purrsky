import {type ReactNode} from 'react'
import {View} from 'react-native'
import {Image} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme, utils} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {Camera_Stroke2_Corner0_Rounded as CameraIcon} from '#/components/icons/Camera'
import {Text} from '#/components/Typography'
import {DecoratedName} from '#/features/avatarDecorations'
import {RoundImage} from './SettingsKit'

export type ProfileTheme = {
  accentColor?: string
  bannerColor?: string
  gradient?: {primary?: string; secondary?: string}
}

/**
 * The profile as a card. With `onPickAvatar` and `onPickBanner` the pictures
 * get buttons to replace them.
 */
export function ProfileCard({
  did,
  handle,
  displayName,
  description,
  pronouns,
  avatar,
  banner,
  theme,
  onPickAvatar,
  onPickBanner,
  children,
}: {
  did: string
  handle: string
  displayName: string
  description?: string
  pronouns?: string
  avatar?: string
  banner?: string
  theme?: ProfileTheme
  onPickAvatar?: () => void
  onPickBanner?: () => void
  children?: ReactNode
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const primary = theme?.gradient?.primary
  const secondary = theme?.gradient?.secondary

  return (
    <View style={[a.rounded_md, a.overflow_hidden, t.atoms.bg_contrast_25]}>
      {primary && secondary ? (
        <LinearGradient
          colors={[utils.alpha(primary, 0.3), utils.alpha(secondary, 0.3)]}
          style={[a.absolute, a.inset_0]}
        />
      ) : null}
      <View
        style={[
          {height: 112},
          theme?.bannerColor
            ? {backgroundColor: theme.bannerColor}
            : t.atoms.bg_contrast_50,
        ]}>
        {banner ? (
          <Image
            source={{uri: banner}}
            style={[a.absolute, a.inset_0]}
            contentFit="cover"
            accessibilityIgnoresInvertColors
          />
        ) : null}
        {onPickBanner ? (
          <View style={[a.absolute, {top: 12, right: 12}]}>
            <Button
              label={l`Change banner`}
              size="small"
              color="secondary"
              onPress={onPickBanner}>
              <ButtonIcon icon={CameraIcon} />
              <ButtonText>
                <Trans>Banner</Trans>
              </ButtonText>
            </Button>
          </View>
        ) : null}
      </View>
      <View style={[a.px_lg, a.pb_lg, a.gap_sm]}>
        <View
          style={[
            a.flex_row,
            a.align_end,
            a.justify_between,
            {marginTop: -36},
          ]}>
          <View>
            <View
              style={[
                a.rounded_full,
                {
                  borderWidth: 4,
                  borderColor:
                    theme?.accentColor ??
                    t.atoms.bg_contrast_25.backgroundColor,
                },
              ]}>
              <RoundImage uri={avatar} name={displayName || handle} size={72} />
            </View>
            {onPickAvatar ? (
              <View style={[a.absolute, {right: -4, bottom: -4}]}>
                <Button
                  label={l`Change avatar`}
                  size="small"
                  color="secondary"
                  shape="round"
                  onPress={onPickAvatar}>
                  <ButtonIcon icon={CameraIcon} />
                </Button>
              </View>
            ) : null}
          </View>
          {children}
        </View>
        <View style={[a.gap_2xs]}>
          <DecoratedName
            did={did}
            numberOfLines={1}
            style={[a.text_xl, a.font_bold]}>
            {displayName || handle}
          </DecoratedName>
          <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
            @{handle}
            {pronouns ? ` · ${pronouns}` : ''}
          </Text>
        </View>
        {description ? (
          <Text style={[a.text_sm, a.leading_snug]}>{description}</Text>
        ) : null}
      </View>
    </View>
  )
}
