import {Platform} from 'react-native'
import {mediaDevices} from 'react-native-webrtc'
import notifee, {AndroidForegroundServiceType} from '@notifee/react-native'

import {type VoiceMedia, type VoiceMediaSupport} from './mediaTypes'

export const voiceMediaSupport: VoiceMediaSupport = {
  screenShare: Platform.OS === 'android',
  screenShareReason: 'Screen sharing unavailable in this build',
}

const SCREEN_CHANNEL_ID = 'colibri-screen-share'

async function startScreenService() {
  if (Platform.OS !== 'android') return
  await notifee.createChannel({
    id: SCREEN_CHANNEL_ID,
    name: 'Colibri screen sharing',
    importance: 4,
  })
  await notifee.displayNotification({
    title: 'Sharing your screen',
    body: 'Colibri is sharing your screen in a voice channel.',
    android: {
      channelId: SCREEN_CHANNEL_ID,
      asForegroundService: true,
      ongoing: true,
      foregroundServiceTypes: [
        AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION,
      ],
    },
  })
}

async function stopScreenService() {
  if (Platform.OS !== 'android') return
  await notifee.stopForegroundService()
}

export const voiceMedia: VoiceMedia = {
  getUserMedia: async constraints =>
    (await mediaDevices.getUserMedia(
      constraints as never,
    )) as unknown as MediaStream,
  getDisplayMedia: async constraints => {
    if (Platform.OS !== 'android') {
      throw new Error('Screen sharing unavailable in this build')
    }
    const devices = mediaDevices as unknown as {
      getDisplayMedia?: (
        constraints: MediaStreamConstraints,
      ) => Promise<MediaStream>
    }
    if (!devices.getDisplayMedia) {
      throw new Error('Screen sharing unavailable in this build')
    }
    await startScreenService()
    try {
      const stream = await devices.getDisplayMedia(constraints)
      stream.getVideoTracks()[0]?.addEventListener?.('ended', () => {
        void stopScreenService()
      })
      return stream
    } catch (error) {
      await stopScreenService()
      throw error
    }
  },
}
