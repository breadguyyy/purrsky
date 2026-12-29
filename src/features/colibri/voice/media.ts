import {type VoiceMedia, type VoiceMediaSupport} from './mediaTypes'

export const voiceMediaSupport: VoiceMediaSupport = {
  screenShare: false,
  screenShareReason: 'Screen sharing unavailable in this build',
}

export const voiceMedia: VoiceMedia = {
  getUserMedia: () =>
    Promise.reject(new Error('Voice media is unavailable on this platform')),
  getDisplayMedia: () =>
    Promise.reject(new Error('Screen sharing unavailable in this build')),
}
