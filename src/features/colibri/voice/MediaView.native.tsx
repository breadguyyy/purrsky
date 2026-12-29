import {type StyleProp, View, type ViewStyle} from 'react-native'
import {RTCView} from 'react-native-webrtc'

export function MediaView({
  stream,
  audioOnly = false,
  style,
}: {
  stream: MediaStream | undefined
  muted?: boolean
  audioOnly?: boolean
  mirror?: boolean
  style?: StyleProp<ViewStyle>
}) {
  if (!stream) return <View style={style} />
  if (audioOnly) return <View style={style} />
  const streamURL = (stream as unknown as {toURL: () => string}).toURL()
  return (
    <RTCView
      streamURL={streamURL}
      objectFit="cover"
      style={style}
    />
  )
}
