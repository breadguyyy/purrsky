import {Pressable, Text} from 'react-native'
import {act, fireEvent, render, screen} from '@testing-library/react-native'

import * as persisted from '#/state/persisted'
import {
  Provider,
  useSetShowColibriUnreadDot,
  useShowColibriUnreadDot,
} from '#/state/preferences/show-colibri-unread-dot'

let mockStored: boolean | undefined
let mockUpdateListener: ((next: boolean | undefined) => void) | undefined

jest.mock('#/state/persisted', () => ({
  defaults: {showColibriUnreadDot: true},
  get: jest.fn(() => mockStored),
  write: jest.fn(() => Promise.resolve()),
  onUpdate: jest.fn((_key, cb) => {
    mockUpdateListener = cb
    return () => {
      mockUpdateListener = undefined
    }
  }),
}))

function Probe() {
  const showDot = useShowColibriUnreadDot()
  const setShowDot = useSetShowColibriUnreadDot()
  return (
    <Pressable testID="toggle" onPress={() => setShowDot(false)}>
      <Text>{String(showDot)}</Text>
    </Pressable>
  )
}

beforeEach(() => {
  mockStored = undefined
  mockUpdateListener = undefined
  jest.clearAllMocks()
})

it('defaults to true when absent from persisted state', () => {
  render(
    <Provider>
      <Probe />
    </Provider>,
  )
  expect(screen.getByText('true')).toBeTruthy()
})

it('respects an explicit false value', () => {
  mockStored = false
  render(
    <Provider>
      <Probe />
    </Provider>,
  )
  expect(screen.getByText('false')).toBeTruthy()
})

it('writes false to persisted state when toggled off', () => {
  render(
    <Provider>
      <Probe />
    </Provider>,
  )
  fireEvent.press(screen.getByTestId('toggle'))
  expect(screen.getByText('false')).toBeTruthy()
  expect(persisted.write).toHaveBeenCalledWith('showColibriUnreadDot', false)
})

it('updates when persisted state emits an external update', () => {
  render(
    <Provider>
      <Probe />
    </Provider>,
  )
  expect(screen.getByText('true')).toBeTruthy()
  act(() => {
    mockUpdateListener?.(false)
  })
  expect(screen.getByText('false')).toBeTruthy()
  act(() => {
    mockUpdateListener?.(undefined)
  })
  expect(screen.getByText('true')).toBeTruthy()
})
