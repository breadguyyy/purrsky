import {memo, useDeferredValue, useState} from 'react'
import {Linking, SectionList, TextInput, View} from 'react-native'
import {Image} from 'expo-image'
import {type MemberView} from '@colibri-social/sdk'
import {type HideMessagesWindow} from '@colibri-social/sdk/spaces'
import {Trans, useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {atoms as a, useTheme} from '#/alf'
import {
  Bell_Stroke2_Corner0_Rounded as BellIcon,
  Bell2Off_Stroke2_Corner0_Rounded as BellOffIcon,
} from '#/components/icons/Bell'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {CircleBanSign_Stroke2_Corner0_Rounded as BlockIcon} from '#/components/icons/Circle'
import {DotGrid3x1_Stroke2_Corner0_Rounded as EllipsisIcon} from '#/components/icons/DotGrid'
import {EditBig_Stroke2_Corner0_Rounded as EditIcon} from '#/components/icons/EditBig'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ExternalIcon} from '#/components/icons/Square'
import {TimesLarge_Stroke2_Corner0_Rounded as CloseIcon} from '#/components/icons/Times'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import {UserCircle_Stroke2_Corner0_Rounded as ProfileIcon} from '#/components/icons/UserCircle'
import * as InlineMenu from '#/components/InlineMenu'
import {Loader} from '#/components/Loader'
import {useRightClickMenu} from '#/components/Menu/useRightClickMenu'
import {Text} from '#/components/Typography'
import {DecoratedName} from '#/features/avatarDecorations'
import {accentForeground} from '#/features/themes/accentForeground'
import {useColibriRuntime} from '../runtime/provider'
import {asColibriDid} from '../state/ids'
import {colibriKeys} from '../state/keys'
import {useColibriLocal} from '../state/localStore'
import {groupMembers} from '../state/memberGroups'
import {useColibriPreferencesActions} from '../state/preferences'
import {
  type ColibriSpaceLayout,
  useColibriBansQuery,
  useColibriPreferencesQuery,
} from '../state/queries'
import {confirmColibri} from './confirm'
import {HoverPressable as Pressable} from './HoverPressable'
import {type ProfileAnchor, profileAnchorFromEvent} from './profileAnchor'

const HIDE_WINDOWS: {value: HideMessagesWindow; label: string}[] = [
  {value: 'lastHour', label: 'Last hour'},
  {value: 'lastDay', label: 'Last day'},
  {value: 'lastWeek', label: 'Last week'},
  {value: 'all', label: 'All messages'},
]

type MemberSection = {
  key: string
  title: string
  color?: string
  data: MemberView[]
}

