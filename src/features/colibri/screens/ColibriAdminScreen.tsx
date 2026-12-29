import {useState} from 'react'
import {Linking, TextInput, View} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import {Image} from 'expo-image'
import {AtUri} from '@atproto/syntax'
import {CHANNEL_PERMISSIONS, PERMISSIONS} from '@colibri-social/lexicons'
import {colibri} from '@colibri-social/lib'
import {
  type InvitationView,
  type PermissionOverride,
  type RoleView,
} from '@colibri-social/sdk'
import {
  transferOwnership,
  TransferOwnershipError,
} from '@colibri-social/sdk/account'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQuery, useQueryClient} from '@tanstack/react-query'

import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
  type NavigationProp,
} from '#/lib/routes/types'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {BulletList_Stroke2_Corner0_Rounded as ListIcon} from '#/components/icons/BulletList'
import {ChainLink_Stroke2_Corner0_Rounded as LinkIcon} from '#/components/icons/ChainLink'
import {CircleInfo_Stroke2_Corner0_Rounded as OverviewIcon} from '#/components/icons/Circle'
import {EditBig_Stroke2_Corner2_Rounded as EditIcon} from '#/components/icons/EditBig'
import {EmojiSmile_Stroke2_Corner0_Rounded as EmojiIcon} from '#/components/icons/Emoji'
import {Earth_Stroke2_Corner0_Rounded as BridgeIcon} from '#/components/icons/Globe'
import {Group3_Stroke2_Corner0_Rounded as GroupIcon} from '#/components/icons/Group'
import {Hashtag_Stroke2_Corner0_Rounded as HashIcon} from '#/components/icons/Hashtag'
import {Message_Stroke2_Corner0_Rounded as MessageIcon} from '#/components/icons/Message'
import {Shield_Stroke2_Corner0_Rounded as ShieldIcon} from '#/components/icons/Shield'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {DecoratedName} from '#/features/avatarDecorations'
import {colibriPackUrl} from '#/features/bluemoji/packs/url'
import {accentForeground} from '#/features/themes/accentForeground'
import {confirmColibri} from '../components/confirm'
import {colibriBlobFromUri, pickColibriFile} from '../components/filePicker'
import {HoverPressable as Pressable} from '../components/HoverPressable'
import {MembersPanel} from '../components/MembersPanel'
import {
  type ProfileAnchor,
  profileAnchorFromEvent,
} from '../components/profileAnchor'
import {ProfileSheet} from '../components/ProfileSheet'
import {
  ChoiceRow,
  Field,
  type SettingsNavGroup,
  SettingsShell,
  ToggleRow,
} from '../components/SettingsKit'
import {ColibriAuthGate, useColibriRuntime} from '../runtime/provider'
import {asColibriDid, asColibriSpaceRef} from '../state/ids'
import {colibriKeys} from '../state/keys'
import {
  type ColibriSpaceLayout,
  useColibriApplicationsQuery,
  useColibriBridgesQuery,
  useColibriEmojiCatalogQuery,
  useColibriInvitesQuery,
  useColibriModerationLogQuery,
  useColibriSpaceLayoutQuery,
} from '../state/queries'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ColibriAdmin'>

type AdminPage =
  | 'overview'
  | 'profile'
  | 'invites'
  | 'roles'
  | 'members'
  | 'messages'
  | 'emoji'
  | 'bridges'
  | 'channels'
  | 'moderation'

/** A page opens for anyone who holds one of its permissions. */
const PAGE_PERMISSIONS: Record<AdminPage, string[]> = {
  overview: [],
  profile: ['community.manage'],
  invites: ['invitation.create', 'invitation.delete'],
  roles: ['role.manage'],
  members: [
    'approval.manage',
    'member.kick',
    'member.ban',
    'member.unban',
    'role.manage',
  ],
  messages: ['community.manage'],
  emoji: ['community.manage'],
  bridges: ['community.manage'],
  channels: [
    'channel.create',
    'channel.update',
    'channel.delete',
    'category.create',
    'category.update',
    'category.delete',
  ],
  moderation: ['moderation.viewLog'],
}

export function ColibriAdminScreen({route}: Props) {
  return (
    <ColibriAuthGate>
      <AdminShell
        space={route.params.space}
        page={(route.params.page as AdminPage) ?? 'overview'}
      />
    </ColibriAuthGate>
  )
}

function AdminShell({space, page}: {space: string; page: AdminPage}) {
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const layout = useColibriSpaceLayoutQuery(space)
  const [profileTarget, setProfileTarget] = useState<
    {did: string; anchor?: ProfileAnchor} | undefined
  >()
  const selected = Object.hasOwn(PAGE_PERMISSIONS, page) ? page : 'overview'

  if (layout.isLoading) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }
  if (layout.isError || !layout.data) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl]}>
        <Text>
          {layout.error instanceof Error
            ? layout.error.message
            : l`Could not load this Space.`}
        </Text>
      </View>
    )
  }

  const viewer = layout.data.community.viewer
  const can = (permission: string) =>
    !!viewer.isOwner || (viewer.permissions ?? []).includes(permission)
  const canOpen = (key: AdminPage) =>
    !PAGE_PERMISSIONS[key].length || PAGE_PERMISSIONS[key].some(can)
  const allowed = canOpen(selected)
  const groups = (
    [
      {
        key: 'space',
        label: l`Space`,
        items: [
          {key: 'overview', label: l`Overview`, icon: OverviewIcon},
          {key: 'profile', label: l`Space profile`, icon: EditIcon},
          {key: 'channels', label: l`Channels`, icon: HashIcon},
          {key: 'messages', label: l`Messages`, icon: MessageIcon},
          {key: 'emoji', label: l`Emoji`, icon: EmojiIcon},
          {key: 'bridges', label: l`Bridges`, icon: BridgeIcon},
        ],
      },
      {
        key: 'people',
        label: l`People`,
        items: [
          {key: 'members', label: l`Members`, icon: GroupIcon},
          {key: 'roles', label: l`Roles`, icon: ShieldIcon},
          {key: 'invites', label: l`Invites`, icon: LinkIcon},
          {key: 'moderation', label: l`Moderation log`, icon: ListIcon},
        ],
      },
    ] satisfies SettingsNavGroup<AdminPage>[]
  )
    .map(group => ({
      ...group,
      items: group.items.filter(item => canOpen(item.key)),
    }))
    .filter(group => group.items.length)

  return (
    <>
      <SettingsShell<AdminPage>
        title={l`Manage Space`}
        navTitle={layout.data.community.name}
        groups={groups}
        selected={selected}
        onSelect={key =>
          navigation.navigate('ColibriAdmin', {space, page: key})
        }>
        {!allowed ? (
          <Admonition type="warning">
            <Trans>You do not have permission to manage this section.</Trans>
          </Admonition>
        ) : selected === 'overview' ? (
          <OverviewPage space={space} layout={layout.data} can={can} />
        ) : selected === 'profile' ? (
          <ProfileAdminPage space={space} layout={layout.data} />
        ) : selected === 'invites' ? (
          <InvitesPage space={space} can={can} />
        ) : selected === 'roles' ? (
          <RolesPage space={space} layout={layout.data} />
        ) : selected === 'members' ? (
          <MembersAdminPage
            space={space}
            layout={layout.data}
            onOpenProfile={(did, anchor) => setProfileTarget({did, anchor})}
          />
        ) : selected === 'messages' ? (
          <MessagesAdminPage space={space} layout={layout.data} />
        ) : selected === 'emoji' ? (
          <EmojiAdminPage space={space} />
        ) : selected === 'bridges' ? (
          <BridgesPage space={space} />
        ) : selected === 'channels' ? (
          <ChannelsPage space={space} layout={layout.data} />
        ) : (
          <ModerationLogPage space={space} />
        )}
      </SettingsShell>
      {profileTarget ? (
        <ProfileSheet
          did={profileTarget.did}
          anchor={profileTarget.anchor}
          onClose={() => setProfileTarget(undefined)}
        />
      ) : null}
    </>
  )
}

