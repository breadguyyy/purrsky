import {useState} from 'react'
import {View} from 'react-native'
import {spaceSkey} from '@colibri-social/lib'
import {
  AccountDeletion,
  type DeletionProgress,
} from '@colibri-social/sdk/account'
import {Trans, useLingui} from '@lingui/react/macro'
import {useQuery} from '@tanstack/react-query'

import {atoms as a} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {Bubble_Stroke2_Corner2_Rounded as ThreadIcon} from '#/components/icons/Bubble'
import {Hashtag_Stroke2_Corner0_Rounded as HashIcon} from '#/components/icons/Hashtag'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {DecoratedName} from '#/features/avatarDecorations'
import {confirmColibri} from '../../components/confirm'
import {
  EmptyRowText,
  PageHeader,
  RoundImage,
  Section,
  SettingsRow,
} from '../../components/SettingsKit'
import {type ColibriRuntime} from '../../runtime/createColibriRuntime'
import {useColibriRuntime} from '../../runtime/provider'
import {useColibriPreferencesActions} from '../../state/preferences'
import {
  useColibriCommunitiesQuery,
  useColibriPreferencesQuery,
  useColibriProfileQuery,
  useColibriSpaceLayoutQuery,
  useColibriThreadQuery,
} from '../../state/queries'

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export function BlockedUsersPage() {
  const {t: l} = useLingui()
  const preferences = useColibriPreferencesQuery()
  const actions = useColibriPreferencesActions()
  const [error, setError] = useState('')
  const prefs = preferences.data

  const run = (action: Promise<unknown>) => {
    setError('')
    void action.catch(err => setError(messageOf(err)))
  }

  return (
    <>
      <PageHeader
        title={l`Blocked & muted`}
        description={l`Only applies in Colibri. Your Bluesky blocks and mutes are separate.`}
      />
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {prefs ? (
        <>
          <Section title={l`Blocked accounts`} rows>
            {prefs.blocks.length ? (
              prefs.blocks.map(block => (
                <ActorRow
                  key={block.subject}
                  did={block.subject}
                  action={l`Unblock`}
                  onPress={() => run(actions.toggleBlock(prefs, block.subject))}
                />
              ))
            ) : (
              <EmptyRowText>{l`You haven’t blocked anyone.`}</EmptyRowText>
            )}
          </Section>
          <Section title={l`Muted`} rows>
            {prefs.mutes.length ? (
              prefs.mutes.map((mute, index) => {
                const key = `${mute.createdAt}:${index}`
                const onPress = () => run(actions.removeMute(prefs, mute))
                switch (mute.subject.kind) {
                  case 'actor':
                    return (
                      <ActorRow
                        key={key}
                        did={mute.subject.did}
                        action={l`Unmute`}
                        onPress={onPress}
                      />
                    )
                  case 'channel':
                    return (
                      <MutedChannelRow
                        key={key}
                        channel={mute.subject.channel}
                        onPress={onPress}
                      />
                    )
                  case 'thread':
                    return (
                      <MutedThreadRow
                        key={key}
                        thread={mute.subject.thread}
                        onPress={onPress}
                      />
                    )
                }
              })
            ) : (
              <EmptyRowText>{l`You haven’t muted anything.`}</EmptyRowText>
            )}
          </Section>
        </>
      ) : preferences.isError ? (
        <Admonition type="error">{l`Could not load preferences.`}</Admonition>
      ) : (
        <Loader size="lg" />
      )}
    </>
  )
}

function RowAction({label, onPress}: {label: string; onPress: () => void}) {
  return (
    <Button label={label} size="small" color="secondary" onPress={onPress}>
      <ButtonText>{label}</ButtonText>
    </Button>
  )
}

function ActorRow({
  did,
  action,
  onPress,
}: {
  did: string
  action: string
  onPress: () => void
}) {
  const profile = useColibriProfileQuery(did).data
  const name = profile?.displayName || profile?.handle || did
  return (
    <SettingsRow
      leading={<RoundImage uri={profile?.avatar} name={name} />}
      title={
        <DecoratedName
          did={did}
          numberOfLines={1}
          title={name}
          style={[a.text_md, a.font_medium]}>
          {name}
        </DecoratedName>
      }
      subtitle={profile ? `@${profile.handle}` : undefined}>
      <RowAction label={action} onPress={onPress} />
    </SettingsRow>
  )
}

