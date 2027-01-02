import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {act, fireEvent, render} from '@testing-library/react-native'

import {type app} from '#/lexicons'
import {VideoEmbed} from './index'

type MockInnerProps = {
  ref: React.Ref<{togglePlayback: () => void}>
  embed: app.bsky.embed.video.View
  setStatus: (status: 'playing' | 'paused') => void
  setIsLoading: (isLoading: boolean) => void
  setIsActive: (isActive: boolean) => void
  onError?: (error: string) => void
}

const mockTogglePlayback = jest.fn()
const mockBehavior: {
  shouldThrowOnMount: boolean
  activeOnMount: boolean
  loadingOnMount: boolean
  lastProps: MockInnerProps | null
  mountCount: number
} = {
  shouldThrowOnMount: false,
  activeOnMount: false,
  loadingOnMount: false,
  lastProps: null,
  mountCount: 0,
}

jest.mock('./VideoEmbedInner/VideoEmbedInnerNative', () => ({
  VideoEmbedInnerNative: function MockVideoEmbedInnerNative(
    props: MockInnerProps,
  ) {
    const React = require('react') as typeof import('react')
    const RN = require('react-native') as typeof import('react-native')
    mockBehavior.lastProps = props
    React.useImperativeHandle(props.ref, () => ({
      togglePlayback: mockTogglePlayback,
    }))
    React.useEffect(() => {
      mockBehavior.mountCount += 1
      if (mockBehavior.activeOnMount) {
        props.setIsActive(true)
      }
      if (mockBehavior.loadingOnMount) {
        props.setIsLoading(true)
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    if (mockBehavior.shouldThrowOnMount) {
      throw new Error('Failed to load video')
    }
    return <RN.Text testID="video-inner">{props.embed.playlist}</RN.Text>
  },
}))

jest.mock('expo-image', () => ({
  ImageBackground: ({children}: {children?: React.ReactNode}) => {
    const RN = require('react-native') as typeof import('react-native')
    return <RN.View>{children}</RN.View>
  },
}))

jest.mock('@lingui/core/macro', () => ({
  msg: (strings: TemplateStringsArray) => strings[0],
}))
jest.mock('@lingui/react', () => ({
  useLingui: () => ({
    _: (value: string | {message?: string; id?: string}) =>
      typeof value === 'string' ? value : (value.message ?? value.id ?? ''),
  }),
  Trans: ({
    children,
    message,
    id,
  }: {
    children?: React.ReactNode
    message?: string
    id?: string
  }) => children ?? message ?? id ?? null,
}))
jest.mock('@lingui/react/macro', () => ({
  Trans: ({
    children,
    message,
    id,
  }: {
    children?: React.ReactNode
    message?: string
    id?: string
  }) => children ?? message ?? id ?? null,
}))

jest.mock('#/logger', () => ({
  logger: {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
  },
}))
jest.mock('#/lib/appState', () => ({
  getCurrentState: () => 'active',
  useOnAppStateChange: () => {},
}))
jest.mock('#/lib/userstyles', () => ({
  userStyle: () => undefined,
}))
jest.mock('#/state/preferences/enable-square-buttons', () => ({
  useEnableSquareButtons: () => 'round',
}))
jest.mock('#/lib/shapes', () => ({
  SHARP_CORNERS: {},
}))
jest.mock('#/env', () => ({
  IS_ANDROID: true,
}))
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({
    metric: jest.fn(),
  }),
}))
jest.mock('#/features/feedFeedback', () => ({
  useVideoWatchBinding: () => undefined,
}))
jest.mock('#/lib/media/video/feedFeedback', () => ({
  createBoundPlaybackDurationTracker: () => ({
    setForeground: jest.fn(),
    setPlaying: jest.fn(),
    setBuffering: jest.fn(),
    setActive: jest.fn(),
    setMode: jest.fn(),
    observeProgress: jest.fn(),
    rebind: jest.fn(),
    flush: jest.fn(),
  }),
  getVideoMediaKey: ({
    postUri,
    playlist,
  }: {
    postUri?: string
    playlist: string
  }) => `${postUri ?? ''}:${playlist}`,
  sendVideoWatchSegment: jest.fn(),
}))
jest.mock('#/lib/media/video/playbackTelemetry', () => ({
  createPlaybackTelemetry: () => ({
    activated: jest.fn(),
    deactivated: jest.fn(),
    ready: jest.fn(),
    playing: jest.fn(),
    error: jest.fn(),
  }),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  platform: (map: {android?: unknown}) => map.android,
  useTheme: () => ({
    atoms: new Proxy({}, {get: () => ({})}),
  }),
}))
jest.mock('#/components/Button', () => ({
  Button: ({
    children,
    onPress,
    label,
  }: {
    children?: React.ReactNode
    onPress?: () => void
    label?: string
  }) => {
    const RN = require('react-native') as typeof import('react-native')
    return (
      <RN.Pressable onPress={onPress} accessibilityLabel={label}>
        {children}
      </RN.Pressable>
    )
  },
  ButtonIcon: () => null,
  ButtonText: ({children}: {children?: React.ReactNode}) => {
    const RN = require('react-native') as typeof import('react-native')
    return <RN.Text>{children}</RN.Text>
  },
}))
jest.mock('#/components/hooks/useThrottledValue', () => ({
  useThrottledValue: (value: boolean) => value,
}))
jest.mock('#/components/images/AutoSizedImage', () => ({
  ConstrainedImage: ({children}: {children?: React.ReactNode}) => {
    const RN = require('react-native') as typeof import('react-native')
    return <RN.View>{children}</RN.View>
  },
}))
jest.mock('#/components/video/PlayButtonIcon', () => ({
  PlayButtonIcon: () => null,
}))
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/Typography', () => ({
  Text: ({children}: {children?: React.ReactNode}) => {
    const RN = require('react-native') as typeof import('react-native')
    return <RN.Text>{children}</RN.Text>
  },
}))
jest.mock('#/components/icons/ArrowRotate', () => ({
  ArrowRotateCounterClockwise_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/view/com/util/error/ErrorScreen', () => ({
  ErrorScreen: () => null,
}))
jest.mock('#/view/com/util/Views', () => ({
  CenteredView: ({children}: {children?: React.ReactNode}) => {
    const RN = require('react-native') as typeof import('react-native')
    return <RN.View>{children}</RN.View>
  },
}))
jest.mock('./GifPresentationControls', () => ({
  GifPresentationControls: () => null,
}))

