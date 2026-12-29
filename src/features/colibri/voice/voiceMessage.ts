import {type AttachmentView} from '@colibri-social/sdk'

const NAME = 'voice-message'

/** A finished recording, ready to attach. */
export type RecordedVoice = {
  uri: string
  name: string
  mimeType: string
  size: number
}

export type VoiceRecorder = {
  /** Rejects when there is no microphone, or no permission to use it. */
  start: () => Promise<void>
  stop: () => Promise<RecordedVoice>
  cancel: () => void
}

export function voiceMessageName(extension: string) {
  return `${NAME}.${extension}`
}

/** Colibri has no voice message type, so ours go by their file name. */
export function isVoiceMessage(attachment: AttachmentView) {
  return !!attachment.name?.startsWith(`${NAME}.`)
}
