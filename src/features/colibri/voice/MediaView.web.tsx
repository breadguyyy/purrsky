import {createElement, useEffect, useRef} from 'react'
import {type StyleProp, View, type ViewStyle} from 'react-native'

import {useColibriDeviceSettings} from '../state/deviceSettings'

export function MediaView({
  stream,
  muted = false,
  audioOnly = false,
  style,
}: {
  stream: MediaStream | undefined
  muted?: boolean
  audioOnly?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const ref = useRef<HTMLMediaElement | null>(null)
  const {outputDeviceId} = useColibriDeviceSettings()

  useEffect(() => {
    // Safari has no setSinkId, and an unplugged speaker rejects.
    void ref.current?.setSinkId?.(outputDeviceId ?? '').catch(() => {})
  }, [outputDeviceId, stream, audioOnly])

  useEffect(() => {
    const element = ref.current
    if (!element) return
    element.srcObject = stream ?? null
    if (stream) {
      void element.play().catch(() => {})
    }
    return () => {
      element.srcObject = null
    }
  }, [stream, audioOnly])

  if (!stream) return <View style={style} />
  if (audioOnly) {
    return createElement('audio', {
      ref,
      autoPlay: true,
      muted,
      style: {display: 'none'},
    })
  }
  return (
    <View style={[style, {overflow: 'hidden'}]}>
      {createElement('video', {
        ref,
        autoPlay: true,
        playsInline: true,
        muted,
        style: {width: '100%', height: '100%', objectFit: 'cover'},
      })}
    </View>
  )
}
