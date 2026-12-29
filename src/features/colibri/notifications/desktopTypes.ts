export type DesktopPermission = 'default' | 'granted' | 'denied' | 'unsupported'

export type DesktopNotification = {
  title: string
  body: string
  /** Notifications with the same tag replace each other. */
  tag: string
  icon?: string
  onOpen?: () => void
}