function makeEmbed(
  playlist: `${string}:${string}` = 'https://video.example/one.m3u8',
): app.bsky.embed.video.View {
  return {
    $type: 'app.bsky.embed.video#view',
    cid: 'cid-1',
    playlist,
    thumbnail: 'https://video.example/thumb.jpg',
  }
}

function makePost(uri = 'at://did:plc:abc/app.bsky.feed.post/1') {
  return {
    uri,
    author: {did: 'did:plc:abc'},
  } as unknown as app.bsky.feed.defs.PostView
}

describe('VideoEmbed (native)', () => {
  let consoleErrorSpy: ReturnType<typeof jest.spyOn>

  beforeEach(() => {
    mockTogglePlayback.mockClear()
    mockBehavior.shouldThrowOnMount = false
    mockBehavior.activeOnMount = false
    mockBehavior.loadingOnMount = false
    mockBehavior.lastProps = null
    mockBehavior.mountCount = 0
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('renders VideoEmbedInnerNative without calling togglePlayback on initial mount', () => {
    const screen = render(<VideoEmbed embed={makeEmbed()} post={makePost()} />)
    expect(screen.getByTestId('video-inner').props.children).toBe(
      'https://video.example/one.m3u8',
    )
    expect(mockTogglePlayback).not.toHaveBeenCalled()
  })

  it('shows VideoError on error and auto-plays once when pressing Retry', () => {
    mockBehavior.shouldThrowOnMount = true
    const screen = render(<VideoEmbed embed={makeEmbed()} post={makePost()} />)

    expect(
      screen.getByText(
        'An error occurred while loading the video. Please try again later.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Retry')).toBeTruthy()

    mockBehavior.shouldThrowOnMount = false
    fireEvent.press(screen.getByText('Retry'))

    expect(screen.getByTestId('video-inner').props.children).toBe(
      'https://video.example/one.m3u8',
    )
    expect(mockTogglePlayback).toHaveBeenCalledTimes(1)
  })

  it('does not call togglePlayback on Retry if the remounted player becomes active or loading', () => {
    mockBehavior.shouldThrowOnMount = true
    const screen = render(<VideoEmbed embed={makeEmbed()} post={makePost()} />)

    mockBehavior.shouldThrowOnMount = false
    mockBehavior.activeOnMount = true
    fireEvent.press(screen.getByText('Retry'))

    expect(mockTogglePlayback).not.toHaveBeenCalled()

    // Repeat for loadingOnMount
    mockBehavior.activeOnMount = false
    mockBehavior.loadingOnMount = true
    mockBehavior.shouldThrowOnMount = true
    screen.rerender(
      <VideoEmbed
        embed={makeEmbed('https://video.example/two.m3u8')}
        post={makePost('at://did:plc:abc/app.bsky.feed.post/2')}
      />,
    )
    mockBehavior.shouldThrowOnMount = false
    fireEvent.press(screen.getByText('Retry'))

    expect(mockTogglePlayback).not.toHaveBeenCalled()
  })

  it('resets the ErrorBoundary when recycled to a different post or playlist', () => {
    mockBehavior.shouldThrowOnMount = true
    const screen = render(<VideoEmbed embed={makeEmbed()} post={makePost()} />)

    expect(
      screen.getByText(
        'An error occurred while loading the video. Please try again later.',
      ),
    ).toBeTruthy()

    mockBehavior.shouldThrowOnMount = false
    act(() => {
      screen.rerender(
        <VideoEmbed
          embed={makeEmbed('https://video.example/new.m3u8')}
          post={makePost('at://did:plc:abc/app.bsky.feed.post/999')}
        />,
      )
    })

    expect(screen.getByTestId('video-inner').props.children).toBe(
      'https://video.example/new.m3u8',
    )
    expect(mockTogglePlayback).not.toHaveBeenCalled()
  })
})