function MutedChannelRow({
  channel,
  onPress,
}: {
  channel: string
  onPress: () => void
}) {
  const {t: l} = useLingui()
  const communities = useColibriCommunitiesQuery()
  const community = communities.data?.find(entry => channel.includes(entry.did))
  const layout = useColibriSpaceLayoutQuery(community?.did)
  const key = spaceSkey(channel)
  const view = layout.data?.channels.find(
    entry => spaceSkey(entry.space) === key,
  )
  return (
    <SettingsRow
      leading={<HashIcon width={20} />}
      title={view?.name ?? l`Muted channel`}
      subtitle={community?.name}>
      <RowAction label={l`Unmute`} onPress={onPress} />
    </SettingsRow>
  )
}

function MutedThreadRow({
  thread,
  onPress,
}: {
  thread: string
  onPress: () => void
}) {
  const {t: l} = useLingui()
  const view = useColibriThreadQuery(thread).data
  return (
    <SettingsRow
      leading={<ThreadIcon width={20} />}
      title={view?.name ?? l`Muted thread`}
      subtitle={l`Thread`}>
      <RowAction label={l`Unmute`} onPress={onPress} />
    </SettingsRow>
  )
}

function accountDeletion(runtime: ColibriRuntime) {
  return new AccountDeletion({
    transport: runtime.client.transport,
    records: runtime.client.records,
    space: runtime.preferencesSpace,
  })
}

export function DeleteAccountPage() {
  const {t: l} = useLingui()
  const {runtime} = useColibriRuntime()
  const [progress, setProgress] = useState<DeletionProgress | undefined>()
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const status = useQuery({
    queryKey: ['colibriDeletionStatus'],
    queryFn: async () => {
      if (!runtime) throw new Error('Colibri is not connected')
      return accountDeletion(runtime).status()
    },
    enabled: !!runtime,
  })
  const owned = status.data?.soleOwned ?? []

  const deleteData = async () => {
    if (!runtime || pending) return
    const confirmed = await confirmColibri(
      l`Delete Colibri data`,
      l`This removes your Colibri profile, preferences, and AppView data. Your atproto account and repositories are not touched.`,
      l`Delete`,
    )
    if (!confirmed) return
    setPending(true)
    setError('')
    setResult('')
    try {
      const outcome =
        await accountDeletion(runtime).deleteColibriData(setProgress)
      setResult(
        outcome.incomplete
          ? l`Some records could not be deleted. Try again.`
          : l`Colibri data deleted.`,
      )
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setPending(false)
      setProgress(undefined)
    }
  }

  return (
    <>
      <PageHeader
        title={l`Delete Colibri data`}
        description={l`Removes your Colibri profile and preferences, and has the Colibri server erase its copy of your data. Your Bluesky account isn’t touched.`}
      />
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {result ? <Admonition type="info">{result}</Admonition> : null}
      {owned.length ? (
        <Section
          title={l`Spaces only you own`}
          description={l`Transfer or delete these first. You can’t delete your data while you’re their only owner.`}
          rows>
          {owned.map(community => (
            <SettingsRow
              key={community.did}
              leading={<RoundImage uri={undefined} name={community.name} />}
              title={community.name}
            />
          ))}
        </Section>
      ) : null}
      <View style={[a.flex_row, a.align_center, a.gap_md]}>
        <Button
          label={l`Delete Colibri data`}
          size="small"
          color="negative"
          disabled={pending || status.isLoading || owned.length > 0}
          onPress={() => void deleteData()}>
          <ButtonIcon icon={pending ? Loader : TrashIcon} />
          <ButtonText>
            <Trans>Delete Colibri data</Trans>
          </ButtonText>
        </Button>
        {progress ? (
          <Text style={[a.flex_1, a.text_sm]}>
            {progress.step === 'server'
              ? l`Deleting the AppView copy…`
              : l`Deleting records ${progress.done}/${progress.total}…`}
          </Text>
        ) : null}
      </View>
    </>
  )
}
