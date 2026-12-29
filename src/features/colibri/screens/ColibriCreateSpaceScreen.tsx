import {useState} from 'react'
import {ScrollView, TextInput, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {accentForeground} from '#/features/themes/accentForeground'
import {colibriBlobFromUri, pickColibriFile} from '../components/filePicker'
import {HoverPressable as Pressable} from '../components/HoverPressable'
import {ColibriAuthGate, useColibriRuntime} from '../runtime/provider'
import {asColibriDid} from '../state/ids'
import {colibriKeys} from '../state/keys'

export function ColibriCreateSpaceScreen() {
  return (
    <ColibriAuthGate>
      <CreateSpaceForm />
    </ColibriAuthGate>
  )
}

function CreateSpaceForm() {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [requiresApproval, setRequiresApproval] = useState(false)
  const [picture, setPicture] = useState<
    {uri: string; name: string} | undefined
  >()
  const [banner, setBanner] = useState<
    {uri: string; name: string} | undefined
  >()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const pick = async (kind: 'picture' | 'banner') => {
    const picked = await pickColibriFile()
    if (!picked) return
    if (kind === 'picture') setPicture({uri: picked.uri, name: picked.name})
    else setBanner({uri: picked.uri, name: picked.name})
  }

  const create = async () => {
    if (!runtime || pending) return
    if (!name.trim()) {
      setError(l`A Space needs a name.`)
      return
    }
    setPending(true)
    setError('')
    setNotice('')
    try {
      const community = await runtime.client.spaces.communities.create({
        name: name.trim(),
        description: description.trim() || undefined,
        requiresApprovalToJoin: requiresApproval,
      })
      const failures: string[] = []
      for (const [kind, picked] of [
        ['picture', picture],
        ['banner', banner],
      ] as const) {
        if (!picked) continue
        try {
          const blob = await colibriBlobFromUri(picked.uri)
          await runtime.client.spaces.communities.putImage({
            community: asColibriDid(community.did),
            kind,
            file: blob,
          })
        } catch (uploadError) {
          failures.push(
            `${kind}: ${uploadError instanceof Error ? uploadError.message : String(uploadError)}`,
          )
        }
      }
      await queryClient.invalidateQueries({queryKey: colibriKeys.communities()})
      if (failures.length) {
        setNotice(
          l`Space created, but some images could not be uploaded: ${failures.join('; ')}`,
        )
      }
      navigation.navigate('ColibriSpace', {space: community.did})
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : String(createError),
      )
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
        {maxWidth: 640, width: '100%', alignSelf: 'center'},
      ]}>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Create a Space</Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {notice ? <Admonition type="warning">{notice}</Admonition> : null}
      <Text style={[a.font_semi_bold]}>
        <Trans>Name</Trans>
      </Text>
      <TextInput
        accessibilityLabel="Text input field"
        accessibilityHint=""
        value={name}
        onChangeText={setName}
        placeholder={l`Space name`}
        placeholderTextColor={t.atoms.text_contrast_medium.color}
        style={[a.p_md, a.rounded_md, t.atoms.bg_contrast_25, t.atoms.text]}
      />
      <Text style={[a.font_semi_bold]}>
        <Trans>Description</Trans>
      </Text>
      <TextInput
        accessibilityLabel="Text input field"
        accessibilityHint=""
        value={description}
        onChangeText={setDescription}
        multiline
        placeholder={l`What is this Space about?`}
        placeholderTextColor={t.atoms.text_contrast_medium.color}
        style={[
          a.p_md,
          a.rounded_md,
          t.atoms.bg_contrast_25,
          t.atoms.text,
          {minHeight: 96},
        ]}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => setRequiresApproval(value => !value)}
        style={[a.flex_row, a.align_center, a.gap_sm]}>
        <View
          style={[
            a.rounded_sm,
            {
              width: 22,
              height: 22,
              borderWidth: 2,
              borderColor: t.atoms.text.color,
            },
            requiresApproval && {backgroundColor: t.palette.primary_500},
          ]}
        />
        <Text>
          <Trans>Require approval to join</Trans>
        </Text>
      </Pressable>
      <View style={[a.flex_row, a.gap_md]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void pick('picture')}
          style={[a.flex_1, a.p_md, a.rounded_md, t.atoms.bg_contrast_25]}>
          <Text
            numberOfLines={1}
            title={picture ? picture.name : l`Choose picture`}>
            {picture ? picture.name : l`Choose picture`}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => void pick('banner')}
          style={[a.flex_1, a.p_md, a.rounded_md, t.atoms.bg_contrast_25]}>
          <Text
            numberOfLines={1}
            title={banner ? banner.name : l`Choose banner`}>
            {banner ? banner.name : l`Choose banner`}
          </Text>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={pending}
        onPress={() => void create()}
        style={[
          a.p_md,
          a.rounded_md,
          a.align_center,
          {backgroundColor: t.palette.primary_500, opacity: pending ? 0.6 : 1},
        ]}>
        {pending ? (
          <Loader size="sm" />
        ) : (
          <Text
            style={[
              a.font_semi_bold,
              {color: accentForeground(t, t.palette.primary_500)},
            ]}>
            <Trans>Create Space</Trans>
          </Text>
        )}
      </Pressable>
    </ScrollView>
  )
}
