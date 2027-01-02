import {Image, type StyleProp, type ViewStyle} from 'react-native'
import {Image as ExpoImage, type ImageProps} from 'expo-image'
import {requireNativeViewManager} from 'expo-modules-core'

type NativePixelArtProps = {
  uri: string
  style?: StyleProp<ViewStyle>
  accessibilityIgnoresInvertColors?: boolean
}

let cachedNativeView: React.ComponentType<NativePixelArtProps> | null | undefined

function getNativePixelArtView(): React.ComponentType<NativePixelArtProps> | null {
  if (cachedNativeView !== undefined) return cachedNativeView
  const getViewConfig = (
    globalThis as {expo?: {getViewConfig?: (name: string) => unknown}}
  ).expo?.getViewConfig
  if (
    typeof getViewConfig !== 'function' ||
    !getViewConfig('ExpoBlueskyPixelArtImage')
  ) {
    return null
  }
  try {
    cachedNativeView = requireNativeViewManager('ExpoBlueskyPixelArtImage')
  } catch {
    cachedNativeView = null
  }
  return cachedNativeView ?? null
}

/** Bundled sprite sheets rendered without Android image interpolation. */
export function PixelArtImage({
  source,
  style,
  accessibilityIgnoresInvertColors,
}: Pick<ImageProps, 'style' | 'accessibilityIgnoresInvertColors'> & {
  source: Parameters<typeof Image.resolveAssetSource>[0]
  contentFit?: 'fill'
}) {
  const NativeView = getNativePixelArtView()
  if (!NativeView) {
    return (
      <ExpoImage
        source={source as ImageProps['source']}
        contentFit="fill"
        style={style}
        accessibilityIgnoresInvertColors={accessibilityIgnoresInvertColors}
      />
    )
  }
  const asset = Image.resolveAssetSource(source)
  return (
    <NativeView
      uri={asset?.uri ?? ''}
      style={style}
      accessibilityIgnoresInvertColors={accessibilityIgnoresInvertColors}
    />
  )
}
