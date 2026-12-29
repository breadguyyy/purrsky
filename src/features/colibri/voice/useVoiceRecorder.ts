import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio'
import {getInfoAsync} from 'expo-file-system/legacy'

import {voiceMessageName, type VoiceRecorder} from './voiceMessage'

/** Records from the microphone, and lets go of it when unmounted. */
export function useVoiceRecorder(): VoiceRecorder {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY)

  const finish = async () => {
    await recorder.stop()
    // iOS plays everything through the earpiece while recording is allowed.
    await setAudioModeAsync({allowsRecording: false})
  }

  return {
    start: async () => {
      const {granted} = await requestRecordingPermissionsAsync()
      if (!granted) {
        // The name browsers use, so that the same message is shown.
        throw Object.assign(new Error('Microphone access was denied'), {
          name: 'NotAllowedError',
        })
      }
      await setAudioModeAsync({allowsRecording: true, playsInSilentMode: true})
      await recorder.prepareToRecordAsync()
      recorder.record()
    },
    stop: async () => {
      await finish()
      const {uri} = recorder
      if (!uri) throw new Error('Nothing was recorded')
      const info = await getInfoAsync(uri)
      return {
        uri,
        name: voiceMessageName('m4a'),
        mimeType: 'audio/mp4',
        size: info.exists ? info.size : 0,
      }
    },
    cancel: () => {
      if (recorder.isRecording) void finish().catch(() => {})
    },
  }
}
