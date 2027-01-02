import {Image as RNImage} from 'react-native'
import {beforeEach, describe, expect, it, jest} from '@jest/globals'
import {render} from '@testing-library/react-native'

const mockRequireNativeViewManager = jest.fn()

jest.mock('expo-image', () => {
  const React = require('react')
  const {View} = require('react-native')
  return {
    Image: (props: Record<string, unknown>) =>
      React.createElement(View, {testID: 'expo-image-fallback', ...props}),
  }
})

jest.mock('expo-modules-core', () => ({
  requireNativeViewManager: (...args: unknown[]) =>
    mockRequireNativeViewManager(...args),
}))

describe('PixelArtImage native view fallback', () => {
  const globalExpo = globalThis as {
    expo?: {getViewConfig?: (name: string) => unknown}
  }

  function loadFresh(platform: 'android' | 'ios') {
    const path = require.resolve(
      `../../../../modules/expo-bluesky-swiss-army/src/PixelArtImage/index.${platform}`,
    )
    delete require.cache[path]
    return require(path).PixelArtImage
  }

  beforeEach(() => {
    mockRequireNativeViewManager.mockReset()
    delete globalExpo.expo
    jest
      .spyOn(RNImage, 'resolveAssetSource')
      .mockReturnValue({uri: 'asset://cat.png', width: 64, height: 64, scale: 1})
  })

  it('falls back to expo-image on Android and iOS when native view is unregistered', () => {
    globalExpo.expo = {getViewConfig: () => undefined}
    const AndroidPixelArtImage = loadFresh('android')
    const IosPixelArtImage = loadFresh('ios')

    const androidView = render(
      <AndroidPixelArtImage source={{uri: 'https://example.com/a.png'}} />,
    )
    expect(androidView.getByTestId('expo-image-fallback')).toBeTruthy()

    const iosView = render(
      <IosPixelArtImage source={{uri: 'https://example.com/b.png'}} />,
    )
    expect(iosView.getByTestId('expo-image-fallback')).toBeTruthy()
    expect(mockRequireNativeViewManager).not.toHaveBeenCalled()
  })

  it('uses ExpoBlueskyPixelArtImage native view when registered', () => {
    const React = require('react')
    const {View} = require('react-native')
    globalExpo.expo = {
      getViewConfig: (name: string) =>
        name === 'ExpoBlueskyPixelArtImage' ? {validAttributes: {uri: true}} : undefined,
    }
    mockRequireNativeViewManager.mockImplementation(() => {
      return function MockNativePixelArt(props: Record<string, unknown>) {
        return React.createElement(View, {testID: 'native-pixel-art', ...props})
      }
    })

    const AndroidPixelArtImage = loadFresh('android')
    const IosPixelArtImage = loadFresh('ios')

    expect(
      render(<AndroidPixelArtImage source={{uri: 'https://example.com/a.png'}} />)
        .getByTestId('native-pixel-art')
        .props.uri,
    ).toBe('asset://cat.png')
    expect(
      render(<IosPixelArtImage source={{uri: 'https://example.com/b.png'}} />)
        .getByTestId('native-pixel-art')
        .props.uri,
    ).toBe('asset://cat.png')
    expect(mockRequireNativeViewManager).toHaveBeenCalledWith(
      'ExpoBlueskyPixelArtImage',
    )
  })
})
