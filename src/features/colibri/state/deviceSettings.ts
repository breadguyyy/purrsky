import {useSyncExternalStore} from 'react'
import {MMKV} from 'react-native-mmkv'

const store = new MMKV({id: 'colibri-settings'})
const KEY = 'device-settings-v1'

export type ColibriScreenQuality = 'low' | 'medium' | 'high'

export type ColibriDeviceSettings = {
  muteOnJoin: boolean
  deafenOnJoin: boolean
  cameraOff: boolean
  screenQuality: ColibriScreenQuality
  inputDeviceId: string | undefined
  outputDeviceId: string | undefined
  cameraDeviceId: string | undefined
  pushEnabled: boolean
  /** Alerts on web while a tab is open. Also needs the browser's permission. */
  desktopNotifications: boolean
  notificationPromptDismissed: boolean
  showMessagePreviews: boolean
  confirmVoiceJoin: boolean
}

export const DEFAULT_DEVICE_SETTINGS: ColibriDeviceSettings = {
  muteOnJoin: false,
  deafenOnJoin: false,
  cameraOff: true,
  screenQuality: 'medium',
  inputDeviceId: undefined,
  outputDeviceId: undefined,
  cameraDeviceId: undefined,
  pushEnabled: false,
  desktopNotifications: true,
  notificationPromptDismissed: false,
  showMessagePreviews: true,
  confirmVoiceJoin: false,
}

function load(): ColibriDeviceSettings {
  const raw = store.getString(KEY)
  if (!raw) return DEFAULT_DEVICE_SETTINGS
  try {
    return {...DEFAULT_DEVICE_SETTINGS, ...(JSON.parse(raw) as object)}
  } catch {
    return DEFAULT_DEVICE_SETTINGS
  }
}

class DeviceSettingsStore {
  private state = load()
  private listeners = new Set<() => void>()

  getSnapshot = () => this.state

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  update(patch: Partial<ColibriDeviceSettings>) {
    this.state = {...this.state, ...patch}
    store.set(KEY, JSON.stringify(this.state))
    for (const listener of this.listeners) listener()
  }
}

export const deviceSettingsStore = new DeviceSettingsStore()

export function useColibriDeviceSettings() {
  return useSyncExternalStore(
    deviceSettingsStore.subscribe,
    deviceSettingsStore.getSnapshot,
  )
}
