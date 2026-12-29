import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
  type NavigationProp,
} from '#/lib/routes/types'
import {Bell_Stroke2_Corner0_Rounded as BellIcon} from '#/components/icons/Bell'
import {
  CircleBanSign_Stroke2_Corner0_Rounded as BlockedIcon,
  CircleQuestion_Stroke2_Corner2_Rounded as SupportIcon,
} from '#/components/icons/Circle'
import {EditBig_Stroke2_Corner2_Rounded as EditIcon} from '#/components/icons/EditBig'
import {EmojiSmile_Stroke2_Corner0_Rounded as EmojiIcon} from '#/components/icons/Emoji'
import {Message_Stroke2_Corner0_Rounded as ChatIcon} from '#/components/icons/Message'
import {SpeakerVolumeFull_Stroke2_Corner0_Rounded as VoiceIcon} from '#/components/icons/Speaker'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import {UserCircle_Stroke2_Corner0_Rounded as ProfileIcon} from '#/components/icons/UserCircle'
import {Wrench_Stroke2_Corner2_Rounded as AdvancedIcon} from '#/components/icons/Wrench'
import {type SettingsNavGroup, SettingsShell} from '../components/SettingsKit'
import {ColibriAuthGate} from '../runtime/provider'
import {BlockedUsersPage, DeleteAccountPage} from './settings/AccountPages'
import {
  AdvancedPage,
  ChatPage,
  NotificationsPage,
  SupportPage,
  VoiceVideoPage,
} from './settings/AppPages'
import {EmojiPacksPage} from './settings/EmojiPacksPage'
import {EditProfilePage, ProfilePage} from './settings/ProfilePages'

const PAGES = {
  profile: ProfilePage,
  editProfile: EditProfilePage,
  emojiPacks: EmojiPacksPage,
  blockedUsers: BlockedUsersPage,
  voiceVideo: VoiceVideoPage,
  chat: ChatPage,
  notifications: NotificationsPage,
  advanced: AdvancedPage,
  support: SupportPage,
  deleteAccount: DeleteAccountPage,
}

type PageKey = keyof typeof PAGES

export function ColibriSettingsScreen({
  route,
}: NativeStackScreenProps<CommonNavigatorParams, 'ColibriSettings'>) {
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const requested = route.params?.page
  const selected: PageKey =
    requested && Object.hasOwn(PAGES, requested)
      ? (requested as PageKey)
      : 'profile'
  const Page = PAGES[selected]

  const groups: SettingsNavGroup<PageKey>[] = [
    {
      key: 'account',
      label: l`Your account`,
      items: [
        {key: 'profile', label: l`Profile`, icon: ProfileIcon},
        {key: 'editProfile', label: l`Edit profile`, icon: EditIcon},
        {key: 'emojiPacks', label: l`Emoji packs`, icon: EmojiIcon},
        {key: 'blockedUsers', label: l`Blocked & muted`, icon: BlockedIcon},
      ],
    },
    {
      key: 'app',
      label: l`App`,
      items: [
        {key: 'voiceVideo', label: l`Voice & video`, icon: VoiceIcon},
        {key: 'chat', label: l`Chat`, icon: ChatIcon},
        {key: 'notifications', label: l`Notifications`, icon: BellIcon},
      ],
    },
    {
      key: 'more',
      label: l`More`,
      items: [
        {key: 'advanced', label: l`Advanced`, icon: AdvancedIcon},
        {key: 'support', label: l`Support & about`, icon: SupportIcon},
        {
          key: 'deleteAccount',
          label: l`Delete Colibri data`,
          icon: TrashIcon,
          destructive: true,
        },
      ],
    },
  ]

  return (
    <ColibriAuthGate>
      <SettingsShell
        title={l`Colibri settings`}
        groups={groups}
        selected={selected}
        onSelect={page => navigation.navigate('ColibriSettings', {page})}>
        <Page />
      </SettingsShell>
    </ColibriAuthGate>
  )
}
