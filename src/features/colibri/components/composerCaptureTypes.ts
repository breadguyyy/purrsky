import {type TextInput} from 'react-native'

export type ComposerFile = {
  uri: string
  name: string
  mimeType: string
  size: number
}

export type ComposerCapture = {
  input: React.RefObject<React.ComponentRef<typeof TextInput> | null>
  /** Only the composer on screen may take what is typed. */
  enabled: boolean
  onFiles: (files: ComposerFile[]) => void
}
