import {useEffect, useState} from 'react'

import {deviceSettingsStore} from '../state/deviceSettings'
import {
  type RecordedVoice,
  voiceMessageName,
  type VoiceRecorder,
} from './voiceMessage'

/** Safari only records MP4, and Firefox only WebM and Ogg. */
const FORMATS = [
  {mimeType: 'audio/webm', extension: 'webm'},
  {mimeType: 'audio/mp4', extension: 'm4a'},
  {mimeType: 'audio/ogg', extension: 'ogg'},
]

function createRecorder(): VoiceRecorder {
  let recorder: MediaRecorder | undefined
  let cancelled = false

  const release = () => {
    for (const track of recorder?.stream.getTracks() ?? []) track.stop()
  }

  return {
    start: async () => {
      cancelled = false
      const deviceId = deviceSettingsStore.getSnapshot().inputDeviceId
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? {deviceId: {ideal: deviceId}} : true,
      })
      const format = FORMATS.find(({mimeType}) =>
        MediaRecorder.isTypeSupported(mimeType),
      )
      recorder = new MediaRecorder(
        stream,
        format && {mimeType: format.mimeType},
      )
      // It may have been cancelled while the browser asked for permission.
      if (cancelled) release()
      else recorder.start()
    },
    stop: () =>
      new Promise<RecordedVoice>((resolve, reject) => {
        const current = recorder
        if (!current || current.state === 'inactive') {
          reject(new Error('Nothing was recorded'))
          return
        }
        current.addEventListener('dataavailable', ({data}) => {
          release()
          const mimeType = current.mimeType.split(';')[0]
          const extension =
            FORMATS.find(format => format.mimeType === mimeType)?.extension ??
            'webm'
          resolve({
            uri: URL.createObjectURL(data),
            name: voiceMessageName(extension),
            mimeType,
            size: data.size,
          })
        })
        current.stop()
      }),
    cancel: () => {
      cancelled = true
      if (recorder?.state === 'recording') recorder.stop()
      release()
    },
  }
}

/** Records from the microphone, and lets go of it when unmounted. */
export function useVoiceRecorder(): VoiceRecorder {
  const [recorder] = useState(createRecorder)
  useEffect(() => recorder.cancel, [recorder])
  return recorder
}
