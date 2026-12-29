import {type StyleProp, View, type ViewStyle} from 'react-native'

export function MediaView({
  style,
}: {
  stream: MediaStream | undefined
  muted?: boolean
  audioOnly?: boolean
  mirror?: boolean
  style?: StyleProp<ViewStyle>
}) {
  return <View style={style} />
}
