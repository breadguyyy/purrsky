import {registerGlobals} from 'react-native-webrtc'
import {Device} from 'mediasoup-client'

let registered = false

export function createVoiceDevice() {
  if (!registered) {
    registerGlobals()
    registered = true
  }
  return new Device({handlerName: 'ReactNative106'})
}