function useAdminRefresh(space: string) {
  const queryClient = useQueryClient()
  return async () => {
    await queryClient.invalidateQueries({
      queryKey: colibriKeys.spaceLayout(space),
    })
    await queryClient.invalidateQueries({queryKey: colibriKeys.communities()})
  }
}

function OverviewPage({
  space,
  layout,
  can,
}: {
  space: string
  layout: ColibriSpaceLayout
  can: (permission: string) => boolean
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const {runtime} = useColibriRuntime()
  const refresh = useAdminRefresh(space)
  const [target, setTarget] = useState('')
  const [hostingInput, setHostingInput] = useState('')
  const [authorizeUrl, setAuthorizeUrl] = useState('')
  const [authRequest, setAuthRequest] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState(false)

  const hosting = useQuery({
    queryKey: ['colibriHosting', space],
    queryFn: async () => {
      if (!runtime) throw new Error('Colibri is not connected')
      return runtime.client.transport.query(colibri.community.getHosting.main, {
        params: {community: space},
      })
    },
    enabled: !!runtime && !!layout.community.viewer.isOwner,
  })

  const remove = async () => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Delete Space`,
      l`Delete ${layout.community.name} and everything in it? This cannot be undone.`,
      l`Delete`,
    )
    if (!confirmed) return
    try {
      await runtime.client.spaces.communities.delete({
        community: asColibriDid(space),
      })
      await runtime.federation.forget(space)
      await refresh()
      navigation.navigate('ColibriHome', undefined)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const transfer = async () => {
    if (!runtime || !target.trim()) return
    setPending(true)
    setError('')
    try {
      await transferOwnership(runtime.client.transport, {
        community: asColibriDid(space),
        subject: asColibriDid(target.trim()),
      })
      setNotice(l`Ownership transferred.`)
      await refresh()
    } catch (err) {
      setError(
        err instanceof TransferOwnershipError
          ? err.code
          : err instanceof Error
            ? err.message
            : String(err),
      )
    } finally {
      setPending(false)
    }
  }

  const reconnectHost = async () => {
    if (!runtime) return
    setError('')
    try {
      const result = await runtime.client.transport.procedure(
        colibri.community.authorizeHost.main,
        {
          body: {
            identifier: runtime.account.handle,
            intent: 'reconnect',
            community: space,
          },
        },
      )
      setAuthorizeUrl(result.authorizeUrl)
      setAuthRequest(result.request)
      await Linking.openURL(result.authorizeUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const checkHostAuth = async () => {
    if (!runtime || !authRequest) return
    try {
      const result = await runtime.client.transport.query(
        colibri.community.getHostAuthorization.main,
        {params: {request: authRequest}},
      )
      setNotice(l`Host sign-in status: ${result.status}`)
      if (result.status === 'done') void hosting.refetch()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const setRateLimit = async () => {
    if (!runtime || !hostingInput.trim()) return
    try {
      await runtime.client.transport.procedure(
        colibri.community.setHostRateLimitKey.main,
        {body: {community: space, key: hostingInput.trim()}},
      )
      setHostingInput('')
      setNotice(l`Rate limit key saved.`)
      void hosting.refetch()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const deleteRateLimit = async () => {
    if (!runtime) return
    try {
      await runtime.client.transport.procedure(
        colibri.community.deleteHostRateLimitKey.main,
        {body: {community: space}},
      )
      setNotice(l`Rate limit key removed.`)
      void hosting.refetch()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Overview</Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {notice ? <Admonition type="info">{notice}</Admonition> : null}
      <View style={[a.p_md, a.rounded_md, a.gap_xs, t.atoms.bg_contrast_25]}>
        <Text style={[a.font_semi_bold]}>{layout.community.name}</Text>
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          @{layout.community.handle} · {layout.community.did}
        </Text>
        <Text style={[a.text_sm]}>
          {l`${layout.members.length} members · ${layout.channels.length} channels`}
        </Text>
      </View>
      {can('community.delete') ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void remove()}
          style={[
            a.p_md,
            a.rounded_md,
            a.align_center,
            {backgroundColor: t.palette.negative_500},
          ]}>
          <Text style={[a.font_semi_bold, {color: t.palette.white}]}>
            <Trans>Delete Space</Trans>
          </Text>
        </Pressable>
      ) : null}
      {layout.community.viewer.isOwner ? (
        <>
          <View
            style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
            <Text style={[a.font_semi_bold]}>
              <Trans>Transfer ownership</Trans>
            </Text>
            <TextInput
              accessibilityLabel="Text input field"
              accessibilityHint=""
              value={target}
              onChangeText={setTarget}
              placeholder={l`New owner DID`}
              placeholderTextColor={t.atoms.text_contrast_medium.color}
              style={[
                a.p_sm,
                a.rounded_sm,
                t.atoms.bg_contrast_50,
                t.atoms.text,
              ]}
            />
            <Pressable
              accessibilityRole="button"
              disabled={pending}
              onPress={() => void transfer()}
              style={[
                a.p_sm,
                a.rounded_sm,
                a.align_center,
                t.atoms.bg_contrast_50,
              ]}>
              <Text style={[a.text_sm, a.font_semi_bold]}>
                <Trans>Transfer ownership</Trans>
              </Text>
            </Pressable>
          </View>
          <View
            style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
            <Text style={[a.font_semi_bold]}>
              <Trans>Hosting</Trans>
            </Text>
            {hosting.isLoading ? <Loader size="sm" /> : null}
            {hosting.data?.hosting ? (
              <>
                <Text style={[a.text_sm]}>
                  {l`Kind: ${hosting.data.hosting.kind}`}
                </Text>
                <Text style={[a.text_sm]}>
                  {l`Account: ${hosting.data.hosting.account}`}
                </Text>
                <Text style={[a.text_sm]}>
                  {l`Server: ${hosting.data.hosting.server}`}
                </Text>
                {hosting.data.hosting.needsSignIn ? (
                  <Text style={[a.text_sm, {color: t.palette.negative_500}]}>
                    <Trans>The AppView needs the owner to sign in again.</Trans>
                  </Text>
                ) : null}
              </>
            ) : null}
            <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => void reconnectHost()}
                style={[
                  a.px_sm,
                  a.py_xs,
                  a.rounded_sm,
                  t.atoms.bg_contrast_50,
                ]}>
                <Text style={[a.text_xs]}>
                  <Trans>Reconnect host</Trans>
                </Text>
              </Pressable>
              {authRequest ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void checkHostAuth()}
                  style={[
                    a.px_sm,
                    a.py_xs,
                    a.rounded_sm,
                    t.atoms.bg_contrast_50,
                  ]}>
                  <Text style={[a.text_xs]}>
                    <Trans>Check sign-in status</Trans>
                  </Text>
                </Pressable>
              ) : null}
              {authorizeUrl ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void Linking.openURL(authorizeUrl)}
                  style={[
                    a.px_sm,
                    a.py_xs,
                    a.rounded_sm,
                    t.atoms.bg_contrast_50,
                  ]}>
                  <Text style={[a.text_xs]}>
                    <Trans>Open sign-in page</Trans>
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <TextInput
              accessibilityLabel="Text input field"
              accessibilityHint=""
              value={hostingInput}
              onChangeText={setHostingInput}
              placeholder={l`Rate limit bypass key`}
              placeholderTextColor={t.atoms.text_contrast_medium.color}
              style={[
                a.p_sm,
                a.rounded_sm,
                t.atoms.bg_contrast_50,
                t.atoms.text,
              ]}
            />
            <View style={[a.flex_row, a.gap_sm]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => void setRateLimit()}
                style={[
                  a.px_sm,
                  a.py_xs,
                  a.rounded_sm,
                  t.atoms.bg_contrast_50,
                ]}>
                <Text style={[a.text_xs]}>
                  <Trans>Save key</Trans>
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void deleteRateLimit()}
                style={[
                  a.px_sm,
                  a.py_xs,
                  a.rounded_sm,
                  t.atoms.bg_contrast_50,
                ]}>
                <Text style={[a.text_xs]}>
                  <Trans>Remove key</Trans>
                </Text>
              </Pressable>
            </View>
          </View>
        </>
      ) : null}
    </>
  )
}

function ProfileAdminPage({
  space,
  layout,
}: {
  space: string
  layout: ColibriSpaceLayout
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const refresh = useAdminRefresh(space)
  const community = layout.community
  const [name, setName] = useState(community.name)
  const [description, setDescription] = useState(community.description ?? '')
  const [requiresApproval, setRequiresApproval] = useState(
    community.requiresApprovalToJoin,
  )
  const [linkEmbeds, setLinkEmbeds] = useState(community.linkEmbeds)
  const [overrideColors, setOverrideColors] = useState(
    Boolean(community.overrideUserNameColors),
  )
  const [hideOwnerBadge, setHideOwnerBadge] = useState(
    Boolean(community.hideOwnerBadge),
  )
  const [customEmoji, setCustomEmoji] = useState<'all' | 'local' | 'none'>(
    community.customEmoji === 'local' || community.customEmoji === 'none'
      ? community.customEmoji
      : 'all',
  )
  const [handleChip, setHandleChip] = useState<'owner' | 'host' | 'none'>(
    community.handleChip === 'host' || community.handleChip === 'none'
      ? community.handleChip
      : 'owner',
  )
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const save = async () => {
    if (!runtime) return
    setError('')
    setNotice('')
    try {
      await runtime.client.spaces.communities.update({
        community: asColibriDid(space),
        name,
        description,
        requiresApprovalToJoin: requiresApproval,
        linkEmbeds,
        overrideUserNameColors: overrideColors,
        hideOwnerBadge,
        customEmoji,
        handleChip,
      })
      setNotice(l`Space profile saved.`)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const uploadImage = async (kind: 'picture' | 'banner') => {
    if (!runtime) return
    const picked = await pickColibriFile()
    if (!picked) return
    try {
      const blob = await colibriBlobFromUri(picked.uri)
      await runtime.client.spaces.communities.putImage({
        community: asColibriDid(space),
        kind,
        file: blob,
      })
      setNotice(l`Image updated.`)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const removeImage = async (kind: 'picture' | 'banner') => {
    if (!runtime) return
    try {
      await runtime.client.spaces.communities.deleteImage({
        community: asColibriDid(space),
        kind,
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Space profile</Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {notice ? <Admonition type="info">{notice}</Admonition> : null}
      <Field label={l`Name`} value={name} onChangeText={setName} />
      <Field
        label={l`Description`}
        value={description}
        onChangeText={setDescription}
        multiline
      />
      <ToggleRow
        label={l`Require approval to join`}
        value={requiresApproval}
        onValueChange={setRequiresApproval}
      />
      <ToggleRow
        label={l`Show link previews by default`}
        value={linkEmbeds}
        onValueChange={setLinkEmbeds}
      />
      <ToggleRow
        label={l`Only role colors for names`}
        value={overrideColors}
        onValueChange={setOverrideColors}
      />
      <ToggleRow
        label={l`Hide owner badge`}
        value={hideOwnerBadge}
        onValueChange={setHideOwnerBadge}
      />
      <ChoiceRow
        label={l`Custom emoji policy`}
        value={customEmoji}
        options={[
          {value: 'all', label: l`Any`},
          {value: 'local', label: l`Space only`},
          {value: 'none', label: l`None`},
        ]}
        onChange={setCustomEmoji}
      />
      <ChoiceRow
        label={l`Handle chip`}
        value={handleChip}
        options={[
          {value: 'owner', label: l`Owner`},
          {value: 'host', label: l`Host`},
          {value: 'none', label: l`None`},
        ]}
        onChange={setHandleChip}
      />
      <View style={[a.flex_row, a.gap_md]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void uploadImage('picture')}
          style={[
            a.flex_1,
            a.p_md,
            a.rounded_md,
            a.align_center,
            t.atoms.bg_contrast_25,
          ]}>
          <Text style={[a.text_sm]}>{l`Change picture`}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => void uploadImage('banner')}
          style={[
            a.flex_1,
            a.p_md,
            a.rounded_md,
            a.align_center,
            t.atoms.bg_contrast_25,
          ]}>
          <Text style={[a.text_sm]}>{l`Change banner`}</Text>
        </Pressable>
      </View>
      <View style={[a.flex_row, a.gap_md]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void removeImage('picture')}
          style={[
            a.flex_1,
            a.p_sm,
            a.rounded_md,
            a.align_center,
            t.atoms.bg_contrast_25,
          ]}>
          <Text style={[a.text_xs]}>{l`Remove picture`}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => void removeImage('banner')}
          style={[
            a.flex_1,
            a.p_sm,
            a.rounded_md,
            a.align_center,
            t.atoms.bg_contrast_25,
          ]}>
          <Text style={[a.text_xs]}>{l`Remove banner`}</Text>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => void save()}
        style={[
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
          <Trans>Save Space profile</Trans>
        </Text>
      </Pressable>
    </>
  )
}

function InvitesPage({
  space,
  can,
}: {
  space: string
  can: (permission: string) => boolean
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  const invites = useColibriInvitesQuery(space)
  const [maxUses, setMaxUses] = useState('')
  const [skipApproval, setSkipApproval] = useState(false)
  const [error, setError] = useState('')

  const refresh = async () => {
    await queryClient.invalidateQueries({queryKey: colibriKeys.invites(space)})
  }

  const create = async () => {
    if (!runtime) return
    setError('')
    try {
      await runtime.client.spaces.access.invite({
        community: asColibriDid(space),
        maxUses: maxUses.trim() ? Number(maxUses) : undefined,
        skipApproval: skipApproval || undefined,
      })
      setMaxUses('')
      setSkipApproval(false)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const revoke = async (invitation: InvitationView) => {
    if (!runtime) return
    try {
      await runtime.client.spaces.access.revokeInvitation({
        community: asColibriDid(space),
        code: invitation.code,
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Invites</Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {can('invitation.create') ? (
        <View style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
          <Text style={[a.font_semi_bold]}>
            <Trans>Create an invite</Trans>
          </Text>
          <Field
            label={l`Max uses (optional)`}
            value={maxUses}
            onChangeText={setMaxUses}
          />
          <ToggleRow
            label={l`Skip approval queue`}
            value={skipApproval}
            onValueChange={setSkipApproval}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => void create()}
            style={[
              a.p_sm,
              a.rounded_sm,
              a.align_center,
              {backgroundColor: t.palette.primary_500},
            ]}>
            <Text
              style={[
                a.text_sm,
                {color: accentForeground(t, t.palette.primary_500)},
              ]}>
              <Trans>Create invite</Trans>
            </Text>
          </Pressable>
        </View>
      ) : null}
      {invites.isLoading ? <Loader size="lg" /> : null}
      {invites.data?.map(invitation => (
        <View
          key={invitation.code}
          style={[a.p_md, a.rounded_md, a.gap_xs, t.atoms.bg_contrast_25]}>
          <Text style={[a.font_semi_bold]}>{invitation.code}</Text>
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            {invitation.active ? l`Active` : l`Inactive`} ·{' '}
            {l`${invitation.uses} uses`}
            {invitation.maxUses ? l` / ${invitation.maxUses}` : ''}
            {invitation.skipApproval ? l` · skips approval` : ''}
          </Text>
          <View style={[a.flex_row, a.gap_sm]}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                void Clipboard.setStringAsync(
                  `https://colibri.social/invite/${space}/${invitation.code}`,
                )
              }>
              <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                <Trans>Copy link</Trans>
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                void Clipboard.setStringAsync(
                  `/chat/invite/${space}/${invitation.code}`,
                )
              }>
              <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                <Trans>Copy in-app link</Trans>
              </Text>
            </Pressable>
            {can('invitation.delete') ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void revoke(invitation)}>
                <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
                  <Trans>Revoke</Trans>
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ))}
    </>
  )
}

