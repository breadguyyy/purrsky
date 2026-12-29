import {useEffect, useRef, useState} from 'react'
import {
  Pressable as RNPressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import {Image} from 'expo-image'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useTheme, web} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Loader} from '#/components/Loader'
import {Portal} from '#/components/Portal'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {DecoratedName} from '#/features/avatarDecorations'
import {useColibriRuntime} from '../runtime/provider'
import {asColibriDid} from '../state/ids'
import {useColibriPreferencesActions} from '../state/preferences'
import {
  useColibriPreferencesQuery,
  useColibriProfileQuery,
} from '../state/queries'
import {HoverPressable as Pressable} from './HoverPressable'
import {type ProfileAnchor} from './profileAnchor'

const PANEL_WIDTH = 340
const MARGIN = 8

export function ProfileSheet({
  did,
  anchor,
  onClose,
}: {
  did: string
  anchor?: ProfileAnchor
  onClose: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const {runtime} = useColibriRuntime()
  const profile = useColibriProfileQuery(did)
  const preferences = useColibriPreferencesQuery()
  const actions = useColibriPreferencesActions()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const {width, height} = useWindowDimensions()
  const panelRef = useRef<React.ComponentRef<typeof View>>(null)

  useEffect(() => {
    if (!IS_WEB) return
    const onPointerDown = (event: PointerEvent) => {
      const panel = panelRef.current as unknown as Node | null
      if (
        panel &&
        event.target instanceof Node &&
        panel.contains(event.target)
      ) {
        return
      }
      onClose()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const own = runtime?.did === did
  const blocked =
    preferences.data?.blocks.some(block => block.subject === did) ?? false
  const muted = preferences.data?.mutes.find(
    mute => mute.subject.kind === 'actor' && mute.subject.did === did,
  )

  const toggleBlock = async () => {
    if (!preferences.data || pending) return
    setPending(true)
    setError('')
    try {
      await actions.toggleBlock(preferences.data, did)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setPending(false)
    }
  }

  const toggleMute = async () => {
    if (!preferences.data || pending) return
    setPending(true)
    setError('')
    try {
      if (muted) await actions.removeMute(preferences.data, muted)
      else
        await actions.addMute(preferences.data, {
          kind: 'actor',
          did: asColibriDid(did),
        })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setPending(false)
    }
  }

  const panelWidth = Math.min(PANEL_WIDTH, Math.max(260, width - MARGIN * 2))
  const anchorRect = anchor ?? {
    x: width / 2 - panelWidth / 2,
    y: height / 3,
    width: 0,
    height: 0,
  }
  const left = Math.min(
    Math.max(MARGIN, anchorRect.x + anchorRect.width / 2 - panelWidth / 2),
    Math.max(MARGIN, width - panelWidth - MARGIN),
  )
  const spaceBelow = height - (anchorRect.y + anchorRect.height) - MARGIN
  const spaceAbove = anchorRect.y - MARGIN
  const placeAbove = spaceBelow < 260 && spaceAbove > spaceBelow
  const maxHeight = Math.max(
    180,
    Math.min(520, placeAbove ? spaceAbove : spaceBelow),
  )

  return (
    <Portal>
      {IS_WEB ? null : (
        <RNPressable
          accessibilityRole="button"
          style={[StyleSheet.absoluteFill, {zIndex: 40}]}
          onPress={onClose}
        />
      )}
      <View
        ref={panelRef}
        style={[
          a.rounded_lg,
          a.overflow_hidden,
          a.p_lg,
          a.gap_md,
          {
            position: 'absolute',
            left,
            width: panelWidth,
            maxHeight,
            zIndex: 41,
            borderWidth: 1,
            borderRadius: 12,
          },
          placeAbove
            ? {bottom: height - anchorRect.y + MARGIN}
            : {top: anchorRect.y + anchorRect.height + MARGIN},
          web({position: 'fixed'}),
          t.atoms.bg,
          t.atoms.border_contrast_low,
          web({boxShadow: '0 12px 36px rgba(0,0,0,0.35)'}),
        ]}>
        {profile.isLoading ? (
          <Loader size="lg" />
        ) : profile.isError || !profile.data ? (
          <Text>
            {profile.error instanceof Error
              ? profile.error.message
              : l`Could not load this profile.`}
          </Text>
        ) : (
          <ScrollView
            style={{flexShrink: 1}}
            contentContainerStyle={[a.gap_sm]}>
            {profile.data.banner ? (
              <Image
                source={{uri: profile.data.banner}}
                style={[a.rounded_md, {width: '100%', height: 90}]}
                contentFit="cover"
              />
            ) : null}
            <View style={[a.flex_row, a.align_center, a.gap_sm]}>
              <View
                style={[
                  a.rounded_full,
                  a.align_center,
                  a.justify_center,
                  {width: 48, height: 48, overflow: 'hidden'},
                  t.atoms.bg_contrast_25,
                ]}>
                {profile.data.avatar ? (
                  <Image
                    source={{uri: profile.data.avatar}}
                    style={{width: 48, height: 48}}
                  />
                ) : (
                  <Text style={[a.font_bold]}>
                    {(profile.data.displayName || profile.data.handle)
                      .slice(0, 1)
                      .toUpperCase()}
                  </Text>
                )}
              </View>
              <View style={[a.flex_1]}>
                <DecoratedName
                  did={profile.data.did}
                  style={[a.font_bold, a.text_lg]}>
                  {profile.data.displayName || profile.data.handle}
                </DecoratedName>
                <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                  @{profile.data.handle}
                </Text>
              </View>
              <Pressable accessibilityRole="button" onPress={onClose}>
                <Text style={[a.text_sm]}>✕</Text>
              </Pressable>
            </View>
            {profile.data.pronouns ? (
              <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                {profile.data.pronouns}
              </Text>
            ) : null}
            {profile.data.description ? (
              <Text>{profile.data.description}</Text>
            ) : null}
            {profile.data.presence?.status?.text ? (
              <Text style={[a.text_sm]}>
                {profile.data.presence.status.emoji ?? ''}{' '}
                {profile.data.presence.status.text}
              </Text>
            ) : null}
            {error ? <Admonition type="error">{error}</Admonition> : null}
            {own ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  onClose()
                  navigation.navigate('ColibriSettings', {
                    page: 'editProfile',
                  })
                }}
                style={[
                  a.p_sm,
                  a.rounded_md,
                  a.align_center,
                  t.atoms.bg_contrast_25,
                ]}>
                <Text style={[a.font_semi_bold]}>{l`Edit profile`}</Text>
              </Pressable>
            ) : (
              <View style={[a.flex_row, a.gap_sm]}>
                <Pressable
                  accessibilityRole="button"
                  disabled={pending}
                  onPress={() => void toggleMute()}
                  style={[
                    a.flex_1,
                    a.p_sm,
                    a.rounded_md,
                    a.align_center,
                    t.atoms.bg_contrast_25,
                  ]}>
                  <Text style={[a.text_sm, a.font_semi_bold]}>
                    {muted ? l`Unmute` : l`Mute`}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={pending}
                  onPress={() => void toggleBlock()}
                  style={[
                    a.flex_1,
                    a.p_sm,
                    a.rounded_md,
                    a.align_center,
                    t.atoms.bg_contrast_25,
                  ]}>
                  <Text style={[a.text_sm, a.font_semi_bold]}>
                    {blocked ? l`Unblock` : l`Block`}
                  </Text>
                </Pressable>
              </View>
            )}
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              {profile.data.did}
            </Text>
          </ScrollView>
        )}
      </View>
    </Portal>
  )
}
