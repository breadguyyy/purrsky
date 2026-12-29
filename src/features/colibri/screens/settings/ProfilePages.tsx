import {useState} from 'react'
import {COLLECTIONS} from '@colibri-social/lexicons'
import {type ProfileView} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQuery, useQueryClient} from '@tanstack/react-query'
import {countGraphemes} from 'unicode-segmenter/grapheme'

import {type NavigationProp} from '#/lib/routes/types'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import {Loader} from '#/components/Loader'
import * as Toast from '#/components/Toast'
import {colibriBlobFromUri, pickColibriFile} from '../../components/filePicker'
import {ProfileCard, type ProfileTheme} from '../../components/ProfileCard'
import {
  Field,
  PageHeader,
  SaveButton,
  Section,
  SwatchRow,
  ToggleRow,
} from '../../components/SettingsKit'
import {StatusForm} from '../../components/StatusForm'
import {useColibriRuntime} from '../../runtime/provider'
import {colibriKeys} from '../../state/keys'
import {useColibriViewerQuery} from '../../state/queries'

const profileRecordKey = ['colibriProfileRecord']

type ProfileRecord = {
  displayName?: string
  description?: string
  pronouns?: string
  syncBluesky?: boolean
  preferredBadge?: string
  theme?: ProfileTheme
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function ProfileLoadError({error}: {error: unknown}) {
  const {t: l} = useLingui()
  return (
    <Admonition type="error">
      {error instanceof Error ? error.message : l`Could not load your profile.`}
    </Admonition>
  )
}

export function ProfilePage() {
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const viewer = useColibriViewerQuery()

  if (!viewer.data) {
    return viewer.isLoading ? (
      <Loader size="lg" />
    ) : (
      <ProfileLoadError error={viewer.error} />
    )
  }
  const profile = viewer.data

  return (
    <>
      <PageHeader
        title={l`Profile`}
        description={l`How you appear to other people in Colibri Spaces.`}
      />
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
          onPress={() =>
            navigation.navigate('ColibriSettings', {page: 'editProfile'})
          }>
          <ButtonText>
            <Trans>Edit profile</Trans>
          </ButtonText>
        </Button>
      </ProfileCard>
      <Section title={l`Status`}>
        <StatusForm key={profile.did} profile={profile} />
      </Section>
    </>
  )
}

export function EditProfilePage() {
  const {t: l} = useLingui()
  const {runtime} = useColibriRuntime()
  const viewer = useColibriViewerQuery()
  const record = useQuery({
    queryKey: profileRecordKey,
    queryFn: async () => {
      const found = await runtime?.client.records.repo.get(
        COLLECTIONS.profile,
        'self',
      )
      return (found?.value ?? {}) satisfies ProfileRecord
    },
    enabled: !!runtime,
  })

  return (
    <>
      <PageHeader
        title={l`Edit profile`}
        description={l`Your Colibri profile is separate from your Bluesky one.`}
      />
      {viewer.data && record.data ? (
        <EditProfileForm
          key={viewer.data.did}
          profile={viewer.data}
          record={record.data}
        />
      ) : viewer.isError || record.isError ? (
        <ProfileLoadError error={viewer.error ?? record.error} />
      ) : (
        <Loader size="lg" />
      )}
    </>
  )
}

function EditProfileForm({
  profile,
  record,
}: {
  profile: ProfileView
  record: ProfileRecord
}) {
  const {t: l} = useLingui()
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  const [displayName, setDisplayName] = useState(
    record.displayName ?? profile.displayName,
  )
  const [description, setDescription] = useState(
    record.description ?? profile.description ?? '',
  )
  const [pronouns, setPronouns] = useState(
    record.pronouns ?? profile.pronouns ?? '',
  )
  const [syncBluesky, setSyncBluesky] = useState(Boolean(record.syncBluesky))
  const [preferredBadge, setPreferredBadge] = useState(
    record.preferredBadge ?? '',
  )
  const [theme, setTheme] = useState<ProfileTheme>(record.theme ?? {})
  const [images, setImages] = useState<
    Partial<
      Record<'avatar' | 'banner', {uri: string; blob: Record<string, unknown>}>
    >
  >({})
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const pickImage = async (kind: 'avatar' | 'banner') => {
    if (!runtime) return
    const picked = await pickColibriFile()
    if (!picked) return
    setPending(true)
    setError('')
    try {
      const file = await colibriBlobFromUri(picked.uri)
      const blob = await runtime.client.records.repo.upload(file)
      setImages(current => ({...current, [kind]: {uri: picked.uri, blob}}))
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setPending(false)
    }
  }

  const save = async () => {
    if (!runtime || pending) return
    const tooLong = (value: string, graphemes: number) =>
      countGraphemes(value) > graphemes || value.length > graphemes * 10
    if (tooLong(displayName, 64)) {
      setError(l`Display name is too long.`)
      return
    }
    if (tooLong(description, 256)) {
      setError(l`Bio is too long.`)
      return
    }
    if (tooLong(pronouns, 64)) {
      setError(l`Pronouns are too long.`)
      return
    }
    setPending(true)
    setError('')
    try {
      await runtime.profile.put({
        ...record,
        displayName,
        description,
        pronouns,
        syncBluesky,
        preferredBadge: preferredBadge || undefined,
        theme: Object.keys(theme).some(key => key !== '$type')
          ? theme
          : undefined,
        ...(images.avatar ? {avatar: images.avatar.blob} : {}),
        ...(images.banner ? {banner: images.banner.blob} : {}),
      })
      await Promise.all([
        queryClient.invalidateQueries({queryKey: colibriKeys.viewer()}),
        queryClient.invalidateQueries({
          queryKey: colibriKeys.profile(runtime.did),
        }),
        queryClient.invalidateQueries({queryKey: profileRecordKey}),
      ])
      Toast.show(l`Profile saved`)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setPending(false)
    }
  }

  function updateTheme<K extends keyof ProfileTheme>(
    key: K,
    value: ProfileTheme[K],
  ) {
    setTheme(current => {
      const next = {...current}
      if (value === undefined) delete next[key]
      else next[key] = value
      return next
    })
  }

  return (
    <>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      <ProfileCard
        did={profile.did}
        handle={profile.handle}
        displayName={displayName}
        description={description}
        pronouns={pronouns}
        avatar={images.avatar?.uri ?? profile.avatar}
        banner={images.banner?.uri ?? profile.banner}
        theme={theme}
        onPickAvatar={syncBluesky ? undefined : () => void pickImage('avatar')}
        onPickBanner={syncBluesky ? undefined : () => void pickImage('banner')}
      />
      <Section title={l`About you`}>
        <ToggleRow
          label={l`Use my Bluesky profile`}
          description={l`Takes your name, bio, avatar and banner from Bluesky.`}
          value={syncBluesky}
          onValueChange={setSyncBluesky}
        />
        <Field
          label={l`Display name`}
          value={displayName}
          onChangeText={setDisplayName}
          disabled={syncBluesky}
        />
        <Field
          label={l`Bio`}
          value={description}
          onChangeText={setDescription}
          multiline
          disabled={syncBluesky}
        />
        <Field
          label={l`Pronouns`}
          value={pronouns}
          onChangeText={setPronouns}
        />
        <Field
          label={l`Preferred badge`}
          value={preferredBadge}
          onChangeText={setPreferredBadge}
          hint={l`The label of the badge to show. Leave it empty to show your highest one.`}
        />
      </Section>
      <Section
        title={l`Colors`}
        description={l`These only show in Colibri apps that support profile themes.`}>
        <SwatchRow
          testID="colibriAccent"
          label={l`Accent`}
          fieldLabels={[l`Accent color`]}
          value={theme.accentColor ? [theme.accentColor] : undefined}
          options={[
            {colors: ['#5865f2'], label: l`Indigo`},
            {colors: ['#ec4899'], label: l`Pink`},
            {colors: ['#22c55e'], label: l`Green`},
            {colors: ['#f59e0b'], label: l`Amber`},
            {colors: ['#06b6d4'], label: l`Cyan`},
          ]}
          onChange={colors => updateTheme('accentColor', colors?.[0])}
        />
        <SwatchRow
          testID="colibriGradient"
          label={l`Gradient`}
          fieldLabels={[l`Gradient start color`, l`Gradient end color`]}
          value={
            theme.gradient
              ? [
                  theme.gradient.primary ?? '#5865f2',
                  theme.gradient.secondary ?? '#ec4899',
                ]
              : undefined
          }
          options={[
            {colors: ['#5865f2', '#ec4899'], label: l`Indigo and pink`},
            {colors: ['#22c55e', '#06b6d4'], label: l`Green and cyan`},
            {colors: ['#f59e0b', '#ef4444'], label: l`Amber and red`},
            {colors: ['#8b5cf6', '#22c55e'], label: l`Violet and green`},
          ]}
          onChange={colors =>
            updateTheme(
              'gradient',
              colors && {
                primary: colors[0],
                secondary: colors[1],
              },
            )
          }
        />
        <SwatchRow
          testID="colibriBanner"
          label={l`Banner color without an image`}
          fieldLabels={[l`Banner color`]}
          value={theme.bannerColor ? [theme.bannerColor] : undefined}
          options={[
            {colors: ['#1f2937'], label: l`Slate`},
            {colors: ['#3b0760'], label: l`Purple`},
            {colors: ['#064e3b'], label: l`Dark green`},
            {colors: ['#7f1d1d'], label: l`Dark red`},
          ]}
          onChange={colors => updateTheme('bannerColor', colors?.[0])}
        />
      </Section>
      <SaveButton
        label={l`Save profile`}
        pending={pending}
        onPress={() => void save()}
      />
    </>
  )
}
