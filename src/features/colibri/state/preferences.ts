import {toDatetimeString} from '@atproto/syntax'
import {nextTid} from '@colibri-social/lib'
import {
  type Block,
  type LeftThread,
  type Mute,
  type MuteSubject,
  type NotificationLevel,
  type Preferences,
  type SettingsChange,
} from '@colibri-social/sdk/preferences'
import {useQueryClient} from '@tanstack/react-query'

import {useColibriRuntime} from '../runtime/provider'
import {asColibriDid} from './ids'
import {colibriKeys} from './keys'

/**
 * Writes Colibri preferences through the account's preferences space and the
 * AppView, keeping the preferences query cache in sync with each response.
 */
export function useColibriPreferencesActions() {
  const {runtime} = useColibriRuntime()
  const queryClient = useQueryClient()
  const setPreferences = (preferences: Preferences) => {
    queryClient.setQueryData(colibriKeys.preferences(), preferences)
    return preferences
  }

  return {
    updateSettings: async (current: Preferences, change: SettingsChange) => {
      if (!runtime) return undefined
      return setPreferences(
        await runtime.preferences.putSettings(current, change),
      )
    },
    updateSpaceLevel: async (
      community: string,
      level: NotificationLevel | 'unmute' | undefined,
    ) => {
      if (!runtime) return undefined
      // Colibri stores only the current level. Remember explicit overrides on
      // this device and otherwise resume following the account default.
      const key = `beforeMute:${community}`
      if (level === 'unmute') {
        const saved = runtime.store.get(key)
        level =
          saved === 'all' || saved === 'mentionsAndReplies' ? saved : undefined
      }
      const previous = queryClient.getQueryData<Preferences>(
        colibriKeys.preferences(),
      )?.spaceLevels[community]
      const updated = await runtime.preferences.putSpaceLevel(
        asColibriDid(community),
        level,
      )
      if (level !== 'nothing' || !previous) runtime.store.delete(key)
      else if (previous !== 'nothing') runtime.store.set(key, previous)
      return setPreferences(updated)
    },
    updateSpaceModeration: async (
      community: string,
      hideModeratedMessages: boolean | undefined,
    ) => {
      if (!runtime) return undefined
      return setPreferences(
        await runtime.preferences.putSpaceModeration(
          asColibriDid(community),
          hideModeratedMessages,
        ),
      )
    },
    toggleBlock: async (current: Preferences, subject: string) => {
      if (!runtime) return undefined
      const existing = current.blocks.find(block => block.subject === subject)
      if (existing) {
        const records = await runtime.preferences.listBlocks()
        const record = records.find(entry => entry.block.subject === subject)
        if (record) await runtime.preferences.deleteBlock(record.rkey)
        return setPreferences(
          await runtime.preferences.putBlocks(
            current.blocks.filter(block => block.subject !== subject),
          ),
        )
      }
      const block: Block = {
        subject: asColibriDid(subject),
        createdAt: toDatetimeString(new Date()),
      }
      await runtime.preferences.createBlock(nextTid(), block)
      return setPreferences(
        await runtime.preferences.putBlocks([...current.blocks, block]),
      )
    },
    addMute: async (current: Preferences, subject: MuteSubject) => {
      if (!runtime) return undefined
      const mute: Mute = {
        subject,
        createdAt: toDatetimeString(new Date()),
      }
      await runtime.preferences.createMute(nextTid(), mute)
      return setPreferences(
        await runtime.preferences.putMutes([...current.mutes, mute]),
      )
    },
    removeMute: async (current: Preferences, mute: Mute) => {
      if (!runtime) return undefined
      const records = await runtime.preferences.listMutes()
      const subjectKey = JSON.stringify(mute.subject)
      const record = records.find(
        entry =>
          entry.mute.createdAt === mute.createdAt &&
          JSON.stringify(entry.mute.subject) === subjectKey,
      )
      if (record) await runtime.preferences.deleteMute(record.rkey)
      return setPreferences(
        await runtime.preferences.putMutes(
          current.mutes.filter(entry => entry !== mute),
        ),
      )
    },
    updateLeftThreads: async (leftThreads: LeftThread[]) => {
      if (!runtime) return undefined
      return setPreferences(
        await runtime.preferences.putLeftThreads(leftThreads),
      )
    },
  }
}
