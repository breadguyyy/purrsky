import {type VoiceMedia, type VoiceMediaSupport} from './mediaTypes'

export const voiceMediaSupport: VoiceMediaSupport = {
  screenShare:
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices &&
    typeof navigator.mediaDevices.getDisplayMedia === 'function',
  screenShareReason: 'Screen sharing is not supported by this browser.',
}

export const voiceMedia: VoiceMedia = {
  getUserMedia: constraints =>
    navigator.mediaDevices.getUserMedia(constraints),
  getDisplayMedia: constraints =>
    navigator.mediaDevices.getDisplayMedia(constraints),
}