export function MembersPanel({
  space,
  layout,
  embedded = false,
  onClose,
  onOpenProfile,
}: {
  space: string
  layout: ColibriSpaceLayout | undefined
  /** Fills its container instead of being a sidebar with its own heading. */
  embedded?: boolean
  onClose?: () => void
  onOpenProfile: (did: string, anchor?: ProfileAnchor) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  // Someone going offline is never more urgent than what the user is doing.
  const presence = useDeferredValue(useColibriLocal(state => state.presence))
  const bans = useColibriBansQuery(space)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [editingRoles, setEditingRoles] = useState<string | undefined>()
  const [selectedRoles, setSelectedRoles] = useState<Set<string>>(new Set())
  const [banTarget, setBanTarget] = useState<MemberView | undefined>()
  const [hideMessages, setHideMessages] =
    useState<HideMessagesWindow>('lastDay')

  const viewer = layout?.community.viewer
  const permissions = viewer?.permissions ?? []
  const roles = layout?.roles ?? []
  const roleByKey = new Map(roles.map(role => [role.rkey, role]))
  const viewerTop = viewer?.isOwner
    ? Number.POSITIVE_INFINITY
    : Math.max(
        ...(viewer?.roles ?? []).map(key => roleByKey.get(key)?.position ?? -1),
        -1,
      )

  const canActOn = (member: MemberView) => {
    if (!viewer) return false
    if (viewer.isOwner) return true
    const protectedTarget = member.roles.some(
      key => roleByKey.get(key)?.protected,
    )
    if (protectedTarget) return false
    const targetTop = Math.max(
      ...member.roles.map(key => roleByKey.get(key)?.position ?? -1),
      -1,
    )
    return viewerTop > targetTop
  }
  const canRole = (member: MemberView) =>
    canActOn(member) &&
    (!!viewer?.isOwner || permissions.includes('role.manage'))
  const canKick = (member: MemberView) =>
    canActOn(member) &&
    (!!viewer?.isOwner || permissions.includes('member.kick'))
  const canBan = (member: MemberView) =>
    canActOn(member) &&
    (!!viewer?.isOwner || permissions.includes('member.ban'))
  const canUnban = !!viewer?.isOwner || permissions.includes('member.unban')

  const members = (layout?.members ?? []).filter(member => {
    const q = query.toLowerCase()
    return (
      !q ||
      (member.actor.displayName ?? '').toLowerCase().includes(q) ||
      member.actor.handle.toLowerCase().includes(q)
    )
  })
  // Live changes come on top of what the member list was loaded with.
  const isOnline = (member: MemberView) => {
    const {onlineState} =
      presence[member.actor.did] ?? member.actor.presence ?? {}
    return !!onlineState && onlineState !== 'offline'
  }
  const groups = groupMembers(members, roles, isOnline)
  const sections: MemberSection[] = [
    ...groups.hoisted.map(group => ({
      key: group.role.rkey,
      title: group.role.name,
      color: group.role.color,
      data: group.members,
    })),
    {key: 'online', title: l`Online`, data: groups.online},
    {key: 'offline', title: l`Offline`, data: groups.offline},
  ].filter(section => section.data.length > 0)

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: colibriKeys.spaceLayout(space),
    })
    await queryClient.invalidateQueries({
      queryKey: ['colibriMembers', {space}],
    })
  }

  const startRoles = useNonReactiveCallback((member: MemberView) => {
    setEditingRoles(member.actor.did)
    setSelectedRoles(new Set(member.roles))
    setError('')
  })
  const openMember = useNonReactiveCallback(
    (member: MemberView, anchor?: ProfileAnchor) =>
      onOpenProfile(member.actor.did, anchor),
  )

  const saveRoles = async (member: MemberView) => {
    if (!runtime) return
    try {
      await runtime.client.spaces.members.setRoles({
        community: asColibriDid(space),
        subject: asColibriDid(member.actor.did),
        roles: [...selectedRoles],
      })
      setEditingRoles(undefined)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const kick = async (member: MemberView) => {
    if (!runtime) return
    const confirmed = await confirmColibri(
      l`Kick member`,
      l`Remove this member from the Space? They can join again.`,
      l`Kick`,
    )
    if (!confirmed) return
    try {
      await runtime.client.spaces.members.kick({
        community: asColibriDid(space),
        subject: asColibriDid(member.actor.did),
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }
  const startKick = useNonReactiveCallback(
    (member: MemberView) => void kick(member),
  )

  const ban = async () => {
    if (!runtime || !banTarget) return
    try {
      await runtime.client.spaces.members.ban({
        community: asColibriDid(space),
        subject: asColibriDid(banTarget.actor.did),
        hideMessages,
      })
      setBanTarget(undefined)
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
      await queryClient.invalidateQueries({queryKey: colibriKeys.bans(space)})
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <View
      style={[
        a.h_full,
        a.fade_in,
        t.atoms.bg,
        !embedded && [
          {width: 280, borderLeftWidth: 1},
          t.atoms.border_contrast_low,
        ],
      ]}>
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.justify_between,
          a.px_md,
          a.pt_md,
          a.pb_sm,
        ]}>
        <Text style={[a.font_bold, a.text_md]}>
          <Trans>Members</Trans>
        </Text>
        {onClose ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={l`Close members`}
            accessibilityHint=""
            onPress={onClose}
            style={[a.p_xs]}>
            <CloseIcon width={16} style={t.atoms.text_contrast_medium} />
          </Pressable>
        ) : null}
      </View>
      <View style={[a.px_md, a.pb_sm, a.gap_sm]}>
        {error ? (
          <Text style={[a.text_xs, {color: t.palette.negative_500}]}>
            {error}
          </Text>
        ) : null}
        <TextInput
          accessibilityLabel={l`Search members`}
          accessibilityHint=""
          value={query}
          onChangeText={setQuery}
          placeholder={l`Search members`}
          placeholderTextColor={t.atoms.text_contrast_medium.color}
          style={[a.p_sm, a.rounded_sm, t.atoms.bg_contrast_25, t.atoms.text]}
        />
      </View>
      {editingRoles ? (
        <View style={[a.p_sm, a.rounded_md, a.gap_xs, t.atoms.bg_contrast_25]}>
          <Text style={[a.text_sm, a.font_semi_bold]}>
            <Trans>Edit roles</Trans>
          </Text>
          {roles.map(role => (
            <Pressable
              accessibilityRole="button"
              key={role.rkey}
              onPress={() =>
                setSelectedRoles(current => {
                  const next = new Set(current)
                  if (next.has(role.rkey)) next.delete(role.rkey)
                  else next.add(role.rkey)
                  return next
                })
              }
              style={[a.flex_row, a.align_center, a.gap_sm]}>
              <View
                style={[
                  a.align_center,
                  a.justify_center,
                  a.rounded_sm,
                  {
                    width: 16,
                    height: 16,
                    borderWidth: 1,
                    borderColor: t.palette.primary_500,
                  },
                ]}>
                {selectedRoles.has(role.rkey) ? (
                  <CheckIcon
                    width={12}
                    style={{color: t.palette.primary_500}}
                  />
                ) : null}
              </View>
              <Text>{role.name}</Text>
            </Pressable>
          ))}
          <View style={[a.flex_row, a.gap_sm]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const member = members.find(
                  entry => entry.actor.did === editingRoles,
                )
                if (member) void saveRoles(member)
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
            <Pressable
              accessibilityRole="button"
              onPress={() => setEditingRoles(undefined)}>
              <Text style={[a.text_xs]}>
                <Trans>Cancel</Trans>
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {banTarget ? (
        <View style={[a.p_sm, a.rounded_md, a.gap_xs, t.atoms.bg_contrast_25]}>
          <Text style={[a.text_sm, a.font_semi_bold]}>
            <Trans>Ban {banTarget.actor.handle}</Trans>
          </Text>
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            <Trans>Hide their messages from:</Trans>
          </Text>
          <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
            {HIDE_WINDOWS.map(option => (
              <Pressable
                accessibilityRole="button"
                key={option.value}
                onPress={() => setHideMessages(option.value)}
                style={[
                  a.px_sm,
                  a.py_xs,
                  a.rounded_sm,
                  hideMessages === option.value
                    ? {backgroundColor: t.palette.primary_500}
                    : t.atoms.bg_contrast_50,
                ]}>
                <Text style={[a.text_xs]}>
                  {hideMessages === option.value ? option.label : option.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={[a.flex_row, a.gap_sm]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void ban()}
              style={[
                a.px_sm,
                a.py_xs,
                a.rounded_sm,
                {backgroundColor: t.palette.negative_500},
              ]}>
              <Text style={[a.text_xs, {color: t.palette.white}]}>
                <Trans>Ban</Trans>
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setBanTarget(undefined)}>
              <Text style={[a.text_xs]}>
                <Trans>Cancel</Trans>
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {/* Spaces can have thousands of members, and each row looks up its name
          decoration, so only mount the rows near the viewport. */}
      <SectionList
        style={[a.flex_1]}
        contentContainerStyle={[a.px_sm, a.pb_xl]}
        sections={sections}
        keyExtractor={member => member.actor.did}
        stickySectionHeadersEnabled={false}
        initialNumToRender={20}
        windowSize={5}
        renderSectionHeader={({section}) => (
          <Text
            style={[
              a.px_xs,
              a.pb_xs,
              a.text_xs,
              a.font_semi_bold,
              t.atoms.text_contrast_medium,
            ]}>
            {section.title} – {section.data.length}
          </Text>
        )}
        renderSectionFooter={() => <View style={[a.pb_sm]} />}
        renderItem={({item: member, section}) => (
          <MemberRow
            member={member}
            color={section.color}
            online={section.key !== 'offline'}
            onPress={openMember}
            onEditRoles={startRoles}
            onKick={startKick}
            onBan={setBanTarget}
            canRole={canRole(member)}
            canKick={canKick(member)}
            canBan={canBan(member)}
            onError={setError}
          />
        )}
        ListFooterComponent={
          <>
            {bans.data?.length ? (
              <View style={[a.mt_md, a.gap_xs]}>
                <Text
                  style={[
                    a.text_xs,
                    a.font_semi_bold,
                    t.atoms.text_contrast_medium,
                  ]}>
                  <Trans>Banned</Trans>
                </Text>
                {bans.data.map(banEntry => (
                  <View
                    key={banEntry.actor.did}
                    style={[a.flex_row, a.align_center, a.gap_sm]}>
                    <DecoratedName
                      did={banEntry.actor.did}
                      style={[a.flex_1, a.text_sm]}>
                      {banEntry.actor.displayName || banEntry.actor.handle}
                    </DecoratedName>
                    {canUnban ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void unban(banEntry.actor.did)}
                        style={[
                          a.px_sm,
                          a.py_xs,
                          a.rounded_sm,
                          t.atoms.bg_contrast_25,
                        ]}>
                        <Text style={[a.text_xs]}>
                          <Trans>Unban</Trans>
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
            {!members.length && !bans.isLoading ? (
              <Text style={[t.atoms.text_contrast_medium]}>
                <Trans>No members match.</Trans>
              </Text>
            ) : null}
            {bans.isLoading ? <Loader size="sm" /> : null}
          </>
        }
      />
    </View>
  )
}

const MemberRow = memo(function MemberRow({
  member,
  color,
  online,
  onPress,
  onEditRoles,
  onKick,
  onBan,
  canRole,
  canKick,
  canBan,
  onError,
}: {
  member: MemberView
  /** Of the role the member is listed under. */
  color?: string
  online: boolean
  onPress: (member: MemberView, anchor?: ProfileAnchor) => void
  onEditRoles: (member: MemberView) => void
  onKick: (member: MemberView) => void
  onBan: (member: MemberView) => void
  canRole: boolean
  canKick: boolean
  canBan: boolean
  onError: (message: string) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const preferences = useColibriPreferencesQuery()
  const actions = useColibriPreferencesActions()
  const own = runtime?.did === member.actor.did
  const muted = preferences.data?.mutes.find(
    mute => mute.subject.kind === 'actor' && mute.subject.did === member.actor.did,
  )
  const blocked =
    preferences.data?.blocks.some(block => block.subject === member.actor.did) ??
    false
  const hasActions = canRole || canKick || canBan
  const {props: rowProps, anchor} = useRightClickMenu()
  const toggleMute = async () => {
    if (!preferences.data || own) return
    try {
      if (muted) await actions.removeMute(preferences.data, muted)
      else
        await actions.addMute(preferences.data, {
          kind: 'actor',
          did: asColibriDid(member.actor.did),
        })
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err))
    }
  }
  const toggleBlock = async () => {
    if (!preferences.data || own) return
    try {
      await actions.toggleBlock(preferences.data, member.actor.did)
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err))
    }
  }
  const viewOnBluesky = () =>
    void Linking.openURL(`https://bsky.app/profile/${member.actor.handle}`)
  return (
    <View
      {...rowProps}
      style={[
        a.flex_row,
        a.align_center,
        a.gap_xs,
        a.pb_xs,
        !online && {opacity: 0.5},
      ]}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint=""
        onPress={event => onPress(member, profileAnchorFromEvent(event))}
        style={({hovered, pressed}) => [
          a.flex_1,
          a.flex_row,
          a.align_center,
          a.gap_sm,
          a.p_xs,
          a.rounded_sm,
          a.transition_all,
          (hovered || pressed) && t.atoms.bg_contrast_25,
          {transform: [{scale: pressed ? 0.99 : hovered ? 1.01 : 1}]},
        ]}>
        <View style={[a.relative]}>
          <View
            style={[
              a.rounded_full,
              a.align_center,
              a.justify_center,
              {width: 28, height: 28, overflow: 'hidden'},
              t.atoms.bg_contrast_25,
            ]}>
            {member.actor.avatar ? (
              <Image
                source={{uri: member.actor.avatar}}
                style={{width: 28, height: 28}}
              />
            ) : (
              <Text style={[a.text_xs, a.font_bold]}>
                {(member.actor.displayName || member.actor.handle)
                  .slice(0, 1)
                  .toUpperCase()}
              </Text>
            )}
          </View>
          {online ? (
            <View
              style={[
                a.absolute,
                a.rounded_full,
                {
                  width: 9,
                  height: 9,
                  right: -1,
                  bottom: -1,
                  borderWidth: 2,
                  borderColor: String(t.atoms.bg.backgroundColor),
                  backgroundColor: t.palette.primary_500,
                },
              ]}
            />
          ) : null}
        </View>
        <View style={[a.flex_1]}>
          <View style={[a.flex_row, a.align_center, a.gap_xs]}>
            <DecoratedName
              did={member.actor.did}
              numberOfLines={1}
              title={
                member.nickname ||
                member.actor.displayName ||
                member.actor.handle
              }
              style={[
                a.flex_shrink,
                a.text_sm,
                a.font_semi_bold,
                color ? {color} : null,
              ]}>
              {member.nickname ||
                member.actor.displayName ||
                member.actor.handle}
            </DecoratedName>
          </View>
          <Text
            numberOfLines={1}
            title={`@${member.actor.handle}`}
            style={[a.text_xs, t.atoms.text_contrast_medium]}>
            @{member.actor.handle}
          </Text>
        </View>
      </Pressable>
      {hasActions || anchor ? (
        <InlineMenu.Root anchor={anchor}>
          <InlineMenu.Trigger label={l`Member actions`}>
            {({props}) =>
              hasActions ? (
                <Pressable {...props} style={[a.p_xs]}>
                  <EllipsisIcon
                    width={16}
                    style={t.atoms.text_contrast_medium}
                  />
                </Pressable>
              ) : null
            }
          </InlineMenu.Trigger>
          <InlineMenu.Outer>
            {anchor ? (
              <InlineMenu.Item
                label={l`View profile`}
                onPress={() =>
                  onPress(member, {
                    x: anchor.x,
                    y: anchor.y,
                    width: 0,
                    height: 0,
                  })
                }>
                <InlineMenu.ItemIcon icon={ProfileIcon} />
                <InlineMenu.ItemText>{l`View profile`}</InlineMenu.ItemText>
              </InlineMenu.Item>
            ) : null}
            <InlineMenu.Item
              label={l`View on Bluesky`}
              onPress={viewOnBluesky}>
              <InlineMenu.ItemIcon icon={ExternalIcon} />
              <InlineMenu.ItemText>{l`View on Bluesky`}</InlineMenu.ItemText>
            </InlineMenu.Item>
            {!own ? (
              <>
                <InlineMenu.Item
                  label={muted ? l`Unmute` : l`Mute`}
                  onPress={() => void toggleMute()}>
                  <InlineMenu.ItemIcon icon={muted ? BellOffIcon : BellIcon} />
                  <InlineMenu.ItemText>
                    {muted ? l`Unmute` : l`Mute`}
                  </InlineMenu.ItemText>
                </InlineMenu.Item>
                <InlineMenu.Item
                  label={blocked ? l`Unblock` : l`Block`}
                  destructive={!blocked}
                  onPress={() => void toggleBlock()}>
                  <InlineMenu.ItemIcon icon={BlockIcon} />
                  <InlineMenu.ItemText>
                    {blocked ? l`Unblock` : l`Block`}
                  </InlineMenu.ItemText>
                </InlineMenu.Item>
              </>
            ) : null}
            {canRole ? (
              <InlineMenu.Item
                label={l`Edit roles`}
                onPress={() => onEditRoles(member)}>
                <InlineMenu.ItemIcon icon={EditIcon} />
                <InlineMenu.ItemText>{l`Edit roles`}</InlineMenu.ItemText>
              </InlineMenu.Item>
            ) : null}
            {canKick ? (
              <InlineMenu.Item label={l`Kick`} onPress={() => onKick(member)}>
                <InlineMenu.ItemIcon icon={TrashIcon} />
                <InlineMenu.ItemText>{l`Kick`}</InlineMenu.ItemText>
              </InlineMenu.Item>
            ) : null}
            {canBan ? (
              <InlineMenu.Item
                label={l`Ban`}
                destructive
                onPress={() => onBan(member)}>
                <InlineMenu.ItemIcon icon={TrashIcon} />
                <InlineMenu.ItemText>{l`Ban`}</InlineMenu.ItemText>
              </InlineMenu.Item>
            ) : null}
          </InlineMenu.Outer>
        </InlineMenu.Root>
      ) : null}
    </View>
  )
})
