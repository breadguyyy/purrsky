import {useEffect, useState} from 'react'
import {ScrollView, TextInput, View} from 'react-native'
import {ColibriError} from '@colibri-social/lib'
import {type InvitePreview, type InviteRef} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
  type NavigationProp,
} from '#/lib/routes/types'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {accentForeground} from '#/features/themes/accentForeground'
import {HoverPressable as Pressable} from '../components/HoverPressable'
import {ColibriAuthGate, useColibriRuntime} from '../runtime/provider'
import {colibriKeys} from '../state/keys'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ColibriInvite'>

export function ColibriInviteScreen({route}: Props) {
  const did =
    route.params.did && route.params.did !== 'undefined'
      ? route.params.did
      : undefined
  return (
    <ColibriAuthGate>
      <InviteForm initialCode={route.params.code} initialDid={did} />
    </ColibriAuthGate>
  )
}

function InviteForm({
  initialCode,
  initialDid,
}: {
  initialCode: string
  initialDid?: string
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const [input, setInput] = useState(
    initialDid ? `${initialDid}/${initialCode}` : initialCode,
  )
  const [preview, setPreview] = useState<InvitePreview | undefined>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  const ref: InviteRef | string | undefined = input.trim()
    ? initialDid && input === `${initialDid}/${initialCode}`
      ? {code: initialCode, community: initialDid}
      : input.trim()
    : undefined

  useEffect(() => {
    if (!runtime || !ref) return
    let active = true
    setPending(true)
    setError('')
    void runtime.client
      .previewInvite(ref)
      .then(result => {
        if (active) setPreview(result)
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (active) setPending(false)
      })
    return () => {
      active = false
    }
  }, [runtime, initialCode, initialDid, input])

  const join = async () => {
    if (!runtime || !ref || pending) return
    setPending(true)
    setError('')
    try {
      const result = await runtime.client.join(ref)
      setStatus(result.status)
      await queryClient.invalidateQueries({queryKey: colibriKeys.communities()})
      navigation.navigate('ColibriSpace', {space: result.space.did})
    } catch (err) {
      if (err instanceof ColibriError) {
        if (err.code === 'AlreadyMember') {
          setStatus('joined')
          if (preview) {
            navigation.navigate('ColibriSpace', {
              space: preview.community.did,
            })
          }
          return
        }
        if (err.code === 'Banned') {
          setError(l`You are banned from this Space.`)
          return
        }
        if (
          err.code === 'CommunityNotFound' ||
          err.code === 'InvitationNotFound'
        ) {
          setError(l`That invite is invalid or has been revoked.`)
          return
        }
      }
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <ScrollView
      style={[a.flex_1, t.atoms.bg]}
      contentContainerStyle={[
        a.p_lg,
        a.gap_md,
        {maxWidth: 560, width: '100%', alignSelf: 'center'},
      ]}>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Join a Space</Trans>
      </Text>
      <TextInput
        accessibilityLabel="Text input field"
        accessibilityHint=""
        value={input}
        onChangeText={value => {
          setInput(value)
          setPreview(undefined)
          setStatus('')
        }}
        placeholder={l`Invite code or link`}
        placeholderTextColor={t.atoms.text_contrast_medium.color}
        style={[a.p_md, a.rounded_md, t.atoms.bg_contrast_25, t.atoms.text]}
      />
      {pending ? <Loader size="lg" /> : null}
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {preview ? (
        <View style={[a.p_lg, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
          <Text style={[a.text_xl, a.font_semi_bold]}>
            {preview.community.name}
          </Text>
          {preview.community.description ? (
            <Text>{preview.community.description}</Text>
          ) : null}
          <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
            {preview.community.requiresApprovalToJoin
              ? l`This Space reviews join requests.`
              : l`You can join immediately.`}
          </Text>
          {status === 'pending' ? (
            <Admonition type="info">
              <Trans>Your request to join is waiting for approval.</Trans>
            </Admonition>
          ) : null}
          <View style={[a.flex_row, a.gap_md]}>
            <Pressable
              accessibilityRole="button"
              disabled={pending}
              onPress={() => void join()}
              style={[
                a.flex_1,
                a.p_md,
                a.rounded_md,
                a.align_center,
                {backgroundColor: t.palette.primary_500},
              ]}>
              <Text
                style={[
                  a.font_semi_bold,
                  {color: accentForeground(t, t.palette.primary_500)},
                ]}>
                {preview.community.requiresApprovalToJoin ? (
                  <Trans>Request to join</Trans>
                ) : (
                  <Trans>Join Space</Trans>
                )}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.goBack()}
              style={[
                a.flex_1,
                a.p_md,
                a.rounded_md,
                a.align_center,
                t.atoms.bg_contrast_25,
              ]}>
              <Text style={[a.font_semi_bold]}>
                <Trans>Decline</Trans>
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </ScrollView>
  )
}