function RolesPage({
  space,
  layout,
}: {
  space: string
  layout: ColibriSpaceLayout
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const refresh = useAdminRefresh(space)
  const [name, setName] = useState('')
  const [color, setColor] = useState('#5865f2')
  const [position, setPosition] = useState('0')
  const [hoisted, setHoisted] = useState(false)
  const [mentionable, setMentionable] = useState(true)
  const [permissions, setPermissions] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<RoleView | undefined>()
  const [error, setError] = useState('')

  const create = async () => {
    if (!runtime || !name.trim()) return
    setError('')
    try {
      await runtime.client.spaces.roles.create({
        community: asColibriDid(space),
        name: name.trim(),
        permissions: [...permissions],
        color: color.trim() || undefined,
        position: Number(position) || undefined,
        hoisted,
        mentionable,
      })
      setName('')
      setPermissions(new Set())
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const update = async (role: RoleView) => {
    if (!runtime) return
    try {
      await runtime.client.spaces.roles.update({
        community: asColibriDid(space),
        role: role.rkey,
        name: role.name,
        permissions: role.permissions,
        color: role.color,
        position: role.position,
        hoisted: role.hoisted,
        mentionable: role.mentionable,
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const remove = async (role: RoleView) => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Delete role`,
      l`Delete ${role.name}?`,
      l`Delete`,
    )
    if (!confirmed) return
    try {
      await runtime.client.spaces.roles.delete({
        community: asColibriDid(space),
        role: role.rkey,
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const uploadBadge = async (role: RoleView) => {
    if (!runtime) return
    const picked = await pickColibriFile()
    if (!picked) return
    try {
      const blob = await colibriBlobFromUri(picked.uri)
      await runtime.client.spaces.roles.putBadgeImage({
        community: asColibriDid(space),
        role: role.rkey,
        file: blob,
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Roles</Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      <View style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
        <Text style={[a.font_semi_bold]}>
          <Trans>Create a role</Trans>
        </Text>
        <Field label={l`Name`} value={name} onChangeText={setName} />
        <Field
          label={l`Color (#rrggbb)`}
          value={color}
          onChangeText={setColor}
        />
        <Field
          label={l`Position`}
          value={position}
          onChangeText={setPosition}
        />
        <ToggleRow
          label={l`Hoisted`}
          value={hoisted}
          onValueChange={setHoisted}
        />
        <ToggleRow
          label={l`Mentionable`}
          value={mentionable}
          onValueChange={setMentionable}
        />
        <PermissionPicker value={permissions} onChange={setPermissions} />
        <Pressable
          accessibilityRole="button"
          onPress={() => void create()}
          style={[
            a.p_sm,
            a.rounded_sm,
            a.align_center,
            {backgroundColor: t.palette.primary_500},
          ]}>
          <Text
            style={[
              a.text_sm,
              {color: accentForeground(t, t.palette.primary_500)},
            ]}>
            <Trans>Create role</Trans>
          </Text>
        </Pressable>
      </View>
      {layout.roles.map(role => (
        <View
          key={role.rkey}
          style={[a.p_md, a.rounded_md, a.gap_xs, t.atoms.bg_contrast_25]}>
          <View style={[a.flex_row, a.align_center, a.gap_sm]}>
            <View
              style={[
                a.rounded_sm,
                {
                  width: 16,
                  height: 16,
                  backgroundColor: role.color || t.palette.primary_500,
                },
              ]}
            />
            <Text style={[a.font_semi_bold]}>
              {role.name}
              {role.protected ? ' (owner)' : ''}
              {role.default ? ' (default)' : ''}
            </Text>
          </View>
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            {l`Position ${role.position} · ${role.permissions.length} permissions`}
          </Text>
          {!role.protected && !role.default ? (
            <View style={[a.flex_row, a.gap_sm]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setEditing(role)}>
                <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                  <Trans>Edit</Trans>
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void uploadBadge(role)}>
                <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                  <Trans>Badge image</Trans>
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void remove(role)}>
                <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
                  <Trans>Delete</Trans>
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ))}
      {editing ? (
        <RoleEditPanel
          role={editing}
          onSave={() => {
            void update(editing).then(() => setEditing(undefined))
          }}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
    </>
  )
}

function PermissionPicker({
  value,
  onChange,
}: {
  value: Set<string>
  onChange: (value: Set<string>) => void
}) {
  const t = useTheme()
  return (
    <View style={[a.gap_xs]}>
      <Text style={[a.text_sm, a.font_semi_bold]}>
        <Trans>Permissions</Trans>
      </Text>
      <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
        {PERMISSIONS.map(permission => (
          <Pressable
            accessibilityRole="button"
            key={permission}
            onPress={() =>
              onChange(
                new Set(
                  value.has(permission)
                    ? [...value].filter(entry => entry !== permission)
                    : [...value, permission],
                ),
              )
            }
            style={[
              a.px_xs,
              a.py_xs,
              a.rounded_sm,
              value.has(permission)
                ? {backgroundColor: t.palette.primary_500}
                : t.atoms.bg_contrast_50,
            ]}>
            <Text style={[a.text_xs]}>{permission}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

function RoleEditPanel({
  role,
  onSave,
  onClose,
}: {
  role: RoleView
  onSave: () => void
  onClose: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const [permissions, setPermissions] = useState(new Set(role.permissions))
  const [name, setName] = useState(role.name)
  const [color, setColor] = useState(role.color ?? '')
  return (
    <View style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_50]}>
      <Text style={[a.font_semi_bold]}>
        <Trans>Edit role</Trans>
      </Text>
      <Field label={l`Name`} value={name} onChangeText={setName} />
      <Field label={l`Color`} value={color} onChangeText={setColor} />
      <PermissionPicker value={permissions} onChange={setPermissions} />
      <View style={[a.flex_row, a.gap_sm]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            role.name = name
            role.color = color
            role.permissions = [...permissions]
            onSave()
          }}
          style={[
            a.px_sm,
            a.py_xs,
            a.rounded_sm,
            {backgroundColor: t.palette.primary_500},
          ]}>
          <Text
            style={[
              a.text_xs,
              {color: accentForeground(t, t.palette.primary_500)},
            ]}>
            <Trans>Save</Trans>
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onClose}>
          <Text style={[a.text_xs]}>
            <Trans>Cancel</Trans>
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

function MembersAdminPage({
  space,
  layout,
  onOpenProfile,
}: {
  space: string
  layout: ColibriSpaceLayout
  onOpenProfile: (did: string, anchor?: ProfileAnchor) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  const [includeDismissed, setIncludeDismissed] = useState(true)
  const applications = useColibriApplicationsQuery(space, includeDismissed)
  const bans = useQuery({
    queryKey: ['colibriBans', space],
    queryFn: async () => {
      if (!runtime) return []
      return runtime.client.spaces.members.bans(asColibriDid(space))
    },
    enabled: !!runtime,
  })
  const [error, setError] = useState('')

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: ['colibriApplications', {space}],
    })
    await queryClient.invalidateQueries({queryKey: ['colibriBans', space]})
    await queryClient.invalidateQueries({
      queryKey: colibriKeys.spaceLayout(space),
    })
  }

  const decide = async (
    action: 'approve' | 'dismiss' | 'undismiss',
    subject: string,
  ) => {
    if (!runtime) return
    try {
      await runtime.client.spaces.access[action]({
        community: asColibriDid(space),
        subject: asColibriDid(subject),
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const unban = async (subject: string) => {
    if (!runtime) return
    try {
      await runtime.client.spaces.members.unban({
        community: asColibriDid(space),
        subject: asColibriDid(subject),
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Members</Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      <Text style={[a.font_semi_bold]}>
        <Trans>Join requests</Trans>
      </Text>
      <ToggleRow
        label={l`Show dismissed requests`}
        value={includeDismissed}
        onValueChange={setIncludeDismissed}
      />
      {applications.isLoading ? <Loader size="lg" /> : null}
      {applications.data?.map(application => (
        <View
          key={application.actor.did}
          style={[
            a.p_md,
            a.rounded_md,
            a.flex_row,
            a.align_center,
            a.gap_sm,
            t.atoms.bg_contrast_25,
          ]}>
          <Pressable
            accessibilityRole="button"
            onPress={event =>
              onOpenProfile(
                application.actor.did,
                profileAnchorFromEvent(event),
              )
            }
            style={[a.flex_1]}>
            <DecoratedName
              did={application.actor.did}
              style={[a.font_semi_bold]}>
              {application.actor.displayName || application.actor.handle}
            </DecoratedName>
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              @{application.actor.handle}
              {application.dismissed ? l` · dismissed` : ''}
            </Text>
          </Pressable>
          {application.dismissed ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void decide('undismiss', application.actor.did)}>
              <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                <Trans>Undismiss</Trans>
              </Text>
            </Pressable>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => void decide('approve', application.actor.did)}>
                <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                  <Trans>Approve</Trans>
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void decide('dismiss', application.actor.did)}>
                <Text style={[a.text_xs]}>
                  <Trans>Dismiss</Trans>
                </Text>
              </Pressable>
            </>
          )}
        </View>
      ))}
      <Text style={[a.font_semi_bold]}>
        <Trans>Bans</Trans>
      </Text>
      {bans.isLoading ? <Loader size="lg" /> : null}
      {bans.data?.length ? (
        bans.data.map(ban => (
          <View
            key={ban.actor.did}
            style={[
              a.p_md,
              a.rounded_md,
              a.flex_row,
              a.align_center,
              a.gap_sm,
              t.atoms.bg_contrast_25,
            ]}>
            <DecoratedName did={ban.actor.did} style={[a.flex_1]}>
              {ban.actor.displayName || ban.actor.handle}
            </DecoratedName>
            <Pressable
              accessibilityRole="button"
              onPress={() => void unban(ban.actor.did)}>
              <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                <Trans>Unban</Trans>
              </Text>
            </Pressable>
          </View>
        ))
      ) : !bans.isLoading ? (
        <Text style={[t.atoms.text_contrast_medium]}>
          <Trans>No banned members.</Trans>
        </Text>
      ) : null}
      {/* The member list virtualizes its rows, so it needs a bounded height
          inside this page's own scroll view. */}
      <View style={{height: 560}}>
        <MembersPanel
          embedded
          space={space}
          layout={layout}
          onOpenProfile={onOpenProfile}
        />
      </View>
    </>
  )
}

function MessagesAdminPage({
  space,
  layout,
}: {
  space: string
  layout: ColibriSpaceLayout
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const refresh = useAdminRefresh(space)
  const community = layout.community
  const [linkEmbeds, setLinkEmbeds] = useState(community.linkEmbeds)
  const [customEmoji, setCustomEmoji] = useState<'all' | 'local' | 'none'>(
    community.customEmoji === 'local' || community.customEmoji === 'none'
      ? community.customEmoji
      : 'all',
  )
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const save = async () => {
    if (!runtime) return
    try {
      await runtime.client.spaces.communities.update({
        community: asColibriDid(space),
        linkEmbeds,
        customEmoji,
      })
      setNotice(l`Message settings saved.`)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Messages</Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {notice ? <Admonition type="info">{notice}</Admonition> : null}
      <ToggleRow
        label={l`Show link previews by default`}
        value={linkEmbeds}
        onValueChange={setLinkEmbeds}
      />
      <ChoiceRow
        label={l`Custom emoji policy`}
        value={customEmoji}
        options={[
          {value: 'all', label: l`Any`},
          {value: 'local', label: l`Space only`},
          {value: 'none', label: l`None`},
        ]}
        onChange={setCustomEmoji}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => void save()}
        style={[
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
          <Trans>Save message settings</Trans>
        </Text>
      </Pressable>
    </>
  )
}

function EmojiAdminPage({space}: {space: string}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  const catalog = useColibriEmojiCatalogQuery(space)
  const [emojiName, setEmojiName] = useState('')
  const [packName, setPackName] = useState('')
  const [selectedEmoji, setSelectedEmoji] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: colibriKeys.emojiCatalog(space),
    })
  }

  const upload = async () => {
    if (!runtime || !emojiName.trim()) return
    const name = emojiName.trim().toLowerCase()
    if (!/^[a-z0-9_]+$/.test(name)) {
      setError(l`Emoji names use lowercase letters, digits, and underscores.`)
      return
    }
    const picked = await pickColibriFile()
    if (!picked) return
    try {
      const blob = await colibriBlobFromUri(picked.uri)
      await runtime.client.emoji.upload({
        community: asColibriDid(space),
        name,
        file: blob,
      })
      setEmojiName('')
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const remove = async (emoji: {id: string; name: string}) => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Delete emoji`,
      l`Delete :${emoji.name}:?`,
      l`Delete`,
    )
    if (!confirmed) return
    try {
      await runtime.client.emoji.delete({
        community: asColibriDid(space),
        emoji: emoji.id,
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const createPack = async () => {
    if (!runtime || !packName.trim()) return
    try {
      await runtime.client.emoji.createPack({
        community: asColibriDid(space),
        name: packName.trim(),
        emojis: [...selectedEmoji],
      })
      setPackName('')
      setSelectedEmoji(new Set())
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const deletePack = async (pack: {id: string; name: string}) => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Delete pack`,
      l`Delete ${pack.name}?`,
      l`Delete`,
    )
    if (!confirmed) return
    try {
      await runtime.client.emoji.deletePack({
        community: asColibriDid(space),
        pack: pack.id,
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  if (catalog.isLoading) return <Loader size="lg" />
  if (catalog.isError || !catalog.data) {
    return (
      <Text>
        {catalog.error instanceof Error
          ? catalog.error.message
          : l`Could not load Space emoji.`}
      </Text>
    )
  }

  return (
    <>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Space emoji</Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      <View style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
        <Text style={[a.font_semi_bold]}>
          <Trans>Upload emoji</Trans>
        </Text>
        <Field label={l`Name`} value={emojiName} onChangeText={setEmojiName} />
        <Pressable
          accessibilityRole="button"
          onPress={() => void upload()}
          style={[
            a.p_sm,
            a.rounded_sm,
            a.align_center,
            {backgroundColor: t.palette.primary_500},
          ]}>
          <Text
            style={[
              a.text_sm,
              {color: accentForeground(t, t.palette.primary_500)},
            ]}>
            <Trans>Pick image and upload</Trans>
          </Text>
        </Pressable>
      </View>
      <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
        {catalog.data.emojis.map(emoji => (
          <View key={emoji.id} style={[a.align_center, {width: 84}]}>
            <Image
              source={{uri: emoji.image}}
              style={{width: 48, height: 48}}
              contentFit="contain"
            />
            <Text
              numberOfLines={1}
              title={`:${emoji.name}:`}
              style={[a.text_xs]}>
              :{emoji.name}:
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void remove(emoji)}>
              <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
                {l`Delete`}
              </Text>
            </Pressable>
          </View>
        ))}
      </View>
      <View style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
        <Text style={[a.font_semi_bold]}>
          <Trans>Create a pack</Trans>
        </Text>
        <Field
          label={l`Pack name`}
          value={packName}
          onChangeText={setPackName}
        />
        <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
          {catalog.data.emojis.map(emoji => (
            <Pressable
              accessibilityRole="button"
              key={emoji.id}
              onPress={() =>
                setSelectedEmoji(current => {
                  const next = new Set(current)
                  if (next.has(emoji.id)) next.delete(emoji.id)
                  else next.add(emoji.id)
                  return next
                })
              }
              style={[
                a.px_sm,
                a.py_xs,
                a.rounded_sm,
                selectedEmoji.has(emoji.id)
                  ? {backgroundColor: t.palette.primary_500}
                  : t.atoms.bg_contrast_50,
              ]}>
              <Text style={[a.text_xs]}>:{emoji.name}:</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => void createPack()}
          style={[
            a.p_sm,
            a.rounded_sm,
            a.align_center,
            t.atoms.bg_contrast_50,
          ]}>
          <Text style={[a.text_sm, a.font_semi_bold]}>
            <Trans>Create pack</Trans>
          </Text>
        </Pressable>
      </View>
      {catalog.data.packs.map(pack => (
        <View
          key={pack.id}
          style={[a.p_md, a.rounded_md, a.gap_xs, t.atoms.bg_contrast_25]}>
          <Text style={[a.font_semi_bold]}>{pack.name}</Text>
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            {l`${pack.emojis.length} emoji`}
          </Text>
          <View style={[a.flex_row, a.gap_sm]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const {host, rkey} = new AtUri(pack.id)
                void Clipboard.setStringAsync(colibriPackUrl(host, rkey))
              }}>
              <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                <Trans>Copy link</Trans>
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => void deletePack(pack)}>
              <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
                <Trans>Delete</Trans>
              </Text>
            </Pressable>
          </View>
        </View>
      ))}
    </>
  )
}

function BridgesPage({space}: {space: string}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  const bridges = useColibriBridgesQuery(space)
  const [pairingCode, setPairingCode] = useState('')
  const [bridgeDid, setBridgeDid] = useState('')
  const [rooms, setRooms] = useState<Record<string, string[]>>({})
  const [error, setError] = useState('')

  const refresh = async () => {
    await queryClient.invalidateQueries({queryKey: colibriKeys.bridges(space)})
  }

  const install = async () => {
    if (!runtime) return
    setError('')
    try {
      if (pairingCode.trim()) {
        await runtime.client.spaces.bridges.redeemPairing({
          community: asColibriDid(space),
          code: pairingCode.trim(),
        })
        setPairingCode('')
      } else if (bridgeDid.trim()) {
        await runtime.client.spaces.bridges.install({
          community: asColibriDid(space),
          bridge: bridgeDid.trim(),
        })
        setBridgeDid('')
      }
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const update = async (
    registration: string,
    patch: {enabled?: boolean; mirrorModeration?: boolean},
  ) => {
    if (!runtime) return
    try {
      await runtime.client.spaces.bridges.update({
        community: asColibriDid(space),
        registration,
        ...patch,
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const revoke = async (registration: string) => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Disconnect bridge`,
      l`Remove this bridge from the Space?`,
      l`Disconnect`,
    )
    if (!confirmed) return
    try {
      await runtime.client.spaces.bridges.revoke({
        community: asColibriDid(space),
        registration,
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const listRooms = async (registration: string) => {
    if (!runtime) return
    try {
      const report = await runtime.client.spaces.bridges.rooms({
        community: asColibriDid(space),
        registration,
      })
      setRooms(current => ({
        ...current,
        [registration]: report.rooms.map(room => room.name || room.id || ''),
      }))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Bridges</Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      <View style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
        <Text style={[a.font_semi_bold]}>
          <Trans>Add a bridge</Trans>
        </Text>
        <Field
          label={l`Pairing code`}
          value={pairingCode}
          onChangeText={setPairingCode}
        />
        <Field
          label={l`Bridge DID`}
          value={bridgeDid}
          onChangeText={setBridgeDid}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => void install()}
          style={[
            a.p_sm,
            a.rounded_sm,
            a.align_center,
            {backgroundColor: t.palette.primary_500},
          ]}>
          <Text
            style={[
              a.text_sm,
              {color: accentForeground(t, t.palette.primary_500)},
            ]}>
            <Trans>Install bridge</Trans>
          </Text>
        </Pressable>
      </View>
      {bridges.isLoading ? <Loader size="lg" /> : null}
      {bridges.data?.map(bridge => (
        <View
          key={bridge.id}
          style={[a.p_md, a.rounded_md, a.gap_xs, t.atoms.bg_contrast_25]}>
          <Text style={[a.font_semi_bold]}>
            {bridge.platform} · {bridge.remoteSpaceName || bridge.remoteSpace}
          </Text>
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            {bridge.bridgeHandle || bridge.bridge}
          </Text>
          <ToggleRow
            label={l`Enabled`}
            value={bridge.enabled}
            onValueChange={enabled => void update(bridge.id, {enabled})}
          />
          <ToggleRow
            label={l`Mirror moderation`}
            value={Boolean(bridge.mirrorModeration)}
            onValueChange={mirrorModeration =>
              void update(bridge.id, {mirrorModeration})
            }
          />
          <View style={[a.flex_row, a.gap_sm]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void listRooms(bridge.id)}>
              <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                <Trans>Remote rooms</Trans>
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => void revoke(bridge.id)}>
              <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
                <Trans>Disconnect</Trans>
              </Text>
            </Pressable>
          </View>
          {rooms[bridge.id]?.length ? (
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              {rooms[bridge.id].join(', ')}
            </Text>
          ) : null}
        </View>
      ))}
    </>
  )
}

function ChannelsPage({
  space,
  layout,
}: {
  space: string
  layout: ColibriSpaceLayout
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const refresh = useAdminRefresh(space)
  const [categoryName, setCategoryName] = useState('')
  const [channelName, setChannelName] = useState('')
  const [channelType, setChannelType] = useState(
    'social.colibri.beta.channel.text',
  )
  const [categoryKey, setCategoryKey] = useState('')
  const [error, setError] = useState('')
  const [overrideChannel, setOverrideChannel] = useState<string | undefined>()
  const [overrideRole, setOverrideRole] = useState('')
  const [allow, setAllow] = useState<Set<string>>(new Set())
  const [deny, setDeny] = useState<Set<string>>(new Set())

  const createCategory = async () => {
    if (!runtime || !categoryName.trim()) return
    try {
      await runtime.client.spaces.categories.create({
        community: asColibriDid(space),
        name: categoryName.trim(),
      })
      setCategoryName('')
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const createChannel = async () => {
    if (!runtime || !channelName.trim()) return
    try {
      await runtime.client.spaces.channels.create({
        community: asColibriDid(space),
        type: channelType,
        name: channelName.trim(),
        category: categoryKey || undefined,
      })
      setChannelName('')
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const deleteCategory = async (rkey: string) => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Delete category`,
      l`Delete this category? Channels stay.`,
      l`Delete`,
    )
    if (!confirmed) return
    try {
      await runtime.client.spaces.categories.delete({
        community: asColibriDid(space),
        category: rkey,
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const deleteChannel = async (channelRef: string) => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Delete channel`,
      l`Delete this channel and its messages?`,
      l`Delete`,
    )
    if (!confirmed) return
    try {
      await runtime.client.spaces.channels.delete({
        channel: asColibriSpaceRef(channelRef),
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const saveOverrides = async (channelRef: string) => {
    if (!runtime || !overrideRole) return
    const channel = layout.channels.find(entry => entry.space === channelRef)
    const existing = (channel?.permissionOverrides ?? []).filter(
      override => override.role !== overrideRole,
    )
    const next: PermissionOverride[] = [
      ...existing,
      {
        role: overrideRole,
        allow: [...allow] as PermissionOverride['allow'],
        deny: [...deny] as PermissionOverride['deny'],
      },
    ]
    try {
      await runtime.client.spaces.channels.update({
        channel: asColibriSpaceRef(channelRef),
        permissionOverrides: next,
      })
      setOverrideChannel(undefined)
      setOverrideRole('')
      setAllow(new Set())
      setDeny(new Set())
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Channels & categories</Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      <View style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
        <Text style={[a.font_semi_bold]}>
          <Trans>Create category</Trans>
        </Text>
        <Field
          label={l`Category name`}
          value={categoryName}
          onChangeText={setCategoryName}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => void createCategory()}
          style={[
            a.p_sm,
            a.rounded_sm,
            a.align_center,
            t.atoms.bg_contrast_50,
          ]}>
          <Text style={[a.text_sm]}>
            <Trans>Create category</Trans>
          </Text>
        </Pressable>
      </View>
      <View style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
        <Text style={[a.font_semi_bold]}>
          <Trans>Create channel</Trans>
        </Text>
        <Field
          label={l`Channel name`}
          value={channelName}
          onChangeText={setChannelName}
        />
        <ChoiceRow
          label={l`Type`}
          value={channelType}
          options={[
            {value: 'social.colibri.beta.channel.text', label: l`Text`},
            {value: 'social.colibri.beta.channel.voice', label: l`Voice`},
          ]}
          onChange={setChannelType}
        />
        <ChoiceRow
          label={l`Category`}
          value={categoryKey}
          options={[
            {value: '', label: l`None`},
            ...layout.categories.map(category => ({
              value: category.rkey,
              label: category.name,
            })),
          ]}
          onChange={setCategoryKey}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => void createChannel()}
          style={[
            a.p_sm,
            a.rounded_sm,
            a.align_center,
            t.atoms.bg_contrast_50,
          ]}>
          <Text style={[a.text_sm]}>
            <Trans>Create channel</Trans>
          </Text>
        </Pressable>
      </View>
      {layout.categories.map(category => (
        <View
          key={category.rkey}
          style={[
            a.p_md,
            a.rounded_md,
            a.flex_row,
            a.align_center,
            a.gap_sm,
            t.atoms.bg_contrast_25,
          ]}>
          <Text style={[a.flex_1, a.font_semi_bold]}>
            {category.name}
            {category.private ? l` · private` : ''}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void deleteCategory(category.rkey)}>
            <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
              <Trans>Delete</Trans>
            </Text>
          </Pressable>
        </View>
      ))}
      {layout.channels.map(channel => (
        <View
          key={channel.space}
          style={[a.p_md, a.rounded_md, a.gap_xs, t.atoms.bg_contrast_25]}>
          <View style={[a.flex_row, a.align_center, a.gap_sm]}>
            <Text style={[a.flex_1, a.font_semi_bold]}>
              #{channel.name}
              {channel.private ? l` · private` : ''}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                setOverrideChannel(
                  overrideChannel === channel.space ? undefined : channel.space,
                )
              }>
              <Text style={[a.text_xs, {color: t.palette.primary_500}]}>
                <Trans>Overrides</Trans>
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => void deleteChannel(channel.space)}>
              <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
                <Trans>Delete</Trans>
              </Text>
            </Pressable>
          </View>
          {overrideChannel === channel.space ? (
            <View style={[a.gap_xs, a.mt_xs]}>
              <ChoiceRow
                label={l`Role`}
                value={overrideRole}
                options={[
                  {value: '', label: l`Choose a role`},
                  ...layout.roles.map(role => ({
                    value: role.rkey,
                    label: role.name,
                  })),
                ]}
                onChange={setOverrideRole}
              />
              <Text style={[a.text_xs, a.font_semi_bold]}>
                <Trans>Allow</Trans>
              </Text>
              <PermissionSet
                permissions={CHANNEL_PERMISSIONS}
                value={allow}
                onChange={setAllow}
              />
              <Text style={[a.text_xs, a.font_semi_bold]}>
                <Trans>Deny</Trans>
              </Text>
              <PermissionSet
                permissions={CHANNEL_PERMISSIONS}
                value={deny}
                onChange={setDeny}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => void saveOverrides(channel.space)}
                style={[
                  a.p_sm,
                  a.rounded_sm,
                  a.align_center,
                  t.atoms.bg_contrast_50,
                ]}>
                <Text style={[a.text_xs]}>
                  <Trans>Save overrides</Trans>
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ))}
    </>
  )
}

function PermissionSet({
  permissions,
  value,
  onChange,
}: {
  permissions: readonly string[]
  value: Set<string>
  onChange: (value: Set<string>) => void
}) {
  const t = useTheme()
  return (
    <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
      {permissions.map(permission => (
        <Pressable
          accessibilityRole="button"
          key={permission}
          onPress={() =>
            onChange(
              new Set(
                value.has(permission)
                  ? [...value].filter(entry => entry !== permission)
                  : [...value, permission],
              ),
            )
          }
          style={[
            a.px_xs,
            a.py_xs,
            a.rounded_sm,
            value.has(permission)
              ? {backgroundColor: t.palette.primary_500}
              : t.atoms.bg_contrast_50,
          ]}>
          <Text style={[a.text_xs]}>{permission}</Text>
        </Pressable>
      ))}
    </View>
  )
}

function ModerationLogPage({space}: {space: string}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const [cursor, setCursor] = useState<string | undefined>()
  const log = useColibriModerationLogQuery(space, cursor)

  return (
    <>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Moderation log</Trans>
      </Text>
      {log.isLoading ? <Loader size="lg" /> : null}
      {log.data?.entries.map(entry => (
        <View
          key={entry.rkey}
          style={[a.p_md, a.rounded_md, a.gap_xs, t.atoms.bg_contrast_25]}>
          <View style={[a.flex_row, a.align_center, a.gap_xs]}>
            <Text style={[a.font_semi_bold]}>{entry.action} ·</Text>
            <DecoratedName did={entry.subject.did} style={[a.font_semi_bold]}>
              {entry.subject.displayName || entry.subject.handle}
            </DecoratedName>
          </View>
          {entry.reason ? (
            <Text style={[a.text_sm]}>{entry.reason}</Text>
          ) : null}
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            {l`By ${entry.createdBy} · ${new Date(entry.createdAt).toLocaleString()}`}
          </Text>
        </View>
      ))}
      {log.data?.cursor ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setCursor(log.data?.cursor)}
          style={[
            a.p_md,
            a.rounded_md,
            a.align_center,
            t.atoms.bg_contrast_25,
          ]}>
          <Text style={[a.text_sm]}>
            <Trans>Load more</Trans>
          </Text>
        </Pressable>
      ) : null}
      {!log.isLoading && !log.data?.entries.length ? (
        <Text style={[t.atoms.text_contrast_medium]}>
          <Trans>No moderation actions yet.</Trans>
        </Text>
      ) : null}
    </>
  )
}
