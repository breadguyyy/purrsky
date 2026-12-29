import {useState} from 'react'
import {View} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import {Image} from 'expo-image'
import {AtUri} from '@atproto/syntax'
import {
  type EmojiCatalogView,
  type EmojiPackView,
  type EmojiView,
} from '@colibri-social/sdk/emoji'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {ChainLink_Stroke2_Corner0_Rounded as LinkIcon} from '#/components/icons/ChainLink'
import {EditBig_Stroke2_Corner2_Rounded as EditIcon} from '#/components/icons/EditBig'
import {EmojiSmile_Stroke2_Corner0_Rounded as EmojiIcon} from '#/components/icons/Emoji'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import * as InlineMenu from '#/components/InlineMenu'
import {Loader} from '#/components/Loader'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {colibriPackUrl} from '#/features/bluemoji/packs/url'
import {confirmColibri} from '../../components/confirm'
import {colibriBlobFromUri, pickColibriFile} from '../../components/filePicker'
import {HoverPressable} from '../../components/HoverPressable'
import {
  EmptyRowText,
  Field,
  PageHeader,
  Section,
  SettingsRow,
} from '../../components/SettingsKit'
import {useColibriRuntime} from '../../runtime/provider'
import {asColibriDid} from '../../state/ids'
import {colibriKeys} from '../../state/keys'
import {useColibriEmojiLibraryQuery} from '../../state/queries'

const EMOJI_NAME = /^[a-z0-9_]+$/

export function EmojiPacksPage() {
  const {t: l} = useLingui()
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  const library = useColibriEmojiLibraryQuery()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  /** Runs a change, then reloads the library. Resolves to whether it worked. */
  const change = async (run: () => Promise<unknown>) => {
    if (!runtime || pending) return false
    setPending(true)
    setError('')
    try {
      await run()
      await Promise.all([
        queryClient.invalidateQueries({queryKey: colibriKeys.emojiLibrary()}),
        queryClient.invalidateQueries({
          queryKey: colibriKeys.emojiCatalog(runtime.did),
        }),
      ])
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return false
    } finally {
      setPending(false)
    }
  }

  const unfollow = (rkey: string) =>
    change(async () => runtime?.client.emoji.unfollow({rkey}))

  return (
    <>
      <PageHeader
        title={l`Emoji packs`}
        description={l`Your own emoji work in every Space that allows emoji from elsewhere.`}
      />
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {library.data ? (
        <>
          <OwnEmoji
            own={library.data.own}
            pending={pending}
            change={change}
            setError={setError}
          />
          <OwnPacks own={library.data.own} pending={pending} change={change} />
          <Section title={l`Packs you follow`} rows>
            {library.data.follows.length ? (
              library.data.follows.map(follow => (
                <SettingsRow
                  key={follow.rkey}
                  leading={<PackCover emojis={follow.emojis} />}
                  title={
                    follow.pack?.name ??
                    follow.emojis[0]?.name ??
                    l`Unavailable pack`
                  }
                  subtitle={
                    follow.state === 'available'
                      ? plural(follow.emojis.length, {
                          one: '# emoji',
                          other: '# emoji',
                        })
                      : l`No longer available`
                  }>
                  <Button
                    label={l`Unfollow`}
                    size="small"
                    color="secondary"
                    disabled={pending}
                    onPress={() => void unfollow(follow.rkey)}>
                    <ButtonText>
                      <Trans>Unfollow</Trans>
                    </ButtonText>
                  </Button>
                </SettingsRow>
              ))
            ) : (
              <EmptyRowText>{l`You don’t follow any packs yet.`}</EmptyRowText>
            )}
          </Section>
        </>
      ) : library.isError ? (
        <Admonition type="error">{l`Could not load your emoji.`}</Admonition>
      ) : (
        <Loader size="lg" />
      )}
    </>
  )
}

type Change = (run: () => Promise<unknown>) => Promise<boolean>

