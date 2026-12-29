import {ScrollView, View} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useTheme} from '#/alf'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {accentForeground} from '#/features/themes/accentForeground'
import {useColibriCommunitiesQuery} from '../state/queries'
import {useColibriUnreadCount} from '../state/unread'
import {HoverPressable as Pressable} from './HoverPressable'
import {UserPanel} from './UserPanel'

/** Mobile and narrow-web Space list. The DM entry is rendered outside the auth gate. */
export function SpaceHomeScreen() {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const communities = useColibriCommunitiesQuery()
  const unread = useColibriUnreadCount()

  return (
    <ScrollView
      style={[a.flex_1, t.atoms.bg]}
      contentContainerStyle={[a.p_lg, a.gap_md]}>
      <UserPanel />
      <View style={[a.flex_row, a.align_center, a.justify_between]}>
        <Text style={[a.text_2xl, a.font_bold]}>
          <Trans>Spaces</Trans>
        </Text>
        <View style={[a.flex_row, a.gap_sm]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('ColibriCreateSpace', undefined)}
            style={[
              a.px_md,
              a.py_sm,
              a.rounded_md,
              {backgroundColor: t.palette.primary_500},
            ]}>
            <Text
              style={[
                a.font_semi_bold,
                {color: accentForeground(t, t.palette.primary_500)},
              ]}>
              <Trans>Create</Trans>
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('ColibriInvite', {code: ''})}
            style={[a.px_md, a.py_sm, a.rounded_md, t.atoms.bg_contrast_25]}>
            <Text style={[a.font_semi_bold]}>
              <Trans>Join</Trans>
            </Text>
          </Pressable>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => navigation.navigate('ColibriInbox', undefined)}
        style={[
          a.flex_row,
          a.align_center,
          a.justify_between,
          a.p_md,
          a.rounded_md,
          t.atoms.bg_contrast_25,
        ]}>
        <Text style={[a.font_semi_bold]}>
          <Trans>Inbox</Trans>
        </Text>
        {unread > 0 ? (
          <Text
            style={[a.text_sm, a.font_bold, {color: t.palette.primary_500}]}>
            {unread}
          </Text>
        ) : null}
      </Pressable>

      {communities.isLoading ? (
        <View style={[a.align_center, a.py_2xl]}>
          <Loader size="lg" />
        </View>
      ) : communities.isError ? (
        <View style={[a.p_lg, a.rounded_md, t.atoms.bg_contrast_25]}>
          <Text style={[a.font_semi_bold]}>
            <Trans>Could not load your Spaces</Trans>
          </Text>
          <Text style={[a.mt_xs]}>
            {communities.error instanceof Error
              ? communities.error.message
              : l`Try again in a moment.`}
          </Text>
        </View>
      ) : communities.data?.length ? (
        communities.data.map(community => (
          <Pressable
            accessibilityRole="button"
            key={community.did}
            onPress={() =>
              navigation.navigate('ColibriSpace', {space: community.did})
            }
            style={({hovered, pressed}) => [
              a.flex_row,
              a.align_center,
              a.gap_md,
              a.p_md,
              a.rounded_md,
              a.transition_all,
              hovered || pressed
                ? t.atoms.bg_contrast_50
                : t.atoms.bg_contrast_25,
              {transform: [{scale: pressed ? 0.99 : hovered ? 1.01 : 1}]},
            ]}>
            <View
              style={[
                a.rounded_lg,
                a.align_center,
                a.justify_center,
                {width: 48, height: 48, overflow: 'hidden'},
                t.atoms.bg_contrast_50,
              ]}>
              {community.picture ? (
                <Image
                  source={{uri: community.picture}}
                  style={{width: 48, height: 48}}
                  contentFit="cover"
                />
              ) : (
                <Text style={[a.font_bold, a.text_lg]}>
                  {community.name.slice(0, 1).toUpperCase()}
                </Text>
              )}
            </View>
            <View style={[a.flex_1]}>
              <Text
                style={[a.font_semi_bold, a.text_md]}
                numberOfLines={1}
                title={community.name}>
                {community.name}
              </Text>
              <Text
                numberOfLines={1}
                title={`@${community.handle}`}
                style={[a.text_sm, t.atoms.text_contrast_medium]}>
                @{community.handle}
              </Text>
            </View>
          </Pressable>
        ))
      ) : (
        <View style={[a.p_xl, a.align_center, a.gap_sm]}>
          <Text style={[a.font_semi_bold, a.text_lg]}>
            <Trans>No Spaces yet</Trans>
          </Text>
          <Text style={[a.text_center, t.atoms.text_contrast_medium]}>
            <Trans>Create a Space or join one with an invite.</Trans>
          </Text>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={() => navigation.navigate('ColibriLegacySpace', undefined)}
        style={[a.mt_md, a.p_sm, a.align_center]}>
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          <Trans>Migrate a legacy community</Trans>
        </Text>
      </Pressable>
    </ScrollView>
  )
}