function OwnEmoji({
  own,
  pending,
  change,
  setError,
}: {
  own: EmojiCatalogView
  pending: boolean
  change: Change
  setError: (error: string) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const [name, setName] = useState('')
  const [renaming, setRenaming] = useState<EmojiView | undefined>()

  const validName = () => {
    const next = name.trim().toLowerCase()
    if (EMOJI_NAME.test(next)) return next
    setError(l`Emoji names use lowercase letters, digits, and underscores.`)
    return undefined
  }

  const upload = async () => {
    const next = validName()
    if (!runtime || !next) return
    const picked = await pickColibriFile()
    if (!picked) return
    const uploaded = await change(async () =>
      runtime.client.emoji.upload({
        community: asColibriDid(runtime.did),
        name: next,
        file: await colibriBlobFromUri(picked.uri),
      }),
    )
    if (uploaded) {
      setName('')
      Toast.show(l`Emoji uploaded`)
    }
  }

  const rename = async () => {
    const next = validName()
    if (!runtime || !next || !renaming) return
    const renamed = await change(() =>
      runtime.client.emoji.rename({
        community: asColibriDid(runtime.did),
        emoji: renaming.id,
        name: next,
      }),
    )
    if (renamed) {
      setName('')
      setRenaming(undefined)
    }
  }

  const remove = async (emoji: EmojiView) => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Delete emoji`,
      l`Delete :${emoji.name}:?`,
      l`Delete`,
    )
    if (!confirmed) return
    await change(() =>
      runtime.client.emoji.delete({
        community: asColibriDid(runtime.did),
        emoji: emoji.id,
      }),
    )
  }

  return (
    <Section title={l`Your emoji`}>
      {own.emojis.length ? (
        <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
          {own.emojis.map(emoji => (
            <InlineMenu.Root key={emoji.id}>
              <InlineMenu.Trigger label={l`Options for :${emoji.name}:`}>
                {({props}) => (
                  <HoverPressable
                    {...props}
                    style={({hovered, pressed}) => [
                      a.align_center,
                      a.gap_xs,
                      a.p_sm,
                      a.rounded_sm,
                      a.transition_color,
                      {width: 88},
                      (hovered || pressed) && t.atoms.bg_contrast_50,
                    ]}>
                    <EmojiImage emoji={emoji} size={40} />
                    <Text
                      numberOfLines={1}
                      title={emoji.name}
                      style={[a.text_xs, t.atoms.text_contrast_medium]}>
                      {emoji.name}
                    </Text>
                  </HoverPressable>
                )}
              </InlineMenu.Trigger>
              <InlineMenu.Outer>
                <InlineMenu.Item
                  label={l`Rename`}
                  onPress={() => {
                    setRenaming(emoji)
                    setName(emoji.name)
                  }}>
                  <InlineMenu.ItemIcon icon={EditIcon} />
                  <InlineMenu.ItemText>{l`Rename`}</InlineMenu.ItemText>
                </InlineMenu.Item>
                <InlineMenu.Item
                  label={l`Delete`}
                  onPress={() => void remove(emoji)}>
                  <InlineMenu.ItemIcon icon={TrashIcon} />
                  <InlineMenu.ItemText>{l`Delete`}</InlineMenu.ItemText>
                </InlineMenu.Item>
              </InlineMenu.Outer>
            </InlineMenu.Root>
          ))}
        </View>
      ) : null}
      <Field
        label={renaming ? l`Rename :${renaming.name}:` : l`New emoji name`}
        value={name}
        onChangeText={setName}
        placeholder="party_parrot"
        hint={l`What people type between colons to use it. PNG, WebP or GIF, up to 128 KB.`}
      />
      <View style={[a.flex_row, a.justify_end, a.gap_sm]}>
        {renaming ? (
          <Button
            label={l`Cancel`}
            size="small"
            color="secondary"
            onPress={() => {
              setRenaming(undefined)
              setName('')
            }}>
            <ButtonText>
              <Trans>Cancel</Trans>
            </ButtonText>
          </Button>
        ) : null}
        <Button
          label={renaming ? l`Rename emoji` : l`Upload emoji`}
          size="small"
          color="primary"
          disabled={pending || !name.trim()}
          onPress={() => void (renaming ? rename() : upload())}>
          <ButtonIcon
            icon={pending ? Loader : renaming ? EditIcon : PlusIcon}
          />
          <ButtonText>{renaming ? l`Rename` : l`Upload emoji`}</ButtonText>
        </Button>
      </View>
    </Section>
  )
}

function OwnPacks({
  own,
  pending,
  change,
}: {
  own: EmojiCatalogView
  pending: boolean
  change: Change
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())

  const create = async () => {
    if (!runtime) return
    const created = await change(() =>
      runtime.client.emoji.createPack({
        community: asColibriDid(runtime.did),
        name: name.trim(),
        emojis: [...selected],
      }),
    )
    if (created) {
      setName('')
      setSelected(new Set())
      Toast.show(l`Pack created`)
    }
  }

  const remove = async (pack: EmojiPackView) => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Delete pack`,
      l`Delete ${pack.name}? The emoji in it stay.`,
      l`Delete`,
    )
    if (!confirmed) return
    await change(() =>
      runtime.client.emoji.deletePack({
        community: asColibriDid(runtime.did),
        pack: pack.id,
      }),
    )
  }

  const copyLink = async (pack: EmojiPackView) => {
    const {host, rkey} = new AtUri(pack.id)
    await Clipboard.setStringAsync(colibriPackUrl(host, rkey))
    Toast.show(l`Link copied`)
  }

  return (
    <>
      <Section
        title={l`Your packs`}
        description={l`Share a pack’s link so other people can follow it.`}
        rows>
        {own.packs.length ? (
          own.packs.map(pack => (
            <SettingsRow
              key={pack.id}
              leading={
                <PackCover
                  emojis={own.emojis.filter(emoji =>
                    pack.emojis.includes(emoji.id),
                  )}
                />
              }
              title={pack.name}
              subtitle={plural(pack.emojis.length, {
                one: '# emoji',
                other: '# emoji',
              })}>
              <Button
                label={l`Copy link to ${pack.name}`}
                size="small"
                color="secondary"
                shape="round"
                onPress={() => void copyLink(pack)}>
                <ButtonIcon icon={LinkIcon} />
              </Button>
              <Button
                label={l`Delete ${pack.name}`}
                size="small"
                color="secondary"
                shape="round"
                disabled={pending}
                onPress={() => void remove(pack)}>
                <ButtonIcon icon={TrashIcon} />
              </Button>
            </SettingsRow>
          ))
        ) : (
          <EmptyRowText>
            {own.emojis.length
              ? l`You haven’t made any packs yet.`
              : l`Upload an emoji first, then group them into packs here.`}
          </EmptyRowText>
        )}
      </Section>
      {own.emojis.length ? (
        <Section title={l`Create a pack`}>
          <Field label={l`Pack name`} value={name} onChangeText={setName} />
          <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
            {own.emojis.map(emoji => {
              const active = selected.has(emoji.id)
              return (
                <HoverPressable
                  key={emoji.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={emoji.name}
                  accessibilityHint=""
                  aria-checked={active}
                  onPress={() =>
                    setSelected(current => {
                      const next = new Set(current)
                      if (!next.delete(emoji.id)) next.add(emoji.id)
                      return next
                    })
                  }
                  style={({hovered, pressed}) => [
                    a.p_sm,
                    a.rounded_sm,
                    a.transition_color,
                    {
                      borderWidth: 2,
                      borderColor: active
                        ? t.palette.primary_500
                        : 'transparent',
                    },
                    (active || hovered || pressed) && t.atoms.bg_contrast_50,
                  ]}>
                  <EmojiImage emoji={emoji} size={32} />
                </HoverPressable>
              )
            })}
          </View>
          <View style={[a.flex_row, a.justify_end]}>
            <Button
              label={l`Create pack`}
              size="small"
              color="primary"
              disabled={pending || !name.trim()}
              onPress={() => void create()}>
              <ButtonText>
                <Trans>Create pack</Trans>
              </ButtonText>
            </Button>
          </View>
        </Section>
      ) : null}
    </>
  )
}

function EmojiImage({emoji, size}: {emoji: EmojiView; size: number}) {
  return (
    <Image
      source={{uri: emoji.image}}
      style={{width: size, height: size}}
      contentFit="contain"
      accessibilityIgnoresInvertColors
    />
  )
}

function PackCover({emojis}: {emojis: EmojiView[]}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.align_center,
        a.justify_center,
        a.rounded_sm,
        t.atoms.bg_contrast_50,
        {width: 40, height: 40},
      ]}>
      {emojis[0] ? (
        <EmojiImage emoji={emojis[0]} size={28} />
      ) : (
        <EmojiIcon width={20} style={t.atoms.text_contrast_medium} />
      )}
    </View>
  )
}
